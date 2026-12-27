/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { matterNameToWireField, type MatterNodeEvent, type PathStatus } from "@matter-server/ws-client";
import { AttributeId, Bytes, camelize, ClusterId, isObject, Logger, type NodeId } from "@matter/main";
import { type ClusterModel, type FieldModel, FieldValue, type ValueModel } from "@matter/main/model";
import {
    EndpointNumber,
    EventId,
    MATTER_EPOCH_OFFSET_S,
    MATTER_EPOCH_OFFSET_US,
    type Status,
    ValidationError,
} from "@matter/main/types";
import type { EventChange, EventOccurrence } from "../controller/PeerChangeBus.js";
import { ClusterMap } from "../model/ModelMapper.js";
import { ServerError } from "../types/WebSocketMessageTypes.js";

export { parseBigIntAwareJson, toBigIntAwareJson } from "@matter-server/ws-client";

const logger = new Logger("ChipToolWebSocketHandler");

/** Convert stringified numbers in hex and normal style to either number or bigint. */
export function parseNumber(number: string): number | bigint {
    const parsed = number.startsWith("0x") ? BigInt(number) : parseInt(number);
    if (typeof parsed === "number" && isNaN(parsed)) {
        throw new Error(`Failed to parse number: ${number}`);
    }
    return parsed;
}

/** The position a bitmap member occupies: a single flag bit or an inclusive range of value bits. */
type BitField = { readonly bit: number } | { readonly min: number; readonly max: number };

function bitPosition(value: FieldValue.Open | undefined): number | undefined {
    const numeric = FieldValue.numericValue(value);
    return numeric === undefined ? undefined : Number(numeric);
}

/** JavaScript bitwise operators mask the shift count modulo 32, so a higher position cannot be applied. */
const MAX_BIT_POSITION = 31;

/**
 * A member with no numeric position, or one beyond {@link MAX_BIT_POSITION}, is skipped rather than
 * silently decoded as some other bit.
 */
function bitFieldOf(member: ValueModel): BitField | undefined {
    const bit = bitPosition(member.constraint.value);
    if (bit !== undefined) {
        return bit > MAX_BIT_POSITION ? undefined : { bit };
    }
    const min = bitPosition(member.constraint.min);
    const max = bitPosition(member.constraint.max);
    if (min === undefined || max === undefined || max > MAX_BIT_POSITION) {
        return undefined;
    }
    return { min, max };
}

function unpackBitField(value: number, field: BitField): boolean | number {
    if ("bit" in field) {
        return (value & (1 << field.bit)) !== 0;
    }
    const width = field.max - field.min + 1;
    const shifted = value >>> field.min;
    return width >= 32 ? shifted : shifted & ((1 << width) - 1);
}

function packBitField(memberValue: boolean | number, field: BitField): number {
    if ("bit" in field) {
        return memberValue ? 1 << field.bit : 0;
    }
    const width = field.max - field.min + 1;
    const numeric = typeof memberValue === "boolean" ? 1 : memberValue;
    return (width >= 32 ? numeric : numeric & ((1 << width) - 1)) << field.min;
}

/** Decorator-defined (custom cluster) lists carry no `type`; the metabase identifies them. */
function isList(model: ValueModel): boolean {
    return model.type === "list" || model.metabase?.name === "list";
}

