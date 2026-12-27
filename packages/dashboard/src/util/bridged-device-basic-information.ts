/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterClient } from "@matter-server/ws-client";
import { tagField, toBoolean, toNumber, toText } from "./attribute-shapes.js";
import { unnamedEnumLabel } from "./enum-label.js";
import { formatHex } from "./format_hex.js";
import { BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID } from "./node-label.js";

const ATTR_VENDOR_NAME = 1;
const ATTR_VENDOR_ID = 2;
const ATTR_PRODUCT_NAME = 3;
const ATTR_PRODUCT_ID = 4;
const ATTR_HARDWARE_VERSION = 7;
const ATTR_HARDWARE_VERSION_STRING = 8;
const ATTR_SOFTWARE_VERSION = 9;
const ATTR_SOFTWARE_VERSION_STRING = 10;
const ATTR_MANUFACTURING_DATE = 11;
const ATTR_PART_NUMBER = 12;
const ATTR_PRODUCT_URL = 13;
const ATTR_PRODUCT_LABEL = 14;
const ATTR_SERIAL_NUMBER = 15;
const ATTR_REACHABLE = 17;
const ATTR_UNIQUE_ID = 18;
const ATTR_PRODUCT_APPEARANCE = 20;
const ATTR_CONFIGURATION_VERSION = 24;
const ATTR_FEATURE_MAP = 0xfffc;

const FEATURE_BRIDGED_ICD_SUPPORT = 1 << 20;

const PRODUCT_FINISH_NAMES: Record<number, string> = {
    0: "Other",
    1: "Matte",
    2: "Satin",
    3: "Polished",
    4: "Rugged",
    5: "Fabric",
};

const COLOR_NAMES: Record<number, string> = {
    0: "Black",
    1: "Navy",
    2: "Green",
    3: "Teal",
    4: "Maroon",
    5: "Purple",
    6: "Olive",
    7: "Gray",
    8: "Blue",
    9: "Lime",
    10: "Aqua",
    11: "Red",
    12: "Fuchsia",
    13: "Yellow",
    14: "White",
    15: "Nickel",
    16: "Chrome",
    17: "Brass",
    18: "Copper",
    19: "Silver",
    20: "Gold",
};

export interface BridgedDeviceDetail {
    label: string;
    value: string;
    /** Only set for an http(s) URL, so a device cannot supply a `javascript:` link. */
    href?: string;
}

export interface BridgedDeviceInfo {
    supported: boolean;
    reachable?: boolean;
    /** The attributes the bridge reports, in display order. */
    details: BridgedDeviceDetail[];
    supportsKeepActive: boolean;
}

/** "Acme (0x1234)", or whichever of the two parts is reported. */
function nameWithId(name: unknown, id: unknown): string | undefined {
    const text = toText(name);
    const number = toNumber(id);
    if (number === undefined) return text;
    return text === undefined ? formatHex(number) : `${text} (${formatHex(number)})`;
}

/** "1.2.0 (12)", or whichever of the two parts is reported. */
function versionText(versionString: unknown, version: unknown): string | undefined {
    const text = toText(versionString);
    const number = toNumber(version);
    if (number === undefined) return text;
    return text === undefined || text === String(number) ? String(number) : `${text} (${number})`;
}

/** ManufacturingDate is YYYYMMDD, optionally followed by vendor-specific characters. */
function manufacturingDateText(value: unknown): string | undefined {
    const text = toText(value);
    const match = text === undefined ? null : /^(\d{4})(\d{2})(\d{2})(.*)$/.exec(text);
    if (match === null) return text;
    const [, year, month, day, suffix] = match;
    return `${year}-${month}-${day}${suffix ? ` (${suffix.trim()})` : ""}`;
}

function appearanceText(value: unknown): string | undefined {
    const finish = toNumber(tagField(value, 0));
    const color = toNumber(tagField(value, 1));
    const parts = new Array<string>();
    if (finish !== undefined) parts.push(PRODUCT_FINISH_NAMES[finish] ?? unnamedEnumLabel(finish));
    if (color !== undefined) parts.push(COLOR_NAMES[color] ?? unnamedEnumLabel(color));
    return parts.length > 0 ? parts.join(", ") : undefined;
}

