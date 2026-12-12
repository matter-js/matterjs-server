/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterClient, MatterNode } from "@matter-server/ws-client";
import { asObject, pickNumber } from "./attribute-shapes.js";
import { formatSetpointInput, parseSetpointInput, writeThermostatAtomicList } from "./thermostat-preset-edit.js";
import {
    ATTR_SCHEDULES,
    DAY_BIT,
    DAY_LABELS,
    decodeSchedules,
    formatMinutes,
    readThermostatAttribute,
    SYSTEM_MODE_LABELS,
    THERMOSTAT_CLUSTER_ID,
    type ThermostatPreset,
    type ThermostatSchedule,
    type ThermostatScheduleTransition,
} from "./thermostat-schedule.js";

const ATTR_SCHEDULE_TYPES = 0x49;
const ATTR_NUMBER_OF_SCHEDULES = 0x4b;
const ATTR_NUMBER_OF_SCHEDULE_TRANSITIONS = 0x4c;
const ATTR_NUMBER_OF_SCHEDULE_TRANSITION_PER_DAY = 0x4d;

/** ScheduleTypeFeaturesBitmap (§4.3.10.4). */
const SUPPORTS_PRESETS = 0x1;
const SUPPORTS_SETPOINTS = 0x2;
const SUPPORTS_NAMES = 0x4;
const SUPPORTS_OFF = 0x8;

/** SystemModeEnum values a schedule or a transition may use (§4.3.10.26.4). */
export const SYSTEM_MODE_OFF = 0;
const SYSTEM_MODE_AUTO = 1;
const SYSTEM_MODE_COOL = 3;
const SYSTEM_MODE_HEAT = 4;

const SCHEDULE_NAME_MAX_BYTES = 64;

/** ScheduleDayOfWeekBitmap with Sunday..Saturday set; bit 7 (Away) is never valid on a transition. */
export const ALL_DAYS = 0x7f;

const DEFAULT_TRANSITION_HEATING = 2000;
const DEFAULT_TRANSITION_COOLING = 2600;

export interface ThermostatScheduleType {
    systemMode: number;
    numberOfSchedules: number;
    supportsPresets: boolean;
    supportsSetpoints: boolean;
    supportsNames: boolean;
    supportsOff: boolean;
}

export interface ScheduleLimits {
    numberOfSchedules: number | null;
    numberOfScheduleTransitions: number | null;
    /** Null when the device sets no per-day limit. */
    numberOfScheduleTransitionPerDay: number | null;
}

function decodeScheduleType(raw: unknown): ThermostatScheduleType | null {
    const obj = asObject(raw);
    if (!obj) return null;
    const systemMode = pickNumber(obj, "0");
    if (systemMode === null) return null;
    const features = pickNumber(obj, "2") ?? 0;
    return {
        systemMode,
        numberOfSchedules: pickNumber(obj, "1") ?? 0,
        supportsPresets: (features & SUPPORTS_PRESETS) !== 0,
        supportsSetpoints: (features & SUPPORTS_SETPOINTS) !== 0,
        supportsNames: (features & SUPPORTS_NAMES) !== 0,
        supportsOff: (features & SUPPORTS_OFF) !== 0,
    };
}

/** Decoded ScheduleTypes, or undefined when the attribute is not cached. */
export function readScheduleTypes(node: MatterNode, endpoint: number): ThermostatScheduleType[] | undefined {
    const raw = readThermostatAttribute(node, endpoint, ATTR_SCHEDULE_TYPES);
    if (!Array.isArray(raw)) return undefined;
    return raw.map(decodeScheduleType).filter((t): t is ThermostatScheduleType => t !== null);
}

export function readScheduleLimits(node: MatterNode, endpoint: number): ScheduleLimits {
    const read = (attr: number) => {
        const v = readThermostatAttribute(node, endpoint, attr);
        return typeof v === "number" ? v : null;
    };
    return {
        numberOfSchedules: read(ATTR_NUMBER_OF_SCHEDULES),
        numberOfScheduleTransitions: read(ATTR_NUMBER_OF_SCHEDULE_TRANSITIONS),
        numberOfScheduleTransitionPerDay: read(ATTR_NUMBER_OF_SCHEDULE_TRANSITION_PER_DAY),
    };
}

export function formatSystemMode(mode: number): string {
    return SYSTEM_MODE_LABELS[mode] ?? `Mode ${mode}`;
}

