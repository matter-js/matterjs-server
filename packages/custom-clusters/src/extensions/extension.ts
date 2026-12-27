/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    type AttributeElement,
    AttributeModel,
    ClusterModel,
    type CommandElement,
    CommandModel,
    type DatatypeElement,
    DatatypeModel,
    Matter,
    type Model,
    SchemaImplementationError,
    ValueModel,
} from "@matter/main/model";
import type { ClusterId } from "@matter/main/types";

/**
 * A vendor-specific attribute added to a standard cluster. Conformance is
 * always optional, so it cannot be declared.
 */
export type ExtensionAttribute = Omit<AttributeElement.Properties, "conformance">;

/**
 * A vendor-specific command added to a standard cluster. Conformance is
 * always optional, so it cannot be declared. A request and its response may
 * share an ID, so the direction is required to tell them apart. A request
 * without `response` is answered with a status only.
 */
export type ExtensionCommand = Omit<CommandElement.Properties, "conformance" | "direction"> &
    Required<Pick<CommandElement.Properties, "direction">>;

/**
 * A vendor-specific datatype added to a standard cluster, so extension attributes and commands can refer to it by
 * name. Structs must be datatypes: an attribute or field that defines a struct inline is rejected, because the Python
 * client generator cannot generate a class for it.
 */
export type ExtensionDatatype = DatatypeElement.Properties;

/**
 * Largest ID suffix of a manufacturer-specific attribute and command, and largest ID of a non-global field.
 *
 * @see MatterSpecification.v161.Core § 7.21.2.2, Table 102
 */
const MAX_ATTRIBUTE_SUFFIX = 0x4fff;
const MAX_COMMAND_SUFFIX = 0xff;
const MAX_FIELD_ID = 0xdf;

/**
 * Add vendor-specific (manufacturer extension) attributes, commands and datatypes to a
 * standard Matter cluster in the matter.js model.
 *
 * Unlike a custom cluster, these attributes and commands live inside a
 * standard cluster and use vendor-prefixed IDs (vendor ID in the upper 16 bits).
 */
export function clusterExtension(
    cluster: ClusterId | string,
    attributes: ExtensionAttribute[],
    commands: ExtensionCommand[] = [],
    datatypes: ExtensionDatatype[] = [],
): void {
    const clusterModel = Matter.clusters(cluster);
    if (clusterModel === undefined) {
        throw new SchemaImplementationError({ path: `${cluster}` }, "Cannot extend unknown cluster");
    }
    extendCluster(clusterModel, attributes, commands, datatypes);
}

/**
 * Add extension attributes, commands and datatypes to a resolved cluster model. Either everything is added or nothing
 * is. Every type name must resolve to a datatype of the extension, the cluster, its base cluster or the global model.
 */
