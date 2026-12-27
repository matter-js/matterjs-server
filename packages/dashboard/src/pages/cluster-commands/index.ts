/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Cluster-specific command panels.
 * Import this file to register all cluster command components.
 */

// Registry exports
export {
    getClusterCommandsTag,
    hasClusterCommands,
    registerClusterCommands,
    rendersClusterCommandsWhenOffline,
    type ClusterCommandsRegistration,
} from "./registry.js";

// Base class for creating new cluster commands
export { BaseClusterCommands } from "./base-cluster-commands.js";
export { ModeBaseClusterCommands } from "./mode-base-cluster-commands.js";

// Cluster command components (auto-register on import)
import "./clusters/access-control-commands.js";
import "./clusters/ambient-context-sensing-commands.js";
import "./clusters/avsum-commands.js";
import "./clusters/basic-information-commands.js";
import "./clusters/binding-commands.js";
import "./clusters/bridged-device-basic-information-commands.js";
import "./clusters/camera-av-stream-management-commands.js";
import "./clusters/chime-commands.js";
import "./clusters/closure-control-commands.js";
import "./clusters/closure-dimension-commands.js";
import "./clusters/commodity-price-commands.js";
import "./clusters/commodity-tariff-commands.js";
import "./clusters/device-energy-management-mode-commands.js";
import "./clusters/device-energy-management-commands.js";
import "./clusters/door-lock-commands.js";
import "./clusters/electrical-grid-conditions-commands.js";
import "./clusters/energy-evse-commands.js";
import "./clusters/icd-management-commands.js";
import "./clusters/ikea-valve-calibration-commands.js";
import "./clusters/level-control-commands.js";
import "./clusters/media-playback-commands.js";
import "./clusters/meter-identification-commands.js";
import "./clusters/occupancy-sensing-commands.js";
import "./clusters/on-off-commands.js";
import "./clusters/operational-state-commands.js";
import "./clusters/power-source-commands.js";
import "./clusters/service-area-commands.js";
import "./clusters/thermostat-commands.js";
import "./clusters/user-label-commands.js";
import "./clusters/water-heater-management-commands.js";
import "./clusters/water-heater-mode-commands.js";
import "./clusters/zone-management-commands.js";