function modeHeats(mode: number): boolean {
    return mode === SYSTEM_MODE_HEAT || mode === SYSTEM_MODE_AUTO;
}

function modeCools(mode: number): boolean {
    return mode === SYSTEM_MODE_COOL || mode === SYSTEM_MODE_AUTO;
}

/**
 * Where a transition takes its setpoints from: the schedule's default preset (nothing set on the transition), a preset
 * of its own, or setpoints of its own. A transition with a preset carries nothing else (§4.3.10.27).
 */
export type TransitionSource = "default" | "preset" | "setpoint";

/** A transition as the edit form holds it: time and setpoints stay input text until the schedule is written. */
export interface TransitionDraft {
    dayOfWeek: number;
    time: string;
    source: TransitionSource;
    presetHandle: string | null;
    /** A SystemMode other than the schedule's; null follows the schedule. */
    systemMode: number | null;
    heating: string;
    cooling: string;
}

export interface ScheduleDraft {
    /** Null for a schedule the device has not created yet. */
    handle: string | null;
    systemMode: number;
    name: string;
    presetHandle: string | null;
    builtIn: boolean | null;
    transitions: TransitionDraft[];
    /** The schedule as it was when editing started; null for a new schedule. */
    original: ThermostatSchedule | null;
}

/** A schedule as it is written: a new one has no handle yet. */
export type ScheduleWrite = Omit<ThermostatSchedule, "handle"> & { handle: string | null };

function toTransitionDraft(t: ThermostatScheduleTransition): TransitionDraft {
    const ownsSetpoints = t.systemMode !== null || t.heatingSetpoint !== null || t.coolingSetpoint !== null;
    return {
        dayOfWeek: t.dayOfWeek,
        time: formatMinutes(t.transitionTimeMin),
        source: t.presetHandle !== null ? "preset" : ownsSetpoints ? "setpoint" : "default",
        presetHandle: t.presetHandle,
        systemMode: t.systemMode,
        heating: formatSetpointInput(t.heatingSetpoint),
        cooling: formatSetpointInput(t.coolingSetpoint),
    };
}

export function toScheduleDraft(schedule: ThermostatSchedule): ScheduleDraft {
    return {
        handle: schedule.handle,
        systemMode: schedule.systemMode,
        name: schedule.name ?? "",
        presetHandle: schedule.presetHandle,
        builtIn: schedule.builtIn,
        transitions: schedule.transitions.map(toTransitionDraft),
        original: schedule,
    };
}

/** A draft for a new schedule of `type`: one transition covering the whole week. */
export function newScheduleDraft(type: ThermostatScheduleType, presets: ThermostatPreset[]): ScheduleDraft {
    const draft: ScheduleDraft = {
        handle: null,
        systemMode: type.systemMode,
        name: "",
        presetHandle: null,
        builtIn: false,
        transitions: [],
        original: null,
    };
    draft.transitions.push(newTransitionDraft(draft, type, presets));
    return draft;
}

/** A transition to append: like the last one, an hour later, or a whole-week transition at midnight. */
export function newTransitionDraft(
    draft: ScheduleDraft,
    type: ThermostatScheduleType | undefined,
    presets: ThermostatPreset[],
): TransitionDraft {
    const last = draft.transitions[draft.transitions.length - 1];
    if (last !== undefined) {
        const lastMin = parseTimeInput(last.time);
        return { ...last, time: formatMinutes(lastMin === null ? 0 : Math.min(lastMin + 60, 1439)) };
    }
    const usePreset = type?.supportsSetpoints !== true && type?.supportsPresets === true && presets.length > 0;
    return {
        dayOfWeek: ALL_DAYS,
        time: "00:00",
        source: usePreset ? "preset" : draft.presetHandle !== null && !type?.supportsSetpoints ? "default" : "setpoint",
        presetHandle: usePreset ? presets[0].handle : null,
        systemMode: null,
        heating: formatSetpointInput(DEFAULT_TRANSITION_HEATING),
        cooling: formatSetpointInput(DEFAULT_TRANSITION_COOLING),
    };
}

/** `HH:MM` to minutes since midnight; null when it is not a time of day. */
export function parseTimeInput(text: string): number | null {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
}

/** Toggles one Mon..Sun display-order day in a ScheduleDayOfWeekBitmap. */
export function toggleDay(dayOfWeek: number, day: number): number {
    return dayOfWeek ^ (1 << DAY_BIT[day]);
}

