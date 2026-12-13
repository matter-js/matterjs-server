/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { attributeArray } from "./access-control.js";
import { asObject, pickNumber, tagField as field, toNumber, toText } from "./attribute-shapes.js";
import { MODE_CHANGE_STATUS_MANUFACTURER_RANGE, MODE_TAG_MANUFACTURER_RANGE, unnamedEnumLabel } from "./enum-label.js";
import { formatHex } from "./format_hex.js";

const ATTR_SUPPORTED_MODES = 0;
const ATTR_CURRENT_MODE = 1;

/** ModeBase's ModeChangeStatus enum (Matter 1.6 §1.10.7.2.1.2). */
const MODE_CHANGE_STATUS_NAMES: Record<number, string> = {
    0: "Success",
    1: "UnsupportedMode",
    2: "GenericFailure",
    3: "InvalidInMode",
};

/** ModeBase common tags (Matter 1.6 §1.10.8); derived clusters add their own from 0x4000. */
export const MODE_BASE_COMMON_TAG_NAMES: Readonly<Record<number, string>> = {
    0x0000: "Auto",
    0x0001: "Quick",
    0x0002: "Quiet",
    0x0003: "LowNoise",
    0x0004: "LowEnergy",
    0x0005: "Vacation",
    0x0006: "Min",
    0x0007: "Max",
    0x0008: "Night",
    0x0009: "Day",
};

export interface ModeTagInfo {
    mfgCode?: number;
    value: number;
    label: string;
}

export interface ModeOptionInfo {
    label: string;
    mode: number;
    tags: ModeTagInfo[];
}

export interface ModeBaseInfo {
    supportedModes: ModeOptionInfo[];
    currentMode?: number;
    currentModeLabel?: string;
}

export interface ChangeToModeResult {
    success: boolean;
    status: number;
    statusName: string;
    statusText?: string;
}

/**
 * MfgCode is the tag's namespace: the same Value means different things under different vendors, so a
 * manufacturer tag is never resolved against the standard table. Mirrors describeSemanticTag().
 */
function modeTagLabel(value: number, mfgCode: number | undefined, tagNames: Readonly<Record<number, string>>): string {
    if (mfgCode !== undefined) return `Mfg ${formatHex(mfgCode)} tag ${formatHex(value)}`;
    const name = tagNames[value];
    if (name !== undefined) return name;
    return unnamedEnumLabel(value, MODE_TAG_MANUFACTURER_RANGE, `Tag ${formatHex(value)}`);
}

/** ModeTagStruct is field-tag keyed: "0" MfgCode (optional), "1" Value. */
function decodeModeTag(entry: unknown, tagNames: Readonly<Record<number, string>>): ModeTagInfo | undefined {
    const value = toNumber(field(entry, 1));
    if (value === undefined) return undefined;
    const mfgCode = toNumber(field(entry, 0));
    return { mfgCode, value, label: modeTagLabel(value, mfgCode, tagNames) };
}

/** ModeOptionStruct is field-tag keyed: "0" Label, "1" Mode, "2" ModeTags. */
function decodeModeOption(entry: unknown, tagNames: Readonly<Record<number, string>>): ModeOptionInfo | undefined {
    const mode = toNumber(field(entry, 1));
    if (mode === undefined) return undefined;
    const tags = attributeArray(field(entry, 2))
        .map(tag => decodeModeTag(tag, tagNames))
        .filter((tag): tag is ModeTagInfo => tag !== undefined);
    return { label: toText(field(entry, 0)) ?? `Mode ${mode}`, mode, tags };
}

/**
 * @param tagNames - The common tags merged with the derived cluster's own tags.
 */
export function modeBaseInfo(
    attributes: Record<string, unknown>,
    endpoint: number,
    clusterId: number,
    tagNames: Readonly<Record<number, string>>,
): ModeBaseInfo {
    const supportedModes = attributeArray(attributes[`${endpoint}/${clusterId}/${ATTR_SUPPORTED_MODES}`])
        .map(entry => decodeModeOption(entry, tagNames))
        .filter((mode): mode is ModeOptionInfo => mode !== undefined);
    const currentMode = toNumber(attributes[`${endpoint}/${clusterId}/${ATTR_CURRENT_MODE}`]);
    const currentModeLabel = supportedModes.find(m => m.mode === currentMode)?.label;
    return { supportedModes, currentMode, currentModeLabel };
}

/**
 * Command responses are name-keyed (convertMatterToWebSocketNameBased), unlike the tag-keyed
 * attributes above. A response carrying no Status says nothing about the outcome, so it must not
 * read as Success.
 */
export function decodeChangeToModeResult(response: unknown): ChangeToModeResult {
    const obj = asObject(response);
    const status = obj === null ? null : pickNumber(obj, "status");
    if (status === null) {
        throw new Error("The device answered ChangeToMode without a status");
    }
    return {
        success: status === 0,
        status,
        statusName: MODE_CHANGE_STATUS_NAMES[status] ?? unnamedEnumLabel(status, MODE_CHANGE_STATUS_MANUFACTURER_RANGE),
        statusText: obj === null ? undefined : (toText(obj["statusText"]) ?? undefined),
    };
}
