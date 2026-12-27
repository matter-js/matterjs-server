/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Bytes, ImplementationError } from "@matter/main";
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

function commandSchema(name: string, clusterId = 0x120bfc01) {
    const model = cluster(clusterId).commands.find(candidate => candidate.name === name);
    if (model === undefined) {
        throw new ImplementationError(`Heiman command ${name} is not registered`);
    }
    return { id: model.id, tlv: TlvOfModel(model) };
}

describe("Heiman cluster", () => {
    it("encodes the mutingSensor field with tag 0 (characterization)", () => {
        expect(Bytes.toHex(commandSchema("mutingSensor").tlv.encode({ mutingTime: 30 }))).to.equal("1524001e18");
    });

    it("refuses a mutingSensor request without mutingTime", () => {
        expect(() => commandSchema("mutingSensor").tlv.encode({})).to.throw();
    });

    it("encodes each sirenActivate field with its own tag", () => {
        const { id, tlv } = commandSchema("sirenActivate");
        expect(id).to.equal(0x01);
        expect(Bytes.toHex(tlv.encode({ sirenType: 1, volume: 50, duration: 60 }))).to.equal("1524000124013224023c18");
    });

    it("refuses a sirenActivate request without duration", () => {
        expect(() => commandSchema("sirenActivate").tlv.encode({ sirenType: 1, volume: 50 })).to.throw();
    });
});

/** id, name, type, nullable, and the privilege a write needs (undefined: read only). */
function attributes(id: number) {
    const own = [...cluster(id).attributes].filter(attribute => attribute.id < 0xf000);
    return own.map(attribute => [
        attribute.id,
        attribute.name,
        attribute.listEntry ? `list[${attribute.listEntry.operationalBase?.name}]` : attribute.operationalBase?.name,
        !!attribute.effectiveQuality.nullable,
        attribute.writable ? attribute.effectiveAccess.writePriv : undefined,
    ]);
}

function attributeTlv(clusterId: number, name: string) {
    const model = cluster(clusterId).attributes.find(candidate => candidate.name === name);
    if (model === undefined) {
        throw new ImplementationError(`Heiman attribute ${name} is not registered`);
    }
    return TlvOfModel(model);
}

