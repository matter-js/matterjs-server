/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    ICD_MULTI_ADMIN_ERROR_CODE,
    isLongIdleTimeCapable,
    isLongIdleTimeDevice,
    ServerCommandError,
} from "@matter-server/ws-client";
import {
    decodeRegisteredClients,
    icdBadge,
    icdInfo,
    isRegisteredByUs,
    multiAdminVendorIds,
    otherFabricClientCount,
    parseIcdFeatures,
    wakeInstruction,
} from "../src/util/icd.js";

// MonitoringRegistrationStruct wire entries are field-tag keyed: "1" CheckInNodeId, "2" MonitoredSubject,
// "4" ClientType, "254" FabricIndex (Matter 1.6 IcdManagement cluster spec).
const LIT_ATTRS: Record<string, unknown> = {
    "0/40/21": 0x01040000, // SpecificationVersion 1.4.0
    "0/70/0": 3600, // IdleModeDuration
    "0/70/3": [{ "1": 1234, "2": 1234, "4": 0, "254": 2 }],
    "0/70/6": 0b1, // UserActiveModeTriggerHint: PowerCycle
    "0/70/7": "Press the button 3 times",
    "0/70/8": 1, // OperatingMode LIT
    "0/70/65532": 0b0111, // CIP | UAT | LITS
};