export function hasDay(dayOfWeek: number, day: number): boolean {
    return (dayOfWeek & (1 << DAY_BIT[day])) !== 0;
}

/** The Thermostat HEAT, COOL and AUTO features; SystemMode Auto needs AUTO, not just HEAT and COOL. */
export interface ThermostatModeFeatures {
    heat: boolean;
    cool: boolean;
    auto: boolean;
}

/** SystemModes a transition may switch to instead of its schedule's (§4.3.10.26.4). */
export function transitionModeOptions(
    type: ThermostatScheduleType | undefined,
    scheduleMode: number,
    features: ThermostatModeFeatures,
): number[] {
    const modes = new Array<number>();
    if (type?.supportsOff) modes.push(SYSTEM_MODE_OFF);
    if (features.auto) modes.push(SYSTEM_MODE_AUTO);
    if (features.cool) modes.push(SYSTEM_MODE_COOL);
    if (features.heat) modes.push(SYSTEM_MODE_HEAT);
    return modes.filter(mode => mode !== scheduleMode);
}

/** The SystemMode a setpoint transition runs in. */
export function effectiveTransitionMode(draft: ScheduleDraft, t: TransitionDraft): number {
    return t.systemMode ?? draft.systemMode;
}

/** Which setpoint inputs a setpoint transition shows. */
export function transitionSetpointFields(draft: ScheduleDraft, t: TransitionDraft): { heat: boolean; cool: boolean } {
    const mode = effectiveTransitionMode(draft, t);
    return { heat: modeHeats(mode), cool: modeCools(mode) };
}

function toTransition(draft: ScheduleDraft, t: TransitionDraft): ThermostatScheduleTransition | null {
    const transitionTimeMin = parseTimeInput(t.time);
    if (transitionTimeMin === null) return null;
    const base = { dayOfWeek: t.dayOfWeek, transitionTimeMin };
    if (t.source === "preset") {
        return {
            ...base,
            presetHandle: t.presetHandle,
            systemMode: null,
            coolingSetpoint: null,
            heatingSetpoint: null,
        };
    }
    if (t.source === "default") {
        return { ...base, presetHandle: null, systemMode: null, coolingSetpoint: null, heatingSetpoint: null };
    }
    const fields = transitionSetpointFields(draft, t);
    return {
        ...base,
        presetHandle: null,
        systemMode: t.systemMode === draft.systemMode ? null : t.systemMode,
        heatingSetpoint: fields.heat ? parseSetpointInput(t.heating, null) : null,
        coolingSetpoint: fields.cool ? parseSetpointInput(t.cooling, null) : null,
    };
}

/**
 * The schedule a draft describes, as it would be written. A transition whose time does not parse is left out:
 * {@link validateScheduleDraft} refuses the draft before it is written, so this only affects the preview.
 */
export function draftToSchedule(draft: ScheduleDraft): ScheduleWrite {
    const name = draft.name.trim();
    return {
        handle: draft.handle,
        systemMode: draft.systemMode,
        name: name.length > 0 ? name : null,
        presetHandle: draft.presetHandle,
        builtIn: draft.builtIn,
        transitions: draft.transitions
            .map(t => toTransition(draft, t))
            .filter((t): t is ThermostatScheduleTransition => t !== null),
    };
}

export interface ScheduleValidationContext {
    types: ThermostatScheduleType[];
    limits: ScheduleLimits;
    presets: ThermostatPreset[];
    /** The device's schedules other than the one edited, for the per-mode and total schedule limits. */
    otherSchedules: ThermostatSchedule[];
    features: ThermostatModeFeatures;
}

/**
 * Why the device would refuse the draft, one message per problem; empty when it can be written. Follows the checks
 * of §4.3.10.26.5, §4.3.10.27 and §4.3.11.51, except setpoint limits and the deadband, which only the device knows.
 */
