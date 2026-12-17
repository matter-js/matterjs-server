/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { MODE_BASE_COMMON_TAG_NAMES, modeBaseInfo, type ModeBaseInfo } from "./mode-base.js";

export const WATER_HEATER_MODE_CLUSTER_ID = 0x9e;

/** ModeBase common tags plus WaterHeaterMode-specific tags (Matter 1.6 §9.6.7.1). */
const MODE_TAG_NAMES: Record<number, string> = {
    ...MODE_BASE_COMMON_TAG_NAMES,
    0x4000: "Off",
    0x4001: "Manual",
    0x4002: "Timed",
};

export function waterHeaterModeInfo(attributes: Record<string, unknown>, endpoint: number): ModeBaseInfo {
    return modeBaseInfo(attributes, endpoint, WATER_HEATER_MODE_CLUSTER_ID, MODE_TAG_NAMES);
}