function convertWebSocketGenericToMatter(value: unknown, model: ValueModel, clusterModel: ClusterModel): unknown {
    // Handle bitmaps - convert number to object with boolean flags
    if (typeof value === "number" && model.metabase?.metatype === "bitmap") {
        const bitmapValue: { [key: string]: boolean | number } = {};

        for (const member of getBitmapMembers(model, clusterModel)) {
            const memberName =
                member.name !== undefined && model.name !== "FeatureMap"
                    ? member.propertyName
                    : member.title !== undefined
                      ? camelize(member.title)
                      : undefined;

            if (memberName === undefined) {
                continue;
            }

            const field = bitFieldOf(member);
            if (field === undefined) {
                continue;
            }
            bitmapValue[memberName] = unpackBitField(value, field);
        }

        return bitmapValue;
    }

    // Handle bytes - convert base64 string to Uint8Array
    if (typeof value === "string" && model.metabase?.metatype === "bytes") {
        return Bytes.fromBase64(value);
    }

    // Handle epoch timestamps - convert from Unix timestamps to Matter epoch
    if (model.metabase?.metatype === "integer") {
        if (model.type === "epoch-s" && typeof value === "number") {
            return value + MATTER_EPOCH_OFFSET_S;
        } else if (model.type === "epoch-us" && (typeof value === "number" || typeof value === "bigint")) {
            return BigInt(value) + MATTER_EPOCH_OFFSET_US;
        }
    }

    // Return primitives as-is
    return value;
}

/**
 * Converts tag-based WebSocket data (with numeric keys) back to Matter.js data format (with camelCased names).
 * This is the reverse of convertMatterToWebSocketTagBased.
 */
export function convertWebSocketTagBasedToMatter(
    value: unknown,
    model: ValueModel | undefined,
    clusterModel: ClusterModel,
): unknown {
    if (model === undefined || value === null) {
        return value; // Return null/undefined values as-is
    }

    // Handle lists
    if (Array.isArray(value) && isList(model)) {
        const memberModel = listEntryModelOf(model);
        return value.map(v => convertWebSocketTagBasedToMatter(v, memberModel, clusterModel));
    }

    // Handle structs - convert numeric keys to camelCased member names
    if (isObject(value) && model.metabase?.name === "struct") {
        const valueKeys = Object.keys(value);
        const result: { [key: string]: unknown } = {};

        const memberById = getStructMembersById(model);
        // Python clients before matter-server 1.3.0 serialized struct fields by wire field name
        // (e.g. "presetHandle") instead of TLV tag, so unrecognized non-numeric keys are resolved
        // against the same name that convertMatterToWebSocketNameBased emits.
        const memberByWireName = getStructMembersByWireFieldName(model, clusterModel);
        for (const key of valueKeys) {
            const isTag = /^\d+$/.test(key);
            const member = isTag ? memberById.get(parseInt(key)) : memberByWireName.get(key);
            if (member !== undefined) {
                // Old Python clients send null for unset optional fields instead of omitting them.
                if (value[key] === null && !member.mandatory && !member.nullable) {
                    continue;
                }
                result[member.propertyName] = convertWebSocketTagBasedToMatter(value[key], member, clusterModel);
            } else {
                // Keep unknown keys as-is (fallback for unknown attributes)
                result[key] = value[key];
            }
        }
        return result;
    }

    return convertWebSocketGenericToMatter(value, model, clusterModel);
}

/**
 * Converts camelized name-based WebSocket data to Matter.js data format. Mainly to ensure binary and epoch data
 */
export function convertCommandDataToMatter(
    value: unknown,
    model: ValueModel | undefined,
    clusterModel: ClusterModel,
): unknown {
    if (model === undefined || value === null) {
        return value; // Return null/undefined values as-is
    }

    // Handle lists
    if (Array.isArray(value) && isList(model)) {
        const memberModel = listEntryModelOf(model);
        return value.map(v => convertCommandDataToMatter(v, memberModel, clusterModel));
    }

    // Handle structs - convert numeric keys to camelCased member names
    if (isObject(value) && model.metabase?.name === "struct") {
        const valueKeys = Object.keys(value);
        const result: { [key: string]: unknown } = {};

        const memberByName = getStructMembersByPropertyName(model);
        for (const key of valueKeys) {
            // Camelize the key to normalize PascalCase from Python CHIP SDK (e.g. DSTOffset -> dstOffset)
            const camelizedKey = camelize(key);
            const member = memberByName.get(camelizedKey);
            if (member !== undefined) {
                // Treat null for optional non-nullable fields as omitted (e.g. PINCode: null).
                // This preserves compatibility with clients that send null instead of omitting the field.
                if (value[key] === null && !member.mandatory && !member.nullable) {
                    continue;
                }
                result[camelizedKey] = convertCommandDataToMatter(value[key], member, clusterModel);
            } else {
                // Keep unknown keys as-is (fallback for unknown attributes)
                result[key] = value[key];
            }
        }
        return result;
    }

    return convertWebSocketGenericToMatter(value, model, clusterModel);
}