export function validateScheduleDraft(draft: ScheduleDraft, ctx: ScheduleValidationContext): string[] {
    const errors = new Array<string>();
    const type = ctx.types.find(t => t.systemMode === draft.systemMode);
    if (type === undefined) {
        errors.push(`The thermostat has no schedule type for ${formatSystemMode(draft.systemMode)}`);
        return errors;
    }
    const presetExists = (handle: string | null) => handle !== null && ctx.presets.some(p => p.handle === handle);

    const name = draft.name.trim();
    if (name.length > 0 && !type.supportsNames) {
        errors.push(`${formatSystemMode(draft.systemMode)} schedules cannot have a name`);
    }
    if (new TextEncoder().encode(name).length > SCHEDULE_NAME_MAX_BYTES) {
        errors.push(`The name is longer than ${SCHEDULE_NAME_MAX_BYTES} bytes`);
    }
    if (draft.presetHandle !== null) {
        if (!type.supportsPresets) {
            errors.push(`${formatSystemMode(draft.systemMode)} schedules cannot use presets`);
        } else if (!presetExists(draft.presetHandle)) {
            errors.push("The default preset no longer exists");
        }
    }

    const sameMode = ctx.otherSchedules.filter(s => s.systemMode === draft.systemMode).length;
    if (sameMode + 1 > type.numberOfSchedules) {
        errors.push(
            `The thermostat holds at most ${type.numberOfSchedules} ${formatSystemMode(draft.systemMode)} schedules`,
        );
    }
    const { numberOfSchedules, numberOfScheduleTransitions, numberOfScheduleTransitionPerDay } = ctx.limits;
    if (numberOfSchedules !== null && ctx.otherSchedules.length + 1 > numberOfSchedules) {
        errors.push(`The thermostat holds at most ${numberOfSchedules} schedules`);
    }

    if (draft.transitions.length === 0) {
        errors.push("A schedule needs at least one transition");
    }
    if (numberOfScheduleTransitions !== null && draft.transitions.length > numberOfScheduleTransitions) {
        errors.push(`A schedule holds at most ${numberOfScheduleTransitions} transitions`);
    }

    draft.transitions.forEach((t, index) => {
        const row = `Transition ${index + 1}`;
        const time = parseTimeInput(t.time);
        if ((t.dayOfWeek & ALL_DAYS) === 0) errors.push(`${row}: pick at least one day`);
        if (time === null) errors.push(`${row}: enter a time`);
        const clash = draft.transitions
            .slice(0, index)
            .findIndex(o => parseTimeInput(o.time) === time && (o.dayOfWeek & t.dayOfWeek & ALL_DAYS) !== 0);
        if (time !== null && clash >= 0) {
            errors.push(`${row}: same time and day as transition ${clash + 1}`);
        }

        switch (t.source) {
            case "default":
                if (draft.presetHandle === null) errors.push(`${row}: the schedule has no default preset`);
                break;
            case "preset":
                if (!type.supportsPresets) errors.push(`${row}: this schedule type cannot use presets`);
                else if (!presetExists(t.presetHandle)) errors.push(`${row}: pick a preset`);
                break;
            case "setpoint": {
                if (!type.supportsSetpoints) {
                    errors.push(`${row}: this schedule type cannot use setpoints`);
                    break;
                }
                if (t.systemMode === SYSTEM_MODE_OFF && !type.supportsOff) {
                    errors.push(`${row}: this schedule type cannot turn the thermostat off`);
                }
                if (t.systemMode === SYSTEM_MODE_AUTO && !ctx.features.auto) {
                    errors.push(`${row}: the thermostat has no Auto mode`);
                }
                const fields = transitionSetpointFields(draft, t);
                const hasDefault = draft.presetHandle !== null;
                if (fields.heat && parseSetpointInput(t.heating, null) === null && !hasDefault) {
                    errors.push(`${row}: enter a heating setpoint`);
                }
                if (fields.cool && parseSetpointInput(t.cooling, null) === null && !hasDefault) {
                    errors.push(`${row}: enter a cooling setpoint`);
                }
                break;
            }
        }
    });

    if (numberOfScheduleTransitionPerDay !== null) {
        DAY_LABELS.forEach((label, day) => {
            const count = draft.transitions.filter(t => hasDay(t.dayOfWeek, day)).length;
            if (count > numberOfScheduleTransitionPerDay) {
                errors.push(`${label}: at most ${numberOfScheduleTransitionPerDay} transitions per day`);
            }
        });
    }
    return errors;
}

/** Why a schedule cannot be removed (§4.3.11.51), or null if it can. */
export function scheduleRemoveBlockedReason(schedule: ThermostatSchedule, activeHandle: string | null): string | null {
    if (schedule.builtIn) return "Built-in schedules cannot be removed";
    if (schedule.handle === activeHandle) return "The active schedule cannot be removed";
    return null;
}

