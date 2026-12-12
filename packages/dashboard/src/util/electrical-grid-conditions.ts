/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { tagField as field, toNumber } from "./attribute-shapes.js";

export const ELECTRICAL_GRID_CONDITIONS_CLUSTER_ID = 0xa0;

const ATTR_LOCAL_GENERATION_AVAILABLE = 0;
const ATTR_CURRENT_CONDITIONS = 1;
const ATTR_FORECAST_CONDITIONS = 2;
const ATTR_FEATURE_MAP = 0xfffc;

const FEATURE_FORECASTING = 0b1;

export type ThreeLevel = "low" | "medium" | "high";

const THREE_LEVELS: Record<number, ThreeLevel> = { 0: "low", 1: "medium", 2: "high" };

/** One ElectricalGridConditionsStruct. Intensities are in gCO2/kWh. */
export interface GridConditionsEntryInfo {
    periodStart: number;
    /** Undefined when the period has no definite end. */
    periodEnd?: number;
    gridCarbonIntensity?: number;
    gridCarbonLevel?: ThreeLevel;
    localCarbonIntensity?: number;
    localCarbonLevel?: ThreeLevel;
}

/**
 * Decoded ElectricalGridConditions attributes. `currentConditions` is undefined when it is null or not decodable;
 * `localGenerationAvailable` is undefined when null (unknown).
 */
export interface ElectricalGridConditionsInfo {
    supported: boolean;
    forecasting: boolean;
    localGenerationAvailable?: boolean;
    currentConditions?: GridConditionsEntryInfo;
    forecastConditions: GridConditionsEntryInfo[];
}

function attr(attributes: Record<string, unknown>, endpoint: number, attributeId: number): unknown {
    return attributes[`${endpoint}/${ELECTRICAL_GRID_CONDITIONS_CLUSTER_ID}/${attributeId}`];
}

function threeLevel(value: unknown): ThreeLevel | undefined {
    const level = toNumber(value);
    return level === undefined ? undefined : THREE_LEVELS[level];
}

function decodeEntry(value: unknown): GridConditionsEntryInfo | undefined {
    const periodStart = toNumber(field(value, 0));
    if (periodStart === undefined) return undefined;
    return {
        periodStart,
        periodEnd: toNumber(field(value, 1)),
        gridCarbonIntensity: toNumber(field(value, 2)),
        gridCarbonLevel: threeLevel(field(value, 3)),
        localCarbonIntensity: toNumber(field(value, 4)),
        localCarbonLevel: threeLevel(field(value, 5)),
    };
}

export function electricalGridConditionsInfo(
    attributes: Record<string, unknown>,
    endpoint: number,
): ElectricalGridConditionsInfo {
    const featureMap = toNumber(attr(attributes, endpoint, ATTR_FEATURE_MAP));
    const localGeneration = attr(attributes, endpoint, ATTR_LOCAL_GENERATION_AVAILABLE);
    const forecast = attr(attributes, endpoint, ATTR_FORECAST_CONDITIONS);

    return {
        supported: featureMap !== undefined,
        forecasting: featureMap !== undefined && (featureMap & FEATURE_FORECASTING) !== 0,
        localGenerationAvailable: typeof localGeneration === "boolean" ? localGeneration : undefined,
        currentConditions: decodeEntry(attr(attributes, endpoint, ATTR_CURRENT_CONDITIONS)),
        forecastConditions: Array.isArray(forecast)
            ? forecast.map(decodeEntry).filter((entry): entry is GridConditionsEntryInfo => entry !== undefined)
            : [],
    };
}

/** "120 gCO2/kWh": the intensity, or undefined when the device did not report it. */
export function formatCarbonIntensity(intensity: number | undefined): string | undefined {
    return intensity === undefined ? undefined : `${intensity} gCO₂/kWh`;
}