/**
 * Model conversion kinds, classified once per ValueModel and cached for fast dispatch.
 */
const enum ConvKind {
    Passthrough,
    EpochS,
    EpochUS,
    Bytes,
    Bitmap,
    Struct,
    List,
}

/** Primitive `typeof` results that pass through unchanged for schema-less (unknown) attributes. */
const PRIMITIVE_TYPEOF = new Set(["string", "number", "bigint", "boolean", "undefined"]);

/** Cached model-to-kind classification. Avoids repeated metabase property traversal. */
const modelKindCache = new WeakMap<ValueModel, ConvKind>();

/** Precomputed struct member info: avoids camelize() on every conversion. */
type StructMemberEntry = {
    readonly name: string;
    readonly rawName: string;
    readonly id: number;
    readonly model: ValueModel;
};
const structMemberCache = new WeakMap<ValueModel, StructMemberEntry[]>();

/** The element model of a list, cached: `members` is a getter that redoes the cluster's scope analysis on every read. */
const listEntryCache = new WeakMap<ValueModel, ValueModel | undefined>();

function listEntryModelOf(model: ValueModel): ValueModel | undefined {
    if (listEntryCache.has(model)) {
        return listEntryCache.get(model);
    }
    const entry = model.members.at(0);
    listEntryCache.set(model, entry);
    return entry;
}

/**
 * Cached bitmap member resolution. Unlike struct members (intrinsic to the model), bitmap bit
 * fields resolve via the cluster scope, so the cache is keyed by clusterModel first, then model.
 */
const bitmapMemberCache = new WeakMap<ClusterModel, WeakMap<ValueModel, FieldModel[]>>();

function classifyModel(model: ValueModel): ConvKind {
    let kind = modelKindCache.get(model);
    if (kind !== undefined) return kind;

    if (isList(model)) {
        kind = ConvKind.List;
    } else if (model.metabase?.name === "struct") {
        kind = ConvKind.Struct;
    } else if (model.metabase?.metatype === "bitmap") {
        kind = ConvKind.Bitmap;
    } else if (model.metabase?.metatype === "bytes") {
        kind = ConvKind.Bytes;
    } else if (model.metabase?.metatype === "integer") {
        kind =
            model.type === "epoch-s"
                ? ConvKind.EpochS
                : model.type === "epoch-us"
                  ? ConvKind.EpochUS
                  : ConvKind.Passthrough;
    } else {
        kind = ConvKind.Passthrough;
    }

    modelKindCache.set(model, kind);
    return kind;
}

function getStructMembers(model: ValueModel): StructMemberEntry[] {
    let members = structMemberCache.get(model);
    if (members !== undefined) return members;

    members = [];
    for (const member of model.members) {
        if (member.name !== undefined && member.id !== undefined) {
            members.push({ name: member.propertyName, rawName: member.name, id: member.id, model: member });
        }
    }
    structMemberCache.set(model, members);
    return members;
}

/**
 * Struct member lookups for the incoming (WebSocket/legacy -> Matter) converters, cached per model so
 * bulk conversions (e.g. legacy data migration) don't rebuild the map for every struct value.
 */
const structMembersByIdCache = new WeakMap<ValueModel, Map<number, ValueModel>>();
const structMembersByPropertyNameCache = new WeakMap<ValueModel, Map<string, ValueModel>>();
const structMembersByLowerNameCache = new WeakMap<ValueModel, Map<string, ValueModel>>();

function getStructMembersById(model: ValueModel): Map<number, ValueModel> {
    let members = structMembersByIdCache.get(model);
    if (members !== undefined) return members;

    members = new Map();
    for (const member of model.members) {
        if (member.id !== undefined) members.set(member.id, member);
    }
    structMembersByIdCache.set(model, members);
    return members;
}

