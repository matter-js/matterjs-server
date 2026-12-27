/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ImplementationError } from "@matter/main";
import { type ClusterModel, Matter } from "@matter/main/model";
import { TlvOfModel } from "@matter/main/types";
import "../src/register.js";

function cluster(id: number): ClusterModel {
    const model = Matter.clusters.find(candidate => candidate.id === id);
    if (model === undefined) {
        throw new ImplementationError(`Cluster 0x${id.toString(16)} is not registered`);
    }
    return model;
}

function attributes(id: number) {
    const own = [...cluster(id).attributes].filter(attribute => attribute.id < 0xf000);
    return own.map(attribute => [
        attribute.id,
        attribute.name,
        attribute.operationalBase?.name,
        !!attribute.effectiveQuality.nullable,
        attribute.writable,
    ]);
}

function attributeTlv(clusterId: number, name: string) {
    const model = cluster(clusterId).attributes.find(candidate => candidate.name === name);
    if (model === undefined) {
        throw new ImplementationError(`Zimi attribute ${name} is not registered`);
    }
    return TlvOfModel(model);
}

describe("Zimi clusters", () => {
    it("models the device-wide Senoa settings", () => {
        expect(attributes(0x1522fc00)).to.deep.equal([
            [0x0001, "proxEnable", "bool", false, true],
            [0x0002, "proxIdleBrightness", "percent", false, true],
            [0x0010, "ledMode", "LedModeEnum", false, true],
            [0x0012, "minBrightness", "percent", false, true],
            [0x0013, "maxBrightness", "percent", false, true],
            [0x0020, "onColor", "uint8", false, true],
            [0x0021, "onSoftTone", "uint8", false, true],
            [0x0022, "offColor", "uint8", false, true],
            [0x0023, "offSoftTone", "uint8", false, true],
        ]);
    });

    it("models the per-endpoint Switch settings with nullable button colors", () => {
        expect(attributes(0x1522fc01)).to.deep.equal([
            [0x0010, "powerLockEnable", "bool", false, true],
            [0x0011, "autoOffEnable", "bool", false, true],
            [0x0012, "autoOffTimeSecond", "uint32", false, true],
            [0x0020, "onColor", "uint8", true, true],
            [0x0021, "onSoftTone", "uint8", true, true],
            [0x0022, "offColor", "uint8", true, true],
            [0x0023, "offSoftTone", "uint8", true, true],
        ]);
    });

    it("names the LED modes", () => {
        const ledMode = cluster(0x1522fc00).attributes.find(attribute => attribute.name === "ledMode");
        expect(ledMode?.operationalBase?.children.map(value => [value.id, value.name])).to.deep.equal([
            [0, "Ambient"],
            [1, "Fixed"],
        ]);
    });

    it("refuses a brightness above 100 percent", () => {
        for (const name of ["proxIdleBrightness", "minBrightness", "maxBrightness"]) {
            const tlv = attributeTlv(0x1522fc00, name);
            expect(() => tlv.encode(100)).not.to.throw();
            expect(() => tlv.encode(101)).to.throw(/above the maximum/);
        }
    });

    it("limits the auto-off time to 1 second to 1 day", () => {
        const tlv = attributeTlv(0x1522fc01, "autoOffTimeSecond");
        expect(() => tlv.encode(1)).not.to.throw();
        expect(() => tlv.encode(86400)).not.to.throw();
        expect(() => tlv.encode(0)).to.throw(/below the minimum/);
        expect(() => tlv.encode(86401)).to.throw(/above the maximum/);
    });
});