describe("Heiman function-specific clusters", () => {
    it("models the temperature and humidity cluster", () => {
        expect(cluster(0x120bfe90).revision).to.equal(1);
        expect(attributes(0x120bfe90)).to.deep.equal([
            [0x0000, "temperatureOffset", "int16", false, "M"],
            [0x0001, "humidityOffset", "int16", false, "M"],
            [0x0002, "dewPointTemperature", "int16", true, undefined],
            [0x0003, "dewPointHighThreshold", "int16", false, "M"],
            [0x0004, "dewPointLowThreshold", "int16", false, "M"],
            [0x0005, "temperatureHumidityIndex", "int16", true, undefined],
            [0x0006, "thiLowThreshold", "int16", false, "M"],
            [0x0007, "thiHighThreshold", "int16", false, "M"],
            [0x0008, "heatIndex", "int16", true, undefined],
            [0x0009, "heatIndexHighThreshold", "int16", false, "M"],
            [0x000a, "heatIndexLowThreshold", "int16", false, "M"],
            [0x000b, "temperatureHighThreshold", "int16", false, "M"],
            [0x000c, "humidityHighThreshold", "uint16", false, "M"],
            [0x000d, "temperatureLowThreshold", "int16", false, "M"],
            [0x000e, "humidityLowThreshold", "uint16", false, "M"],
            [0x000f, "vpd", "uint16", true, undefined],
            [0x0010, "vpdHighThreshold", "uint16", false, "M"],
            [0x0011, "vpdLowThreshold", "uint16", false, "M"],
        ]);
    });

    it("declares a range of 0 to 100.00 for both humidity thresholds", () => {
        for (const name of ["humidityHighThreshold", "humidityLowThreshold"]) {
            const tlv = attributeTlv(0x120bfe90, name);
            expect(() => tlv.encode(10000), name).not.to.throw();
            expect(() => tlv.encode(10001), name).to.throw(/above the maximum/);
        }
    });

    it("declares a range of -15.00 to 15.00 for both offsets", () => {
        for (const name of ["temperatureOffset", "humidityOffset"]) {
            const tlv = attributeTlv(0x120bfe90, name);
            expect(() => tlv.encode(-1500), name).not.to.throw();
            expect(() => tlv.encode(1500), name).not.to.throw();
            expect(() => tlv.encode(-1501), name).to.throw(/below the minimum/);
            expect(() => tlv.encode(1501), name).to.throw(/above the maximum/);
        }
    });

    it("models the smoke and CO cluster", () => {
        const model = cluster(0x120bfe91);
        expect(model.revision).to.equal(1);
        expect(
            model.features.map(feature => [Number(feature.key), feature.name, String(feature.conformance)]),
        ).to.deep.equal([
            [0, "SMOKE", "O.a+"],
            [1, "CO", "O.a+"],
        ]);
        expect(attributes(0x120bfe91)).to.deep.equal([
            [0x0000, "smokeRawValue", "octstr", true, undefined],
            [0x0001, "smokeParticleType", "SmokeParticleTypeEnum", true, undefined],
        ]);

        const raw = attributeTlv(0x120bfe91, "smokeRawValue");
        expect(raw.decode(raw.encode(Bytes.fromHex("01ff")))).to.deep.equal(Bytes.fromHex("01ff"));
        expect(raw.decode(raw.encode(null))).to.equal(null);
        expect(() => raw.encode(new Uint8Array(512))).not.to.throw();
        expect(() => raw.encode(new Uint8Array(513))).to.throw(/too long/);
    });

    it("models the visual indicator cluster", () => {
        expect(cluster(0x120bfe92).revision).to.equal(1);
        expect(attributes(0x120bfe92)).to.deep.equal([
            [0x0000, "indicatorLightOnOffControl", "bool", false, "M"],
            [0x0001, "indicatorLightLevelControl", "uint8", false, "M"],
        ]);
    });

    it("models the sound cluster", () => {
        const model = cluster(0x120bfe93);
        expect(model.revision).to.equal(1);
        expect(attributes(0x120bfe93)).to.deep.equal([
            [0x0000, "volumePercent", "percent", false, "M"],
            [0x0001, "volumeLevel", "VolumeLevelEnum", false, "M"],
            [0x0002, "supportedSounds", "SoundBitmap", false, undefined],
        ]);
        expect(
            model.commands.map(command => [command.id, command.name, command.effectiveAccess.writePriv]),
        ).to.deep.equal([
            [0x00, "startSiren", "O"],
            [0x01, "stopSiren", "O"],
            [0x02, "mute", "O"],
        ]);

        const percent = attributeTlv(0x120bfe93, "volumePercent");
        expect(() => percent.encode(100)).not.to.throw();
        expect(() => percent.encode(101)).to.throw(/above the maximum/);
    });

    it("maps each sound to its published mask", () => {
        const sounds = attributeTlv(0x120bfe93, "supportedSounds");
        const encoded = (name: string) => Bytes.toHex(sounds.encode({ [name]: true }));
        expect(
            ["smokeAlarm", "coAlarm", "doorbell", "tone110", "tone119", "tone120", "tone911"].map(encoded),
        ).to.deep.equal(["0401", "0402", "0404", "0408", "0410", "0420", "0440"]);
    });

    it("encodes startSiren with field tags 0 and 1", () => {
        const { tlv } = commandSchema("startSiren", 0x120bfe93);
        expect(Bytes.toHex(tlv.encode({ sound: { doorbell: true }, duration: 60 }))).to.equal("1524000424013c18");
        expect(() => tlv.encode({ sound: { doorbell: true }, duration: 0 })).to.throw(/below the minimum/);
    });

    it("encodes mute with field tags 0 and 1", () => {
        const { tlv } = commandSchema("mute", 0x120bfe93);
        expect(Bytes.toHex(tlv.encode({ muted: true, duration: 60 }))).to.equal("15290024013c18");
        expect(Bytes.toHex(tlv.encode({ muted: false, duration: 0 }))).to.equal("15280024010018");
    });

    it("models the system settings cluster", () => {
        const model = cluster(0x120bfeff);
        expect(model.revision).to.equal(1);
        expect(attributes(0x120bfeff)).to.deep.equal([
            [0x0000, "doNotDisturbEnabled", "bool", false, "M"],
            [0x0001, "doNotDisturbSchedule", "HeimanDoNotDisturbScheduleStruct", false, "M"],
            [0x0002, "diagnosticsEnable", "bool", false, "M"],
        ]);
        expect(
            model.commands.map(command => [command.id, command.name, command.effectiveAccess.writePriv]),
        ).to.deep.equal([[0x00, "permitChildDeviceJoin", "A"]]);
    });

    it("declares the minutes of a day as range of the Do Not Disturb schedule", () => {
        const tlv = attributeTlv(0x120bfeff, "doNotDisturbSchedule");
        expect(Bytes.toHex(tlv.encode({ startMinute: 1200, endMinute: 480 }))).to.equal("152500b0042501e00118");
        expect(() => tlv.encode({ startMinute: 1440, endMinute: 480 })).to.throw(/above the maximum/);
        expect(() => tlv.encode({ startMinute: 1200, endMinute: 1440 })).to.throw(/above the maximum/);
    });

    it("refuses an unlimited child device join window", () => {
        const { tlv } = commandSchema("permitChildDeviceJoin", 0x120bfeff);
        expect(Bytes.toHex(tlv.encode({ duration: 254 }))).to.equal("152400fe18");
        expect(() => tlv.encode({ duration: 255 })).to.throw(/above the maximum/);
    });

    it("uses the published enum values", () => {
        const values = (clusterId: number, name: string) =>
            cluster(clusterId)
                .attributes.find(attribute => attribute.name === name)
                ?.operationalBase?.children.map(value => [value.id, value.name]);
        expect(values(0x120bfe91, "smokeParticleType")).to.deep.equal([
            [0, "Normal"],
            [1, "WaterMist"],
            [2, "CookingFumes"],
            [3, "Wood"],
            [4, "Foam"],
        ]);
        expect(values(0x120bfe93, "volumeLevel")).to.deep.equal([
            [0, "Low"],
            [1, "Medium"],
            [2, "High"],
        ]);
    });

    it("refuses a value with any field missing", () => {
        const cases: [string, { encode(value: unknown): unknown }, Record<string, unknown>][] = [
            ["startSiren", commandSchema("startSiren", 0x120bfe93).tlv, { sound: { doorbell: true }, duration: 60 }],
            ["mute", commandSchema("mute", 0x120bfe93).tlv, { muted: true, duration: 60 }],
            ["permitChildDeviceJoin", commandSchema("permitChildDeviceJoin", 0x120bfeff).tlv, { duration: 60 }],
            ["schedule", attributeTlv(0x120bfeff, "doNotDisturbSchedule"), { startMinute: 1200, endMinute: 480 }],
        ];
        for (const [name, tlv, complete] of cases) {
            expect(() => tlv.encode(complete), name).not.to.throw();
            for (const missing of Object.keys(complete)) {
                const partial = Object.fromEntries(Object.entries(complete).filter(([key]) => key !== missing));
                expect(() => tlv.encode(partial), `${name} without ${missing}`).to.throw(new RegExp(missing, "i"));
            }
        }
    });

    it("accepts the full range of both sound durations", () => {
        const siren = commandSchema("startSiren", 0x120bfe93).tlv;
        expect(() => siren.encode({ sound: { doorbell: true }, duration: 0xffffffff })).not.to.throw();
        const mute = commandSchema("mute", 0x120bfe93).tlv;
        expect(() => mute.encode({ muted: true, duration: 0xffff })).not.to.throw();
        expect(() => mute.encode({ muted: true, duration: 0x10000 })).to.throw();
    });
});