function getStructMembersByPropertyName(model: ValueModel): Map<string, ValueModel> {
    let members = structMembersByPropertyNameCache.get(model);
    if (members !== undefined) return members;

    members = new Map();
    for (const member of model.members) {
        if (member.name !== undefined) members.set(member.propertyName, member);
    }
    structMembersByPropertyNameCache.set(model, members);
    return members;
}

function getStructMembersByLowerName(model: ValueModel): Map<string, ValueModel> {
    let members = structMembersByLowerNameCache.get(model);
    if (members !== undefined) return members;

    members = new Map();
    for (const member of model.members) {
        if (member.name !== undefined) members.set(member.name.toLowerCase(), member);
    }
    structMembersByLowerNameCache.set(model, members);
    return members;
}

/**
 * Wire field name lookups depend on cluster-qualified overrides in FIELD_NAME_OVERRIDES, so a
 * struct shared across clusters (e.g. a global struct) can map differently per cluster - cache
 * keyed by clusterModel first, then model, matching the getBitmapMembers pattern.
 */
const structMembersByWireNameCache = new WeakMap<ClusterModel, WeakMap<ValueModel, Map<string, ValueModel>>>();

function getStructMembersByWireFieldName(model: ValueModel, clusterModel: ClusterModel): Map<string, ValueModel> {
    let byModel = structMembersByWireNameCache.get(clusterModel);
    if (byModel === undefined) {
        byModel = new WeakMap();
        structMembersByWireNameCache.set(clusterModel, byModel);
    }

    let members = byModel.get(model);
    if (members !== undefined) return members;

    members = new Map();
    for (const member of model.members) {
        if (member.name === undefined) continue;
        const wireName = matterNameToWireField(member.name, clusterModel.name);
        members.set(wireName, member);
        // A member's wire name must win any key collision with another member's propertyName alias
        if (member.propertyName !== wireName && !members.has(member.propertyName)) {
            members.set(member.propertyName, member);
        }
    }
    byModel.set(model, members);
    return members;
}

function getBitmapMembers(model: ValueModel, clusterModel: ClusterModel): FieldModel[] {
    let byModel = bitmapMemberCache.get(clusterModel);
    if (byModel === undefined) {
        byModel = new WeakMap<ValueModel, FieldModel[]>();
        bitmapMemberCache.set(clusterModel, byModel);
    }

    let members = byModel.get(model);
    if (members !== undefined) return members;

    members = [...clusterModel.scope.membersOf(model)];
    byModel.set(model, members);
    return members;
}

/**
 * Uses the matter.js Model to convert the response data for read, subscribe and invoke into a tag-based response
 * including conversion of data types.
 *
 * Model classification and struct member info are cached in WeakMaps so that repeated calls
 * for the same model (e.g. across 160 nodes with identical clusters) skip the metabase traversal.
 */
export function convertMatterToWebSocketTagBased(
    value: unknown,
    model: ValueModel | undefined,
    clusterModel: ClusterModel | undefined,
): unknown {
    return convertMatterToWebSocket(value, model, clusterModel, true);
}

/**
 * Same as convertMatterToWebSocketTagBased but uses camelCase names instead of numeric tag IDs for struct keys.
 * Used for command (invoke) responses to match Python Matter Server behavior.
 */
export function convertMatterToWebSocketNameBased(
    value: unknown,
    model: ValueModel | undefined,
    clusterModel: ClusterModel | undefined,
): unknown {
    return convertMatterToWebSocket(value, model, clusterModel, false);
}

