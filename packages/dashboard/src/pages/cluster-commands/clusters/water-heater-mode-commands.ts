/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { customElement } from "lit/decorators.js";
import { WATER_HEATER_MODE_CLUSTER_ID, waterHeaterModeInfo } from "../../../util/water-heater-mode.js";
import { ModeBaseClusterCommands } from "../mode-base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

@customElement("water-heater-mode-cluster-commands")
class WaterHeaterModeClusterCommands extends ModeBaseClusterCommands {
    protected readonly clusterId = WATER_HEATER_MODE_CLUSTER_ID;
    protected readonly panelTitle = "Water Heater Mode";

    protected modeInfo(attributes: Record<string, unknown>, endpoint: number) {
        return waterHeaterModeInfo(attributes, endpoint);
    }
}

registerClusterCommands(WATER_HEATER_MODE_CLUSTER_ID, "water-heater-mode-cluster-commands");

declare global {
    interface HTMLElementTagNameMap {
        "water-heater-mode-cluster-commands": WaterHeaterModeClusterCommands;
    }
}
