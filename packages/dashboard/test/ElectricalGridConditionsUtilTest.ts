/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { electricalGridConditionsInfo, formatCarbonIntensity } from "../src/util/electrical-grid-conditions.js";

const EGC = "1/160";

const ATTRIBUTES = {
    [`${EGC}/65532`]: 0b1,
    [`${EGC}/0`]: true,
    [`${EGC}/1`]: { "0": 1000, "1": 2000, "2": 120, "3": 0, "4": 40, "5": 0 },
    [`${EGC}/2`]: [
        { "0": 2001, "1": 3000, "2": 250, "3": 1, "4": 300, "5": 2 },
        { "0": 3001, "1": null, "2": 400, "3": 2, "4": 0, "5": 0 },
    ],
};

function info(attributes: Record<string, unknown> = ATTRIBUTES) {
    return electricalGridConditionsInfo(attributes, 1);
}

describe("electricalGridConditionsInfo", () => {
    it("decodes local generation, current conditions and forecast", () => {
        expect(info()).to.deep.equal({
            supported: true,
            forecasting: true,
            localGenerationAvailable: true,
            currentConditions: {
                periodStart: 1000,
                periodEnd: 2000,
                gridCarbonIntensity: 120,
                gridCarbonLevel: "low",
                localCarbonIntensity: 40,
                localCarbonLevel: "low",
            },
            forecastConditions: [
                {
                    periodStart: 2001,
                    periodEnd: 3000,
                    gridCarbonIntensity: 250,
                    gridCarbonLevel: "medium",
                    localCarbonIntensity: 300,
                    localCarbonLevel: "high",
                },
                {
                    periodStart: 3001,
                    periodEnd: undefined,
                    gridCarbonIntensity: 400,
                    gridCarbonLevel: "high",
                    localCarbonIntensity: 0,
                    localCarbonLevel: "low",
                },
            ],
        });
    });

    it("reports unsupported when the FeatureMap is absent or null", () => {
        expect(info({}).supported).to.equal(false);
        expect(info({ [`${EGC}/65532`]: null }).supported).to.equal(false);
    });

    it("reports forecasting only when the FORE feature bit is set", () => {
        expect(info({ ...ATTRIBUTES, [`${EGC}/65532`]: 0 }).forecasting).to.equal(false);
    });

    it("leaves null current conditions and local generation undefined", () => {
        const decoded = info({ ...ATTRIBUTES, [`${EGC}/0`]: null, [`${EGC}/1`]: null });
        expect(decoded.localGenerationAvailable).to.equal(undefined);
        expect(decoded.currentConditions).to.equal(undefined);
    });

    it("leaves an unknown level undefined and drops forecast entries without a start", () => {
        const decoded = info({
            ...ATTRIBUTES,
            [`${EGC}/1`]: { "0": 1000, "2": 120, "3": 7 },
            [`${EGC}/2`]: [{ "1": 3000 }, "garbage"],
        });
        expect(decoded.currentConditions?.gridCarbonLevel).to.equal(undefined);
        expect(decoded.forecastConditions).to.deep.equal([]);
    });

    it("formats carbon intensity", () => {
        expect(formatCarbonIntensity(-5)).to.equal("-5 gCO₂e/kWh");
        expect(formatCarbonIntensity(undefined)).to.equal(undefined);
    });
});