function convertMatterToWebSocket(
    value: unknown,
    model: ValueModel | undefined,
    clusterModel: ClusterModel | undefined,
    tagBased: boolean,
): unknown {
    if (value === null) {
        return null;
    }
    if (model === undefined) {
        if (Bytes.isBytes(value)) {
            return Bytes.toBase64(value);
        }
        if (Array.isArray(value)) {
            // Best-effort: recursively convert elements without schema
            return value.map(v => convertMatterToWebSocket(v, undefined, clusterModel, tagBased));
        }
        // matter.js decodes an unmodeled TLV structure to an object keyed by tag number
        if (isObject(value)) {
            return Object.fromEntries(
                Object.entries(value).map(([tag, member]) => [
                    tag,
                    convertMatterToWebSocket(member, undefined, clusterModel, tagBased),
                ]),
            );
        }
        if (!PRIMITIVE_TYPEOF.has(typeof value)) {
            return null;
        }
        return value;
    }

    switch (classifyModel(model)) {
        case ConvKind.Passthrough:
            return value;

        case ConvKind.EpochS:
            return typeof value === "number" ? value - MATTER_EPOCH_OFFSET_S : value;

        case ConvKind.EpochUS:
            return typeof value === "number" || typeof value === "bigint"
                ? BigInt(value) - MATTER_EPOCH_OFFSET_US
                : value;

        case ConvKind.Bytes:
            return value instanceof Uint8Array ? Bytes.toBase64(value) : value;

        case ConvKind.List: {
            if (!Array.isArray(value)) return value;
            const memberModel = listEntryModelOf(model);
            return value.map(v => convertMatterToWebSocket(v, memberModel, clusterModel, tagBased));
        }

        case ConvKind.Struct: {
            if (!isObject(value)) return value;
            const result: { [key: string]: unknown } = {};
            for (const { name, rawName, id, model: memberModel } of getStructMembers(model)) {
                if (Object.hasOwn(value, name)) {
                    const converted = convertMatterToWebSocket(value[name], memberModel, clusterModel, tagBased);
                    if (tagBased) {
                        result[id] = converted;
                    } else {
                        const wireName = matterNameToWireField(rawName, clusterModel?.name);
                        result[wireName] = converted;
                        if (wireName !== name) {
                            result[name] = converted;
                        }
                    }
                }
            }
            return result;
        }

        case ConvKind.Bitmap: {
            if (!isObject(value) || clusterModel === undefined) return value;
            let numberValue = 0;
            for (const member of getBitmapMembers(model, clusterModel)) {
                const memberTitle = member.title !== undefined ? camelize(member.title) : undefined;
                const memberValue =
                    member.name !== undefined && value[member.propertyName]
                        ? value[member.propertyName]
                        : memberTitle && value[memberTitle]
                          ? value[memberTitle]
                          : undefined;

                if (!memberValue) {
                    continue;
                }
                if (typeof memberValue !== "boolean" && typeof memberValue !== "number") {
                    throw new Error(`Invalid bitmap value for ${member.propertyName}: ${String(memberValue)}`);
                }

                const field = bitFieldOf(member);
                if (field !== undefined) {
                    numberValue |= packBitField(memberValue, field);
                }
            }
            // Bitmaps are unsigned on the wire, but |= yields a signed 32-bit result
            return numberValue >>> 0;
        }
    }
}

/** Chip JSON-like data strings can contain long numbers that are not supported by JSON.parse */
function parseChipJSON(json: string): unknown {
    json = json.replace(/: (\d{15,})[,}]/g, (match, number) => {
        const num = BigInt(number);
        if (num > Number.MAX_SAFE_INTEGER) {
            return match.replace(number, `"0x${num.toString(16)}"`);
        }
        return match;
    });

    return JSON.parse(json);
}

