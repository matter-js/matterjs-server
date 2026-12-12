/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { MODE_BASE_COMMON_TAG_NAMES, modeBaseInfo, type ModeBaseInfo } from "./mode-base.js";

export { decodeChangeToModeResult, type ChangeToModeResult } from "./mode-base.js";

export const DEVICE_ENERGY_MANAGEMENT_MODE_CLUSTER_ID = 159;

/** DeviceEnergyManagementMode-specific tags (Matter 1.6 §9.5.7.1). */
const MODE_TAG_NAMES: Record<number, string> = {
    ...MODE_BASE_COMMON_TAG_NAMES,
    0x4000: "NoOptimization",
    0x4001: "DeviceOptimization",
    0x4002: "LocalOptimization",
    0x4003: "GridOptimization",
};

export function deviceEnergyManagementModeInfo(attributes: Record<string, unknown>, endpoint: number): ModeBaseInfo {
    return modeBaseInfo(attributes, endpoint, DEVICE_ENERGY_MANAGEMENT_MODE_CLUSTER_ID, MODE_TAG_NAMES);
}
