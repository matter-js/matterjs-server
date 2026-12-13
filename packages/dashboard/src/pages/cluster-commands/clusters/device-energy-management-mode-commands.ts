/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { customElement } from "lit/decorators.js";
import {
    DEVICE_ENERGY_MANAGEMENT_MODE_CLUSTER_ID,
    deviceEnergyManagementModeInfo,
} from "../../../util/device-energy-management-mode.js";
import { ModeBaseClusterCommands } from "../mode-base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

@customElement("device-energy-management-mode-cluster-commands")
class DeviceEnergyManagementModeClusterCommands extends ModeBaseClusterCommands {
    protected readonly clusterId = DEVICE_ENERGY_MANAGEMENT_MODE_CLUSTER_ID;
    protected readonly panelTitle = "Device Energy Management Mode";

    protected modeInfo(attributes: Record<string, unknown>, endpoint: number) {
        return deviceEnergyManagementModeInfo(attributes, endpoint);
    }
}

registerClusterCommands(DEVICE_ENERGY_MANAGEMENT_MODE_CLUSTER_ID, "device-energy-management-mode-cluster-commands");

declare global {
    interface HTMLElementTagNameMap {
        "device-energy-management-mode-cluster-commands": DeviceEnergyManagementModeClusterCommands;
    }
}
