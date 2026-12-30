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

/** id, name, type, nullable and writable of every attribute except the global ones; includes 0xf000 to 0xfff7. */
function attributes(id: number) {
    return [...cluster(id).attributes]
        .filter(attribute => attribute.id < 0xfff8)
        .map(attribute => [
            attribute.id,
            attribute.name,
            attribute.operationalBase?.name,
            !!attribute.effectiveQuality.nullable,
            attribute.writable,
        ]);
}

function commands(id: number) {
    return [...cluster(id).commands]
        .filter(command => !command.name.endsWith("Response"))
        .map(command => [command.id, command.name]);
}

function attributeTlv(clusterId: number, name: string) {
    const model = cluster(clusterId).attributes.find(candidate => candidate.name === name);
    if (model === undefined) {
        throw new ImplementationError(`ThirdReality attribute ${name} is not registered`);
    }
    return TlvOfModel(model);
}

function commandTlv(clusterId: number, name: string) {
    const model = cluster(clusterId).commands.find(candidate => candidate.name === name);
    if (model === undefined) {
        throw new ImplementationError(`ThirdReality command ${name} is not registered`);
    }
    return TlvOfModel(model);
}

describe("ThirdReality clusters", () => {
    it("models the Smart Plug PW10 energy reset command", () => {
        expect(cluster(0x1407fc21).name).to.equal("ThirdRealityElectricalPowerResetCluster");
        expect(attributes(0x1407fc21)).to.deep.equal([]);
        expect(commands(0x1407fc21)).to.deep.equal([[0x00, "reset"]]);
    });

    it("models the Smart Plug PW10 overload protection", () => {
        expect(cluster(0x1407fc22).name).to.equal("ThirdRealityProtectSwitchCluster");
        expect(attributes(0x1407fc22)).to.deep.equal([[0x0000, "protectSwitch", "bool", false, true]]);
        expect(commands(0x1407fc22)).to.deep.equal([
            [0x00, "off"],
            [0x01, "on"],
            [0x02, "toggle"],
        ]);
    });

    it("models the Smart Timer Light TL2 time zone settings", () => {
        expect(cluster(0x1407fc05).name).to.equal("ThirdRealityTimerZoneCluster");
        expect(attributes(0x1407fc05)).to.deep.equal([
            [0x0000, "timeZone", "uint8", false, true],
            [0x0001, "syncEnabled", "bool", false, true],
            [0x0002, "dstEnabled", "bool", false, true],
        ]);
        expect(commands(0x1407fc05)).to.deep.equal([]);
    });

    it("models the Smart Timer Light TL2 radar sensitivity settings", () => {
        expect(cluster(0x1407fc06).name).to.equal("ThirdRealityRadarSensitivityCluster");
        expect(attributes(0x1407fc06)).to.deep.equal([
            [0xf002, "sensitivityLevel", "uint8", false, true],
            [0xf004, "motionSensitivity", "uint8", false, true],
            [0xf005, "presenceSensitivity", "uint8", false, true],
            [0xf006, "exitPresence", "uint8", false, true],
        ]);
    });

    it("models the Smart Timer Light TL2 timer", () => {
        expect(cluster(0x1407fc07).name).to.equal("ThirdRealityTimerCluster");
        expect(attributes(0x1407fc07)).to.deep.equal([
            [0x0000, "setTime", "elapsed-s", false, false],
            [0x0001, "timeRemaining", "elapsed-s", false, false],
            [0x0002, "timerState", "uint8", false, false],
        ]);
        expect(commands(0x1407fc07)).to.deep.equal([
            [0x00, "setTimer"],
            [0x02, "addTime"],
        ]);
    });

    it("limits the time zone to 0 to 24", () => {
        const tlv = attributeTlv(0x1407fc05, "timeZone");
        expect(() => tlv.encode(0)).not.to.throw();
        expect(() => tlv.encode(24)).not.to.throw();
        expect(() => tlv.encode(25)).to.throw(/above the maximum/);
    });

    it("limits the radar sensitivity values to their range", () => {
        const sensitivityLevel = attributeTlv(0x1407fc06, "sensitivityLevel");
        expect(() => sensitivityLevel.encode(1)).not.to.throw();
        expect(() => sensitivityLevel.encode(6)).not.to.throw();
        expect(() => sensitivityLevel.encode(0)).to.throw(/below the minimum/);
        expect(() => sensitivityLevel.encode(7)).to.throw(/above the maximum/);

        for (const name of ["motionSensitivity", "presenceSensitivity"]) {
            const tlv = attributeTlv(0x1407fc06, name);
            expect(() => tlv.encode(0)).not.to.throw();
            expect(() => tlv.encode(20)).not.to.throw();
            expect(() => tlv.encode(21)).to.throw(/above the maximum/);
        }

        const exitPresence = attributeTlv(0x1407fc06, "exitPresence");
        expect(() => exitPresence.encode(1)).not.to.throw();
        expect(() => exitPresence.encode(4)).not.to.throw();
        expect(() => exitPresence.encode(5)).to.throw(/above the maximum/);
    });

    it("requires the duration in the timer commands", () => {
        const setTimer = commandTlv(0x1407fc07, "setTimer");
        expect(() => setTimer.encode({ newTime: 60 })).not.to.throw();
        expect(() => setTimer.encode({})).to.throw();

        const addTime = commandTlv(0x1407fc07, "addTime");
        expect(() => addTime.encode({ additionalTime: 30 })).not.to.throw();
        expect(() => addTime.encode({})).to.throw();
    });
});