/** Use the matter.js model to convert the incoming data for write and invoke commands into the expected format. */
export function convertWebsocketDataToMatter(value: unknown, model: ValueModel): unknown {
    if (value === undefined) {
        return undefined;
    }
    if (value === "null" || value === null) {
        return null;
    }

    let data: unknown = value;

    if (isList(model)) {
        if (typeof data === "string") {
            data = parseChipJSON(data);
        }
        if (Array.isArray(data)) {
            const memberModel = listEntryModelOf(model)!;
            return data.map(v => convertWebsocketDataToMatter(v, memberModel));
        }
    }

    if (model.metabase?.name === "struct") {
        if (typeof data === "string") {
            data = parseChipJSON(data);
        }
        if (isObject(data)) {
            const members = getStructMembersByLowerName(model);
            const result: { [key: string]: unknown } = {};
            for (const key of Object.keys(data)) {
                const member = members.get(camelize(key).toLowerCase());
                if (member !== undefined) {
                    result[member.propertyName] = convertWebsocketDataToMatter(data[key], member);
                }
            }
            return result;
        }
    }

    if (
        (typeof data === "number" || typeof data === "bigint") &&
        (model.metabase?.metatype === "integer" || model.metabase?.metatype === "enum")
    ) {
        // Convert Epoch timestamps to Unix timestamps we use internally
        if (model.type === "epoch-s" && typeof data === "number") {
            return data + MATTER_EPOCH_OFFSET_S;
        }
        if (model.type === "epoch-us") {
            return BigInt(data) + MATTER_EPOCH_OFFSET_US;
        }
        return data;
    }

    if (typeof data === "string") {
        if (model.metabase?.metatype === "bytes" && data.startsWith("hex:")) {
            return Bytes.fromHex(data.slice(4));
        }

        if (model.metabase?.metatype === "bitmap") {
            const numberValue = parseInt(data);
            if (isNaN(numberValue)) {
                throw new Error("Invalid bitmap value");
            }
            const bitmapValue: { [key: string]: boolean | number } = {};
            for (const member of model.members) {
                if (member.name === undefined) {
                    continue;
                }
                const field = bitFieldOf(member);
                if (field === undefined) {
                    continue;
                }
                const decoded = unpackBitField(numberValue, field);
                if (decoded !== false && decoded !== 0) {
                    bitmapValue[member.propertyName] = decoded;
                }
            }
            return bitmapValue;
        }

        if (
            ((model.metabase?.metatype === "integer" || model.metabase?.metatype === "enum") &&
                data.startsWith("0x") &&
                data.match(/^0x[\da-fA-F]+$/)) ||
            data.match(/^-?[1-9]\d*$/) ||
            data === "0"
        ) {
            const numberValue = parseNumber(data);
            if (model.type === "epoch-s" && typeof numberValue === "number") {
                return numberValue + MATTER_EPOCH_OFFSET_S;
            }
            if (model.type === "epoch-us") {
                // epoch-us values can exceed 2^53, so only the unparsed string carries full precision
                return BigInt(data) + MATTER_EPOCH_OFFSET_US;
            }
            return numberValue;
        }

        if (model.metabase?.metatype === "boolean") {
            return data === "true" || data === "1" || data === "True";
        }

        if (model.metabase?.metatype === "string") {
            return data;
        }
    }

    logger.warn("UNHANDLED value ...", data, model.type, model.metatype, model.metabase?.metatype);

    return data;
}

