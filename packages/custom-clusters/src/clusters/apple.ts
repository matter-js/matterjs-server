/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { attribute, bool, cluster, nullable, uint8, uint16, writable } from "@matter/main/model";

/**
 * Apple (vendor ID 0x1349/4937): backs the Energy Efficiency (grid forecast) feature of Apple Home, as served by an
 * Aqara Thermostat Hub W200. Apple has not published this cluster, so attribute names are placeholders and types are
 * those observed on that device. Its command 0x00 is not modeled because its fields are unknown.
 */
@cluster(0x1349fc05)
export class AppleEnergyEfficiencyCluster {
    @attribute(0x0000, bool, writable)
    appleAttr0000?: boolean;

    @attribute(0x0001, uint8)
    appleAttr0001?: number;

    @attribute(0x0002, uint8)
    appleAttr0002?: number;

    @attribute(0x0003, uint8)
    appleAttr0003?: number;

    @attribute(0x0004, bool)
    appleAttr0004?: boolean;

    @attribute(0x0005, uint8, nullable)
    appleAttr0005?: number | null;

    @attribute(0x0006, bool)
    appleAttr0006?: boolean;

    @attribute(0x0007, uint8)
    appleAttr0007?: number;

    @attribute(0x0008, uint8, nullable)
    appleAttr0008?: number | null;

    @attribute(0x0009, uint8, nullable)
    appleAttr0009?: number | null;

    @attribute(0x1000, uint16)
    appleAttr1000?: number;

    @attribute(0x1001, uint16)
    appleAttr1001?: number;

    @attribute(0x1002, bool)
    appleAttr1002?: boolean;

    @attribute(0x1003, uint16)
    appleAttr1003?: number;

    @attribute(0x1004, uint16)
    appleAttr1004?: number;
}

/** Client side of the Energy Efficiency feature: a device lists it in its Descriptor ClientList only. */
@cluster(0x1349fc06)
export class AppleEnergyEfficiencyClientCluster {}
