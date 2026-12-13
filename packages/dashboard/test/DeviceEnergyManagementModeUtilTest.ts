/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { deviceEnergyManagementModeInfo } from "../src/util/device-energy-management-mode.js";
import { decodeChangeToModeResult } from "../src/util/mode-base.js";

/** ModeOptionStruct/ModeTagStruct entries are field-tag keyed: "0" Label/MfgCode, "1" Mode/Value, "2" ModeTags. */
const DEM_MODE_ATTRS: Record<string, unknown> = {
    "1/159/0": [
        { "0": "No Optimization", "1": 0, "2": [{ "1": 0x4000 }] },
        { "0": "Device Optimization", "1": 1, "2": [{ "1": 0x4001 }] },
        { "0": "Local Optimization", "1": 2, "2": [{ "1": 0x4002 }, { "1": 0x0000 }] },
    ],
    "1/159/1": 1,
};

describe("device energy management mode util", () => {
    it("reports no supported modes when the attribute is absent", () => {
        const info = deviceEnergyManagementModeInfo({}, 1);
        expect(info.supportedModes).to.deep.equal([]);
        expect(info.currentMode).to.equal(undefined);
    });

    it("decodes the supported modes list with their tags", () => {
        const info = deviceEnergyManagementModeInfo(DEM_MODE_ATTRS, 1);
        expect(info.supportedModes).to.have.length(3);
        expect(info.supportedModes[0]).to.deep.equal({
            label: "No Optimization",
            mode: 0,
            tags: [{ mfgCode: undefined, value: 0x4000, label: "NoOptimization" }],
        });
        expect(info.supportedModes[2].tags.map(t => t.label)).to.deep.equal(["LocalOptimization", "Auto"]);
    });

    it("resolves the current mode label from the supported modes list", () => {
        const info = deviceEnergyManagementModeInfo(DEM_MODE_ATTRS, 1);
        expect(info.currentMode).to.equal(1);
        expect(info.currentModeLabel).to.equal("Device Optimization");
    });

    it("falls back to a generated label for a supported mode without one", () => {
        const info = deviceEnergyManagementModeInfo({ "1/159/0": [{ "1": 5 }] }, 1);
        expect(info.supportedModes[0].label).to.equal("Mode 5");
    });

    it("names an unrecognized mode tag by its numeric value", () => {
        const info = deviceEnergyManagementModeInfo(
            { "1/159/0": [{ "0": "Custom", "1": 0, "2": [{ "1": 0x1234 }] }] },
            1,
        );
        expect(info.supportedModes[0].tags[0].label).to.equal("Tag 0x1234");
    });

    it("labels a standard-range manufacturer mode tag without a MfgCode", () => {
        const info = deviceEnergyManagementModeInfo(
            {
                "1/159/0": [
                    {
                        "0": "Custom",
                        "1": 0,
                        "2": [{ "1": 0x8000 }, { "1": 0xbfff }, { "1": 0x4000 }, { "1": 0x7fff }, { "1": 0xc000 }],
                    },
                ],
            },
            1,
        );
        expect(info.supportedModes[0].tags.map(tag => tag.label)).to.deep.equal([
            "Manufacturer 0x8000",
            "Manufacturer 0xBFFF",
            "NoOptimization",
            "Tag 0x7FFF",
            "Tag 0xC000",
        ]);
    });

    it("labels a manufacturer ModeChangeStatus code", () => {
        expect(decodeChangeToModeResult({ status: 0x80 }).statusName).to.equal("Manufacturer 0x80");
        expect(decodeChangeToModeResult({ status: 0xbf }).statusName).to.equal("Manufacturer 0xBF");
        expect(decodeChangeToModeResult({ status: 0x7f }).statusName).to.not.match(/^Manufacturer/);
        expect(decodeChangeToModeResult({ status: 0xc0 }).statusName).to.not.match(/^Manufacturer/);
    });

    it("keeps a manufacturer tag in its vendor namespace instead of the standard table", () => {
        const info = deviceEnergyManagementModeInfo(
            // MfgCode present, and a Value that collides with the standard "Auto" tag.
            { "1/159/0": [{ "0": "Vendor", "1": 0, "2": [{ "0": 0x1234, "1": 0x0000 }] }] },
            1,
        );
        expect(info.supportedModes[0].tags[0]).to.deep.equal({
            mfgCode: 0x1234,
            value: 0,
            label: "Mfg 0x1234 tag 0x0000",
        });
    });

    it("omits a mode tag entry that carries no value", () => {
        const info = deviceEnergyManagementModeInfo(
            { "1/159/0": [{ "0": "No Value", "1": 0, "2": [{ "0": 0xfff1 }] }] },
            1,
        );
        expect(info.supportedModes[0].tags).to.deep.equal([]);
    });
});

describe("decodeChangeToModeResult", () => {
    it("decodes a successful name-keyed response without a status text", () => {
        const result = decodeChangeToModeResult({ status: 0 });
        expect(result).to.deep.equal({ success: true, status: 0, statusName: "Success", statusText: undefined });
    });

    it("decodes a rejected response with its status text", () => {
        const result = decodeChangeToModeResult({ status: 1, statusText: "Mode is not currently available" });
        expect(result.success).to.equal(false);
        expect(result.statusName).to.equal("UnsupportedMode");
        expect(result.statusText).to.equal("Mode is not currently available");
    });

    it("names an unrecognized status code", () => {
        const result = decodeChangeToModeResult({ status: 9 });
        expect(result.statusName).to.equal("Unknown (9)");
    });

    it("rejects a response carrying no status instead of reporting Success", () => {
        expect(() => decodeChangeToModeResult({})).to.throw("without a status");
        expect(() => decodeChangeToModeResult(null)).to.throw("without a status");
    });

    it("does not read the tag-keyed attribute encoding", () => {
        expect(() => decodeChangeToModeResult({ "0": 1, "1": "rejected" })).to.throw("without a status");
    });
});
