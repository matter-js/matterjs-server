/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Matter } from "@matter/main/model";
import "../src/register.js";

function attributesOf(clusterId: number) {
    const cluster = Matter.clusters.find(model => model.id === clusterId);
    expect(cluster, `cluster 0x${clusterId.toString(16)} is registered`).to.exist;
    return [...(cluster?.attributes ?? [])]
        .filter(attribute => !attribute.isGlobal)
        .map(attribute => [
            attribute.id,
            attribute.name,
            attribute.effectiveMetatype,
            attribute.writable,
            attribute.nullable,
        ]);
}

describe("Zimi clusters", () => {
    it("registers the device-wide Senoa settings", () => {
        expect(attributesOf(0x1522fc00)).to.deep.equal([
            [0x0001, "proxEnable", "boolean", true, false],
            [0x0002, "proxIdleBrightness", "integer", true, false],
            [0x0010, "ledMode", "enum", true, false],
            [0x0012, "minBrightness", "integer", true, false],
            [0x0013, "maxBrightness", "integer", true, false],
            [0x0020, "onColor", "integer", true, false],
            [0x0021, "onSoftTone", "integer", true, false],
            [0x0022, "offColor", "integer", true, false],
            [0x0023, "offSoftTone", "integer", true, false],
        ]);
    });

    it("registers the per-endpoint Switch settings with nullable button colors", () => {
        expect(attributesOf(0x1522fc01)).to.deep.equal([
            [0x0010, "powerLockEnable", "boolean", true, false],
            [0x0011, "autoOffEnable", "boolean", true, false],
            [0x0012, "autoOffTimeSecond", "integer", true, false],
            [0x0020, "onColor", "integer", true, true],
            [0x0021, "onSoftTone", "integer", true, true],
            [0x0022, "offColor", "integer", true, true],
            [0x0023, "offSoftTone", "integer", true, true],
        ]);
    });
});