function httpUrl(text: string | undefined): string | undefined {
    if (text === undefined || !URL.canParse(text)) return undefined;
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
}

export function bridgedDeviceInfo(attributes: Record<string, unknown>, endpoint: number): BridgedDeviceInfo {
    const attr = (id: number) => attributes[`${endpoint}/${BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID}/${id}`];

    const productUrl = toText(attr(ATTR_PRODUCT_URL));
    const configurationVersion = toNumber(attr(ATTR_CONFIGURATION_VERSION));
    const candidates: Array<{ label: string; value: string | undefined; href?: string }> = [
        { label: "Vendor", value: nameWithId(attr(ATTR_VENDOR_NAME), attr(ATTR_VENDOR_ID)) },
        { label: "Product", value: nameWithId(attr(ATTR_PRODUCT_NAME), attr(ATTR_PRODUCT_ID)) },
        { label: "Product label", value: toText(attr(ATTR_PRODUCT_LABEL)) },
        { label: "Part number", value: toText(attr(ATTR_PART_NUMBER)) },
        { label: "Serial number", value: toText(attr(ATTR_SERIAL_NUMBER)) },
        { label: "Unique ID", value: toText(attr(ATTR_UNIQUE_ID)) },
        {
            label: "Hardware version",
            value: versionText(attr(ATTR_HARDWARE_VERSION_STRING), attr(ATTR_HARDWARE_VERSION)),
        },
        {
            label: "Software version",
            value: versionText(attr(ATTR_SOFTWARE_VERSION_STRING), attr(ATTR_SOFTWARE_VERSION)),
        },
        { label: "Configuration version", value: configurationVersion?.toString() },
        { label: "Manufactured", value: manufacturingDateText(attr(ATTR_MANUFACTURING_DATE)) },
        { label: "Appearance", value: appearanceText(attr(ATTR_PRODUCT_APPEARANCE)) },
        { label: "Product URL", value: productUrl, href: httpUrl(productUrl) },
    ];
    const details = candidates.filter((detail): detail is BridgedDeviceDetail => detail.value !== undefined);
    const reachable = toBoolean(attr(ATTR_REACHABLE));
    const featureMap = toNumber(attr(ATTR_FEATURE_MAP));

    return {
        supported: reachable !== undefined || featureMap !== undefined || details.length > 0,
        reachable,
        details,
        supportsKeepActive: ((featureMap ?? 0) & FEATURE_BRIDGED_ICD_SUPPORT) !== 0,
    };
}

/** Raw text of the KeepActive form inputs, in seconds. */
export interface KeepActiveForm {
    stayActive: string;
    timeout: string;
}

export interface KeepActiveParams {
    stayActiveDuration: number;
    timeoutMs: number;
}

const STAY_ACTIVE_MAX_SECONDS = Math.floor(0xffffffff / 1000);
const TIMEOUT_MIN_SECONDS = 30;
const TIMEOUT_MAX_SECONDS = 3600;

function wholeSeconds(text: string, min: number, max: number): number | undefined {
    const value = Number(text);
    return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

/** Validates the form against the KeepActive constraints; both fields go out in milliseconds. */
export function parseKeepActiveForm(form: KeepActiveForm): { params: KeepActiveParams } | { error: string } {
    const stayActive = wholeSeconds(form.stayActive, 1, STAY_ACTIVE_MAX_SECONDS);
    if (stayActive === undefined) {
        return { error: `Stay active must be a whole number of seconds from 1 to ${STAY_ACTIVE_MAX_SECONDS}.` };
    }
    const timeout = wholeSeconds(form.timeout, TIMEOUT_MIN_SECONDS, TIMEOUT_MAX_SECONDS);
    if (timeout === undefined) {
        return {
            error: `Request timeout must be a whole number of seconds from ${TIMEOUT_MIN_SECONDS} to ${TIMEOUT_MAX_SECONDS}.`,
        };
    }
    return { params: { stayActiveDuration: stayActive * 1000, timeoutMs: timeout * 1000 } };
}

export async function keepActive(
    client: Pick<MatterClient, "deviceCommand">,
    nodeId: number | bigint,
    endpoint: number,
    params: KeepActiveParams,
): Promise<void> {
    await client.deviceCommand(nodeId, endpoint, BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID, "KeepActive", {
        ...params,
    });
}
