/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { waterHeaterModeInfo } from "../src/util/water-heater-mode.js";

const WATER_HEATER_MODE_ATTRS: Record<string, unknown> = {
    "1/158/0": [
        { "0": "Off", "1": 0, "2": [{ "1": 0x4000 }] },
        { "0": "Manual", "1": 1, "2": [{ "1": 0x4001 }] },
        { "0": "Timed eco", "1": 2, "2": [{ "1": 0x4002 }, { "1": 0x0004 }] },
    ],
    "1/158/1": 2,
};

describe("water heater mode util", () => {
    it("reports no supported modes when the attribute is absent", () => {
        const info = waterHeaterModeInfo({}, 1);
        expect(info.supportedModes).to.deep.equal([]);
        expect(info.currentMode).to.equal(undefined);
    });

    it("names the WaterHeaterMode-specific tags alongside the common ones", () => {
        const info = waterHeaterModeInfo(WATER_HEATER_MODE_ATTRS, 1);
        expect(info.supportedModes.map(m => m.tags.map(t => t.label))).to.deep.equal([
            ["Off"],
            ["Manual"],
            ["Timed", "LowEnergy"],
        ]);
    });

    it("resolves the current mode label from the supported modes list", () => {
        const info = waterHeaterModeInfo(WATER_HEATER_MODE_ATTRS, 1);
        expect(info.currentMode).to.equal(2);
        expect(info.currentModeLabel).to.equal("Timed eco");
    });

    it("reads only its own cluster's attributes", () => {
        const info = waterHeaterModeInfo({ "1/159/0": [{ "0": "DEM", "1": 0 }], "1/159/1": 0 }, 1);
        expect(info.supportedModes).to.deep.equal([]);
        expect(info.currentMode).to.equal(undefined);
    });
});