describe("icd util", () => {
    describe("parseIcdFeatures", () => {
        it("decodes all bits", () => {
            expect(parseIcdFeatures(0b1111)).to.deep.equal({
                checkInProtocolSupport: true,
                userActiveModeTrigger: true,
                longIdleTimeSupport: true,
                dynamicSitLitSupport: true,
            });
        });
        it("decodes SIT-only device", () => {
            expect(parseIcdFeatures(0).longIdleTimeSupport).to.equal(false);
        });
    });

    describe("icdInfo", () => {
        it("reads a LIT device", () => {
            const info = icdInfo(LIT_ATTRS);
            expect(info.supported).to.equal(true);
            expect(info.operatingMode).to.equal("LIT");
            expect(info.idleModeDuration).to.equal(3600);
            expect(info.features.longIdleTimeSupport).to.equal(true);
            expect(info.registeredClients).to.have.lengthOf(1);
        });
        it("reports unsupported when cluster absent", () => {
            const info = icdInfo({ "0/40/5": "label" });
            expect(info.supported).to.equal(false);
            expect(info.operatingMode).to.equal(undefined);
        });
    });

    describe("icdBadge", () => {
        it("offline for an operating-LIT device that is unavailable", () => {
            const badge = icdBadge(LIT_ATTRS, false);
            expect(badge?.state).to.equal("offline");
            expect(badge?.hint).to.contain("Battery Saver device");
            expect(badge?.hint).to.contain("1 h");
        });
        it("lit for an operating-LIT device that is available", () => {
            const badge = icdBadge(LIT_ATTRS, true);
            expect(badge?.state).to.equal("lit");
            expect(badge?.hint).to.contain("Battery Saver Mode active");
            expect(badge?.hint).to.contain("1 h");
        });
        it("lit hint falls back to 'its idle interval' when duration unknown", () => {
            const attrs = { ...LIT_ATTRS };
            delete attrs["0/70/0"];
            const badge = icdBadge(attrs, true);
            expect(badge?.hint).to.contain("its idle interval");
        });
        it("sit for an operating-SIT device, regardless of availability", () => {
            const sitAttrs = { ...LIT_ATTRS, "0/70/8": 0 };
            expect(icdBadge(sitAttrs, true)?.state).to.equal("sit");
            expect(icdBadge(sitAttrs, false)?.state).to.equal("sit");
            expect(icdBadge(sitAttrs, true)?.hint).to.contain("currently in Standard mode");
        });
        it("undefined without ICD cluster", () => {
            expect(icdBadge({}, false)).to.equal(undefined);
            expect(icdBadge(LIT_ATTRS, false, true)).to.equal(undefined);
        });
        it("undefined without LongIdleTimeSupport feature", () => {
            const attrs = { ...LIT_ATTRS, "0/70/65532": 0b0011 }; // CIP | UAT, no LITS
            expect(icdBadge(attrs, false)).to.equal(undefined);
        });
        it("undefined below spec 1.4", () => {
            expect(icdBadge({ ...LIT_ATTRS, "0/40/21": 0x01030000 }, false)).to.equal(undefined);
        });
    });

    describe("decodeRegisteredClients", () => {
        it("decodes field-tag-keyed wire entries", () => {
            const clients = decodeRegisteredClients([{ "1": 1234, "2": 1234, "4": 0, "254": 2 }]);
            expect(clients).to.deep.equal([{ checkInNodeId: 1234, monitoredSubject: 1234, fabricIndex: 2 }]);
        });
        it("decodes an index-keyed object cache value", () => {
            const clients = decodeRegisteredClients({ "0": { "1": 1234, "2": 1234, "254": 2 } });
            expect(clients).to.have.lengthOf(1);
        });
        it("accepts bigint node/subject ids", () => {
            const clients = decodeRegisteredClients([{ "1": BigInt(1234), "2": BigInt(1234), "254": 2 }]);
            expect(clients).to.deep.equal([
                { checkInNodeId: BigInt(1234), monitoredSubject: BigInt(1234), fabricIndex: 2 },
            ]);
        });
        it("skips entries without a usable FabricIndex", () => {
            const clients = decodeRegisteredClients([
                { "1": 1234, "2": 1234, "254": 2 },
                { "1": 1234, "2": 1234, "254": "2" }, // FabricIndex not a number
                "not-an-object",
                null,
            ]);
            expect(clients).to.deep.equal([{ checkInNodeId: 1234, monitoredSubject: 1234, fabricIndex: 2 }]);
        });
        it("keeps a foreign-fabric entry stripped to its FabricIndex", () => {
            // Every other field of MonitoringRegistrationStruct is fabric-sensitive, so this is the
            // wire form of another fabric's registration on an unfiltered read.
            expect(decodeRegisteredClients([{ "254": 2 }])).to.deep.equal([
                { checkInNodeId: undefined, monitoredSubject: undefined, fabricIndex: 2 },
            ]);
        });
        it("returns empty for absent value", () => {
            expect(decodeRegisteredClients(undefined)).to.deep.equal([]);
        });
    });

    describe("isRegisteredByUs", () => {
        const clients = [{ checkInNodeId: 1234, monitoredSubject: 1234, fabricIndex: 2 }];
        it("matches bigint vs number node id via String()", () => {
            expect(isRegisteredByUs(clients, BigInt(1234))).to.equal(true);
        });
        it("false for other node id", () => {
            expect(isRegisteredByUs(clients, 99)).to.equal(false);
        });
        it("false without controller node id", () => {
            expect(isRegisteredByUs(clients, undefined)).to.equal(false);
        });
        // Characterization: a foreign-fabric entry arrives stripped of CheckInNodeID and must never
        // read as ours, whatever the controller id is.
        it("false for a foreign-fabric entry that carries no CheckInNodeID", () => {
            const stub = [{ checkInNodeId: undefined, monitoredSubject: undefined, fabricIndex: 2 }];
            expect(isRegisteredByUs(stub, 1234)).to.equal(false);
        });
    });

    describe("otherFabricClientCount", () => {
        const clients = [
            { checkInNodeId: 1, monitoredSubject: 1, fabricIndex: 1 },
            { checkInNodeId: 2, monitoredSubject: 2, fabricIndex: 2 },
        ];
        it("counts entries from other fabrics", () => {
            expect(otherFabricClientCount(clients, 2)).to.equal(1);
        });
        it("returns full count when our fabric unknown", () => {
            expect(otherFabricClientCount(clients, undefined)).to.equal(2);
        });
        it("counts a foreign registration as the wire delivers it", () => {
            const wire = [{ "1": 1234, "2": 1234, "254": 1 }, { "254": 2 }];
            expect(otherFabricClientCount(decodeRegisteredClients(wire), 1)).to.equal(1);
        });
    });

    describe("wakeInstruction", () => {
        it("uses custom instruction when CustomInstruction bit set", () => {
            expect(wakeInstruction(0b100, "Tap it twice")).to.deep.equal({ kind: "custom", text: "Tap it twice" });
        });
        it("maps power cycle", () => {
            expect(wakeInstruction(0b1, undefined)).to.deep.equal({ kind: "mapped", text: "power-cycle the device" });
        });
        it("falls back to device manual", () => {
            expect(wakeInstruction(undefined, undefined)).to.deep.equal({
                kind: "manual",
                text: "see the device manual",
            });
        });
    });

    describe("isLongIdleTimeCapable", () => {
        it("true at exactly 1.4.0", () => {
            expect(isLongIdleTimeCapable(LIT_ATTRS)).to.equal(true);
        });
        it("true above 1.4.0", () => {
            expect(isLongIdleTimeCapable({ ...LIT_ATTRS, "0/40/21": 0x01040100 })).to.equal(true);
        });
        it("false below 1.4.0", () => {
            expect(isLongIdleTimeCapable({ ...LIT_ATTRS, "0/40/21": 0x01030000 })).to.equal(false);
        });
        it("false when the specification version is missing", () => {
            expect(isLongIdleTimeCapable({ ...LIT_ATTRS, "0/40/21": undefined })).to.equal(false);
        });
        it("false without the LongIdleTimeSupport feature", () => {
            expect(isLongIdleTimeCapable({ ...LIT_ATTRS, "0/70/65532": 0b0011 })).to.equal(false);
        });
        it("false without the IcdManagement cluster", () => {
            expect(isLongIdleTimeCapable({ "0/40/21": 0x01040000 })).to.equal(false);
        });
        it("ignores the operating mode, unlike isLongIdleTimeDevice", () => {
            const sit = { ...LIT_ATTRS, "0/70/8": 0 };
            expect(isLongIdleTimeCapable(sit)).to.equal(true);
            expect(isLongIdleTimeDevice(sit)).to.equal(false);
        });
    });

    describe("multiAdminVendorIds", () => {
        it("extracts vendor ids from the error details", () => {
            const err = new ServerCommandError(
                '{"message":"x","admin_vendor_ids":[4631,4362]}',
                ICD_MULTI_ADMIN_ERROR_CODE,
            );
            expect(multiAdminVendorIds(err)).to.deep.equal([4631, 4362]);
        });
        it("is empty for a multi-admin rejection with unreadable details", () => {
            expect(multiAdminVendorIds(new ServerCommandError("boom", ICD_MULTI_ADMIN_ERROR_CODE))).to.deep.equal([]);
        });
        it("is empty for a multi-admin rejection whose details lack a number list", () => {
            for (const details of [
                '{"message":"x"}',
                '{"message":"x","admin_vendor_ids":null}',
                '{"message":"x","admin_vendor_ids":["1"]}',
            ]) {
                expect(
                    multiAdminVendorIds(new ServerCommandError(details, ICD_MULTI_ADMIN_ERROR_CODE)),
                    details,
                ).to.deep.equal([]);
            }
        });
        it("is undefined for other errors", () => {
            expect(multiAdminVendorIds(new ServerCommandError("{}", 8))).to.equal(undefined);
            expect(multiAdminVendorIds(new Error("boom"))).to.equal(undefined);
        });
    });
});