export function extendCluster(
    cluster: ClusterModel,
    attributes: ExtensionAttribute[],
    commands: ExtensionCommand[] = [],
    datatypes: ExtensionDatatype[] = [],
): void {
    // A cluster model freezes once anything uses it, and pushing children then fails with an opaque TypeError
    if (Object.isFrozen(cluster.children)) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            "Cluster is already in use and can no longer be extended; register extensions before using any cluster",
        );
    }

    const datatypeModels = new Array<DatatypeModel>();
    for (const datatype of datatypes) {
        const model = new DatatypeModel(datatype);

        if (datatypeModels.some(existing => existing.name === model.name) || isKnownDatatype(cluster, model.name)) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Extension datatype "${model.name}" conflicts with an existing datatype of the same name`,
            );
        }

        datatypeModels.push(model);
    }

    const attributeModels = new Array<AttributeModel>();
    for (const attribute of attributes) {
        const model = new AttributeModel({ ...attribute, conformance: "O" });

        assertVendorPrefixedId(cluster, model);

        const conflict = [...cluster.properties, ...attributeModels].find(
            existing => existing.id === model.id || existing.propertyName === model.propertyName,
        );
        if (conflict !== undefined) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Extension attribute "${model.name}" (0x${model.id.toString(16)}) conflicts with "${conflict.name}" (0x${conflict.id?.toString(16)})`,
            );
        }

        attributeModels.push(model);
    }

    const commandModels = new Array<CommandModel>();
    for (const command of commands) {
        const model = new CommandModel({ ...command, conformance: "O" });

        assertVendorPrefixedId(cluster, model);
        assertFieldIds(cluster, model);

        const conflict = [...cluster.commands, ...commandModels].find(
            existing =>
                (existing.id === model.id && existing.isResponse === model.isResponse) ||
                existing.propertyName === model.propertyName,
        );
        if (conflict !== undefined) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Extension command "${model.name}" (0x${model.id.toString(16)}) conflicts with "${conflict.name}" (0x${conflict.id?.toString(16)})`,
            );
        }

        commandModels.push(model);
    }

    for (const model of commandModels) {
        assertResponseExists(cluster, model, commandModels);
    }

    const added = [...datatypeModels, ...attributeModels, ...commandModels];
    cluster.children.push(...added);
    try {
        for (const model of added) {
            assertValues(cluster, model);
        }
    } catch (error) {
        cluster.children.splice(cluster.children.length - added.length, added.length);
        throw error;
    }
}

/** Datatypes of the cluster, of its base clusters and of the global model, which an extension datatype would hide. */
function isKnownDatatype(cluster: ClusterModel, name: string) {
    for (let scope: Model | undefined = cluster; scope instanceof ClusterModel; scope = scope.base) {
        if (scope.datatypes.some(datatype => datatype.name === name)) {
            return true;
        }
    }
    return Matter.datatypes.some(datatype => datatype.name === name);
}

function valueModelsOf(model: Model): ValueModel[] {
    const own = model instanceof ValueModel ? [model] : [];
    return [...own, ...model.children.flatMap(child => valueModelsOf(child))];
}

/**
 * Checks of the values that need resolved types, so they run after the extension is added to the cluster:
 *
 * - Every type name resolves, and every datatype has a type. A value without a base fails only when a device value is
 *   encoded or decoded.
 * - Only a datatype or a command payload may be based on the global `struct`. The Python client generator gives a
 *   struct a class only when the struct is a named datatype.
 * - Fields of a struct datatype use non-global field IDs.
 */
function assertValues(cluster: ClusterModel, model: Model) {
    const globalStruct = Matter.datatypes.find(datatype => datatype.name === "struct");
    for (const value of valueModelsOf(model)) {
        const isDatatype = value instanceof DatatypeModel;
        if (value.base === undefined && (value.type !== undefined || isDatatype)) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                value.type === undefined
                    ? `Extension datatype "${value.name}" needs a type`
                    : `Type "${value.type}" of "${value.name}" in extension element "${model.name}" is not a known datatype`,
            );
        }
        if (!isDatatype && !(value instanceof CommandModel) && value.base === globalStruct) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `"${value.name}" of extension element "${model.name}" defines a struct inline; add it as an extension datatype and refer to it by name`,
            );
        }
        if (isDatatype && value.effectiveMetatype === "object") {
            assertFieldIds(cluster, value);
        }
    }
}

/**
 * Bounds are Matter's MEI bounds for manufacturer-specific attributes and commands, additionally requiring a vendor
 * prefix as extension attributes and commands are never standard.
 *
 * @see MatterSpecification.v161.Core § 7.21.2.2
 */
function assertVendorPrefixedId(cluster: ClusterModel, element: AttributeModel | CommandModel) {
    const kind = element instanceof CommandModel ? "command" : "attribute";
    const maxSuffix = element instanceof CommandModel ? MAX_COMMAND_SUFFIX : MAX_ATTRIBUTE_SUFFIX;
    const vendorId = element.id >>> 16;
    const suffix = element.id & 0xffff;
    if (vendorId < 0x0001 || vendorId > 0xfff4 || suffix > maxSuffix) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            `Extension ${kind} "${element.name}" must use a vendor prefixed ID of the form 0xVVVVIIII with a vendor ID of 0x0001 - 0xfff4 and an ID suffix of 0x0000 - 0x${maxSuffix.toString(16).padStart(4, "0")}`,
        );
    }
}

/** A misspelled response name would silently turn the request into one answered with a status only. */
function assertResponseExists(cluster: ClusterModel, command: CommandModel, added: CommandModel[]) {
    const response = command.response;
    if (!command.isRequest || response === undefined || response === "status") {
        return;
    }
    if (![...cluster.commands, ...added].some(candidate => candidate.isResponse && candidate.name === response)) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            `Extension command "${command.name}" names the response "${response}", which is not a response command of the cluster or of this extension`,
        );
    }
}

/** @see MatterSpecification.v161.Core § 7.21.2.2 */
function assertFieldIds(cluster: ClusterModel, owner: CommandModel | DatatypeModel) {
    const kind = owner instanceof CommandModel ? "command" : "datatype";
    for (const field of owner.children) {
        if (field.id === undefined || field.id < 0 || field.id > MAX_FIELD_ID) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Field "${field.name}" of extension ${kind} "${owner.name}" must use an ID of 0x00 - 0x${MAX_FIELD_ID.toString(16)}`,
            );
        }
    }
}