export function getDateAsString(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");
    const milliseconds = String(date.getMilliseconds()).padStart(3, "0");
    const microseconds = "000"; // JavaScript Date object does not support microseconds

    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${milliseconds}${microseconds}`;
}

export function buildAttributePath(endpointId: number, clusterId: number, attributeId: number): string {
    return `${endpointId}/${clusterId}/${attributeId}`;
}

/** The numbers of a path; non-numeric parts and the wildcard values 0xffff / 0xffffffff are undefined. */
function pathNumbersOf(path: string) {
    const [endpointStr, clusterStr, thirdStr] = path.split("/");
    const numberOf = (part: string | undefined, wildcard: number) => {
        const value = part !== undefined && /^\d+$/.test(part) ? parseInt(part, 10) : undefined;
        return value === wildcard ? undefined : value;
    };
    return {
        endpoint: numberOf(endpointStr, 0xffff),
        cluster: numberOf(clusterStr, 0xffffffff),
        third: numberOf(thirdStr, 0xffffffff),
    };
}

/**
 * Parse an attribute path string into its components.
 * Supports wildcards (*) for endpoint, cluster, and attribute IDs.
 * Non-numeric values are treated as wildcards and returned as undefined.
 *
 * @param path - Attribute path string in format "endpoint/cluster/attribute"
 * @returns Object with endpointId, clusterId, attributeId - each undefined if wildcard
 * @throws ServerError with InvalidArguments when a number is not a valid id of its kind
 */
export function splitAttributePath(path: string): {
    endpointId: EndpointNumber | undefined;
    clusterId: ClusterId | undefined;
    attributeId: AttributeId | undefined;
} {
    const { endpoint, cluster, third } = pathNumbersOf(path);
    return idsOf(path, () => ({
        endpointId: endpoint !== undefined ? EndpointNumber(endpoint) : undefined,
        clusterId: cluster !== undefined ? ClusterId(cluster) : undefined,
        attributeId: third !== undefined ? AttributeId(third) : undefined,
    }));
}

/** The matter.js id types reject an id out of range for its kind. */
function idsOf<T>(path: string, ids: () => T): T {
    try {
        return ids();
    } catch (error) {
        if (error instanceof ValidationError) {
            throw ServerError.invalidArguments(`Invalid id in path "${path}": ${error.message}`);
        }
        throw error;
    }
}

/**
 * True when `path` has exactly `segments` parts, each a decimal number or `*`. {@link splitAttributePath} reads any
 * other part as a wildcard, so a typo would widen the request.
 */
export function isWellFormedPath(path: string, segments: number) {
    const parts = path.split("/");
    return parts.length === segments && parts.every(part => /^(\d+|\*)$/.test(part));
}

/** A status path in the request format; a wildcard the device left in the path stays "*". */
export function statusPathOf(...ids: (number | undefined)[]) {
    return ids.map(id => id ?? "*").join("/");
}

/** The wire `PathStatus` of a Matter status; `cluster_status` only when the device sent one. */
export function pathStatusOf({ status, clusterStatus }: { status: Status; clusterStatus?: number }): PathStatus {
    return clusterStatus === undefined ? { status } : { status, cluster_status: clusterStatus };
}

/**
 * Parse an event path string ("endpoint/cluster/event") into its components, with the same wildcard rules as
 * {@link splitAttributePath}.
 *
 * @throws ServerError with InvalidArguments when a number is not a valid id of its kind
 */
export function splitEventPath(path: string): {
    endpointId: EndpointNumber | undefined;
    clusterId: ClusterId | undefined;
    eventId: EventId | undefined;
} {
    const { endpoint, cluster, third } = pathNumbersOf(path);
    return idsOf(path, () => ({
        endpointId: endpoint !== undefined ? EndpointNumber(endpoint) : undefined,
        clusterId: cluster !== undefined ? ClusterId(cluster) : undefined,
        eventId: third !== undefined ? EventId(third) : undefined,
    }));
}

/** Convert one event occurrence into the `node_event` wire shape. */
export function convertEventToWebSocket(
    nodeId: NodeId,
    path: EventChange["path"],
    event: EventOccurrence,
): MatterNodeEvent {
    const { endpointId, clusterId, eventId } = path;

    let timestamp: number | bigint;
    let timestampType: number;
    if (event.epochTimestamp !== undefined) {
        timestamp = event.epochTimestamp;
        timestampType = 1; // Epoch
    } else if (event.systemTimestamp !== undefined) {
        timestamp = event.systemTimestamp;
        timestampType = 0; // System
    } else {
        timestamp = Date.now();
        timestampType = 2; // POSIX (fallback)
    }

    const clusterData = ClusterMap[clusterId];
    return {
        node_id: nodeId,
        endpoint_id: endpointId,
        cluster_id: clusterId,
        event_id: eventId,
        event_number: event.eventNumber,
        priority: event.priority,
        timestamp,
        timestamp_type: timestampType,
        data:
            event.data !== undefined
                ? convertMatterToWebSocketNameBased(event.data, clusterData?.events[eventId], clusterData?.model)
                : null,
    };
}