/** Schedule types with room for one more schedule, given the device's current schedules. */
export function availableScheduleTypes(
    types: ThermostatScheduleType[],
    schedules: ThermostatSchedule[],
    limits: ScheduleLimits,
): ThermostatScheduleType[] {
    if (limits.numberOfSchedules !== null && schedules.length >= limits.numberOfSchedules) return [];
    return types.filter(t => schedules.filter(s => s.systemMode === t.systemMode).length < t.numberOfSchedules);
}

/** Tag-keyed ScheduleTransitionStruct: an absent optional field is omitted, none of them is nullable. */
function toTransitionStruct(t: ThermostatScheduleTransition): Record<string, unknown> {
    const struct: Record<string, unknown> = { "0": t.dayOfWeek, "1": t.transitionTimeMin };
    if (t.presetHandle !== null) struct["2"] = t.presetHandle;
    if (t.systemMode !== null) struct["3"] = t.systemMode;
    if (t.coolingSetpoint !== null) struct["4"] = t.coolingSetpoint;
    if (t.heatingSetpoint !== null) struct["5"] = t.heatingSetpoint;
    return struct;
}

/** Tag-keyed ScheduleStruct as `write_atomic_attribute` expects it; a null handle asks the device to create one. */
export function toScheduleStruct(schedule: ScheduleWrite): Record<string, unknown> {
    const struct: Record<string, unknown> = {
        "0": schedule.handle,
        "1": schedule.systemMode,
        "4": schedule.transitions.map(toTransitionStruct),
        "5": schedule.builtIn,
    };
    if (schedule.name !== null) struct["2"] = schedule.name;
    if (schedule.presetHandle !== null) struct["3"] = schedule.presetHandle;
    return struct;
}

/**
 * Replaces the device's Schedules list with the list `buildNext` derives from the device's current one. As for
 * presets, the result is the full intended list: a handle missing from it is a removal (rejected for a built-in or the
 * active schedule) and `handle: null` is an addition (§4.3.11.51).
 */
export async function writeThermostatSchedules(
    client: MatterClient,
    nodeId: number | bigint,
    endpoint: number,
    buildNext: (current: ThermostatSchedule[]) => ScheduleWrite[],
): Promise<void> {
    await writeThermostatAtomicList(client, nodeId, endpoint, ATTR_SCHEDULES, "schedules", decodeSchedules, current =>
        buildNext(current).map(toScheduleStruct),
    );
}

function sameTransition(a: ThermostatScheduleTransition, b: ThermostatScheduleTransition): boolean {
    return (
        a.dayOfWeek === b.dayOfWeek &&
        a.transitionTimeMin === b.transitionTimeMin &&
        a.presetHandle === b.presetHandle &&
        a.systemMode === b.systemMode &&
        a.coolingSetpoint === b.coolingSetpoint &&
        a.heatingSetpoint === b.heatingSetpoint
    );
}

function sameSchedule(a: ThermostatSchedule, b: ThermostatSchedule): boolean {
    return (
        a.handle === b.handle &&
        a.systemMode === b.systemMode &&
        a.name === b.name &&
        a.presetHandle === b.presetHandle &&
        a.builtIn === b.builtIn &&
        a.transitions.length === b.transitions.length &&
        a.transitions.every((t, i) => sameTransition(t, b.transitions[i]))
    );
}

/**
 * The Schedules list to write for a saved draft: `current` with the edited schedule replaced, or the new one appended.
 * Throws when the device's schedule is gone or differs from the one the edit started from, so another client's change
 * made while editing is not overwritten.
 */
export function applyScheduleDraft(current: ThermostatSchedule[], draft: ScheduleDraft): ScheduleWrite[] {
    const written = draftToSchedule(draft);
    if (draft.original === null) return [...current, written];
    const fresh = current.find(s => s.handle === draft.original?.handle);
    if (fresh === undefined) throw new Error("The schedule no longer exists on the device");
    if (!sameSchedule(fresh, draft.original)) {
        throw new Error("The schedule changed on the device while you edited it; cancel and edit it again");
    }
    return current.map(s => (s === fresh ? written : s));
}

/** Sets the thermostat's active schedule (SetActiveScheduleRequest, §4.3.12.2). */
export async function setActiveSchedule(
    client: MatterClient,
    nodeId: number | bigint,
    endpoint: number,
    scheduleHandle: string,
): Promise<void> {
    await client.deviceCommand(nodeId, endpoint, THERMOSTAT_CLUSTER_ID, "SetActiveScheduleRequest", { scheduleHandle });
}
