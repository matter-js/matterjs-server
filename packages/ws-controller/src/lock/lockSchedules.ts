/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    type APICommands,
    LOCK_OPERATING_MODES,
    LOCK_WEEKDAYS,
    type LockHolidaySchedule,
    type LockOperatingMode,
    type LockScheduleCapabilities,
    type LockScheduleType,
    type LockWeekday,
    type LockWeekDaySchedule,
    type LockYearDaySchedule,
    type ResponseOf,
} from "@matter-server/ws-client";
import { type EndpointNumber, type NodeId, UINT32_MAX } from "@matter/main";
import { DoorLock } from "@matter/main/clusters/door-lock";
import { MATTER_EPOCH_OFFSET_S, Status } from "@matter/main/types";
import { parseTargetIds, requireArgumentObject } from "../camera/cameraCommands.js";
import { rejectUnknownKeys } from "../camera/wireArgumentChecks.js";
import { ServerError } from "../types/WebSocketMessageTypes.js";

/** Index value the Clear commands take as "every entry" (§ 5.2.10). */
const CLEAR_ALL_INDEX = 0xfe;
const MAX_USER_INDEX = 0xfffe;
const MAX_SCHEDULE_INDEX = 0xfd;

export const LOCK_SCHEDULE_COMMANDS = [
    "lock_get_schedule_capabilities",
    "lock_set_week_day_schedule",
    "lock_get_week_day_schedule",
    "lock_clear_week_day_schedule",
    "lock_set_year_day_schedule",
    "lock_get_year_day_schedule",
    "lock_clear_year_day_schedule",
    "lock_set_holiday_schedule",
    "lock_get_holiday_schedule",
    "lock_clear_holiday_schedule",
] as const satisfies readonly (keyof APICommands)[];

export type LockScheduleCommandName = (typeof LOCK_SCHEDULE_COMMANDS)[number];

export type DoorLockScheduleCommand =
    | "setWeekDaySchedule"
    | "getWeekDaySchedule"
    | "clearWeekDaySchedule"
    | "setYearDaySchedule"
    | "getYearDaySchedule"
    | "clearYearDaySchedule"
    | "setHolidaySchedule"
    | "getHolidaySchedule"
    | "clearHolidaySchedule";

/** A count is undefined when the lock does not report it. */
export interface LockState {
    features: { weekDayAccessSchedules: boolean; yearDayAccessSchedules: boolean; holidaySchedules: boolean };
    numberOfTotalUsersSupported?: number;
    numberOfWeekDaySchedulesSupportedPerUser?: number;
    numberOfYearDaySchedulesSupportedPerUser?: number;
    numberOfHolidaySchedulesSupported?: number;
}

export interface LockDeviceIo {
    /** Undefined when the endpoint has no Door Lock cluster. @throws ServerError when the node is unknown */
    readLockState(nodeId: NodeId, endpointId: EndpointNumber): LockState | undefined;
    invoke(
        nodeId: NodeId,
        endpointId: EndpointNumber,
        command: DoorLockScheduleCommand,
        fields: Record<string, unknown>,
    ): Promise<unknown>;
}

const TARGET_KEYS = ["node_id", "endpoint_id"];
const ARG_KEYS: Record<LockScheduleCommandName, readonly string[]> = {
    lock_get_schedule_capabilities: TARGET_KEYS,
    lock_set_week_day_schedule: [...TARGET_KEYS, "user_index", "week_day_index", "days", "start", "end"],
    lock_get_week_day_schedule: [...TARGET_KEYS, "user_index", "week_day_index"],
    lock_clear_week_day_schedule: [...TARGET_KEYS, "user_index", "week_day_index"],
    lock_set_year_day_schedule: [...TARGET_KEYS, "user_index", "year_day_index", "start", "end"],
    lock_get_year_day_schedule: [...TARGET_KEYS, "user_index", "year_day_index"],
    lock_clear_year_day_schedule: [...TARGET_KEYS, "user_index", "year_day_index"],
    lock_set_holiday_schedule: [...TARGET_KEYS, "holiday_index", "start", "end", "operating_mode"],
    lock_get_holiday_schedule: [...TARGET_KEYS, "holiday_index"],
    lock_clear_holiday_schedule: [...TARGET_KEYS, "holiday_index"],
};

const FEATURE_OF: Record<LockScheduleType, keyof LockState["features"]> = {
    week_day: "weekDayAccessSchedules",
    year_day: "yearDayAccessSchedules",
    holiday: "holidaySchedules",
};

const FEATURE_NAME_OF = {
    week_day: "WeekDayAccessSchedules",
    year_day: "YearDayAccessSchedules",
    holiday: "HolidaySchedules",
} as const;

const OPERATING_MODE_VALUES: Record<LockOperatingMode, DoorLock.OperatingMode> = {
    normal: DoorLock.OperatingMode.Normal,
    vacation: DoorLock.OperatingMode.Vacation,
    privacy: DoorLock.OperatingMode.Privacy,
    no_remote_lock_unlock: DoorLock.OperatingMode.NoRemoteLockUnlock,
    passage: DoorLock.OperatingMode.Passage,
};

type DaysMask = Partial<Record<LockWeekday, boolean>>;

function toIndex(value: unknown, field: string, max: number | undefined, fallbackMax: number): number {
    const limit = max === undefined ? fallbackMax : Math.min(max, fallbackMax);
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > limit) {
        throw ServerError.invalidArguments(
            limit < 1
                ? `${field}: the lock supports no entries`
                : `${field} must be an integer between 1 and ${limit}${max === undefined ? "" : " (the lock's capacity)"}`,
        );
    }
    return value;
}

function toIndexOrAll(value: unknown, field: string, max: number | undefined, fallbackMax: number): number {
    return value === "all" ? CLEAR_ALL_INDEX : toIndex(value, field, max, fallbackMax);
}

export function parseTimeOfDay(value: unknown, field: string): { hour: number; minute: number } {
    const match = typeof value === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value) : null;
    if (match === null) {
        throw ServerError.invalidArguments(`${field} must be a time "HH:MM" between 00:00 and 23:59`);
    }
    return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatTimeOfDay(hour: number, minute: number): string {
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * "YYYY-MM-DDTHH:MM[:SS]" with no offset → the Unix seconds of that wall-clock reading taken as UTC. The Door
 * Lock cluster keeps these times as local wall-clock time, so no time zone enters the conversion; matter.js
 * (`TlvEpochS`) moves Unix seconds to and from the Matter epoch on the wire.
 */
export function parseLocalDateTime(value: unknown, field: string): number {
    const match =
        typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value) : null;
    if (match !== null) {
        const [year, month, day, hour, minute, second] = match.slice(1).map(part => Number(part ?? 0));
        const ms = Date.UTC(year, month - 1, day, hour, minute, second);
        const date = new Date(ms);
        // Date.UTC rolls 2026-02-30 over to March; the round trip catches it.
        const valid =
            date.getUTCFullYear() === year &&
            date.getUTCMonth() === month - 1 &&
            date.getUTCDate() === day &&
            date.getUTCHours() === hour &&
            date.getUTCMinutes() === minute &&
            date.getUTCSeconds() === second;
        const unixS = ms / 1000;
        if (valid && unixS >= MATTER_EPOCH_OFFSET_S && unixS <= MATTER_EPOCH_OFFSET_S + UINT32_MAX) return unixS;
    }
    throw ServerError.invalidArguments(
        `${field} must be a local date-time "YYYY-MM-DDTHH:MM[:SS]" without offset, from 2000-01-01T00:00:00 to 2136-02-07T06:28:15`,
    );
}

export function formatLocalDateTime(unixS: number): string {
    return new Date(unixS * 1000).toISOString().slice(0, 19);
}

export function parseDays(value: unknown): DaysMask {
    if (!Array.isArray(value) || value.length === 0) {
        throw ServerError.invalidArguments(`days must be a non-empty list of: ${LOCK_WEEKDAYS.join(", ")}`);
    }
    const mask: DaysMask = {};
    for (const day of value) {
        if (typeof day !== "string" || !(LOCK_WEEKDAYS as readonly string[]).includes(day)) {
            throw ServerError.invalidArguments(
                `days: unknown day ${JSON.stringify(day)}. Accepted: ${LOCK_WEEKDAYS.join(", ")}`,
            );
        }
        if (mask[day as LockWeekday]) {
            throw ServerError.invalidArguments(`days: ${day} is listed twice`);
        }
        mask[day as LockWeekday] = true;
    }
    return mask;
}

export function formatDays(mask: DaysMask): LockWeekday[] {
    return LOCK_WEEKDAYS.filter(day => mask[day] === true);
}

function parseOperatingMode(value: unknown): DoorLock.OperatingMode {
    if (typeof value !== "string" || !(value in OPERATING_MODE_VALUES)) {
        throw ServerError.invalidArguments(`operating_mode must be one of: ${LOCK_OPERATING_MODES.join(", ")}`);
    }
    return OPERATING_MODE_VALUES[value as LockOperatingMode];
}

function formatOperatingMode(value: number): LockOperatingMode {
    const name = LOCK_OPERATING_MODES.find(mode => OPERATING_MODE_VALUES[mode] === value);
    if (name === undefined) {
        throw ServerError.sdkStackError(`Lock answered an unknown operating mode ${value}`);
    }
    return name;
}

function requireBefore(start: number, end: number): void {
    if (end <= start) {
        throw ServerError.invalidArguments("end must be later than start");
    }
}

interface GetResponse {
    status: number;
    [field: string]: unknown;
}

/** `null` when the lock holds no such entry. */
function successfulEntry(response: unknown, command: string): GetResponse | null {
    if (typeof response !== "object" || response === null || typeof (response as GetResponse).status !== "number") {
        throw ServerError.sdkStackError(`${command}: the lock sent no response`);
    }
    const entry = response as GetResponse;
    switch (entry.status) {
        case Status.Success:
            return entry;
        case Status.NotFound:
            return null;
        case Status.InvalidCommand:
            throw ServerError.invalidArguments(`${command}: the lock refused the index as out of range`);
        default:
            throw ServerError.sdkStackError(`${command}: the lock answered status ${entry.status}`);
    }
}

function requireNumber(entry: GetResponse, field: string, command: string): number {
    const value = entry[field];
    if (typeof value !== "number") {
        throw ServerError.sdkStackError(`${command}: the lock answered success without ${field}`);
    }
    return value;
}

/** The Door Lock schedule commands with wire values the Door Lock cluster does not use: names, "HH:MM", local date-times. */
export class LockSchedules {
    readonly #io: LockDeviceIo;

    constructor(io: LockDeviceIo) {
        this.#io = io;
    }

    async handle<C extends LockScheduleCommandName>(command: C, args: unknown): Promise<ResponseOf<C>> {
        const fields = requireArgumentObject(args, command);
        rejectUnknownKeys(fields, ARG_KEYS[command], `${command} argument`);
        const { nodeId, endpointId } = parseTargetIds(fields, command);
        const result = await this.#dispatch(command, fields, nodeId, endpointId);
        return result as ResponseOf<C>;
    }

    async #dispatch(
        command: LockScheduleCommandName,
        fields: Record<string, unknown>,
        nodeId: NodeId,
        endpointId: EndpointNumber,
    ): Promise<unknown> {
        if (command === "lock_get_schedule_capabilities") {
            const state = this.#io.readLockState(nodeId, endpointId);
            if (state === undefined) throw ServerError.lockScheduleNotSupported();
            return capabilitiesOf(state);
        }

        const type: LockScheduleType = command.includes("week_day")
            ? "week_day"
            : command.includes("year_day")
              ? "year_day"
              : "holiday";
        const state = this.#requireFeature(nodeId, endpointId, type);
        const invoke = (name: DoorLockScheduleCommand, request: Record<string, unknown>) =>
            this.#io.invoke(nodeId, endpointId, name, request);
        const userIndex = (): number =>
            toIndex(fields.user_index, "user_index", state.numberOfTotalUsersSupported, MAX_USER_INDEX);

        switch (command) {
            case "lock_set_week_day_schedule": {
                const request = {
                    weekDayIndex: toIndex(
                        fields.week_day_index,
                        "week_day_index",
                        state.numberOfWeekDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                    daysMask: parseDays(fields.days),
                };
                const start = parseTimeOfDay(fields.start, "start");
                const end = parseTimeOfDay(fields.end, "end");
                requireBefore(start.hour * 60 + start.minute, end.hour * 60 + end.minute);
                await invoke("setWeekDaySchedule", {
                    ...request,
                    startHour: start.hour,
                    startMinute: start.minute,
                    endHour: end.hour,
                    endMinute: end.minute,
                });
                return null;
            }
            case "lock_get_week_day_schedule": {
                const request = {
                    weekDayIndex: toIndex(
                        fields.week_day_index,
                        "week_day_index",
                        state.numberOfWeekDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                };
                const entry = successfulEntry(await invoke("getWeekDaySchedule", request), command);
                if (entry === null) return null;
                const daysMask = entry.daysMask;
                if (typeof daysMask !== "object" || daysMask === null) {
                    throw ServerError.sdkStackError(`${command}: the lock answered success without daysMask`);
                }
                const schedule: LockWeekDaySchedule = {
                    user_index: request.userIndex,
                    week_day_index: request.weekDayIndex,
                    days: formatDays(daysMask),
                    start: formatTimeOfDay(
                        requireNumber(entry, "startHour", command),
                        requireNumber(entry, "startMinute", command),
                    ),
                    end: formatTimeOfDay(
                        requireNumber(entry, "endHour", command),
                        requireNumber(entry, "endMinute", command),
                    ),
                };
                return schedule;
            }
            case "lock_clear_week_day_schedule":
                await invoke("clearWeekDaySchedule", {
                    weekDayIndex: toIndexOrAll(
                        fields.week_day_index,
                        "week_day_index",
                        state.numberOfWeekDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                });
                return null;

            case "lock_set_year_day_schedule": {
                const request = {
                    yearDayIndex: toIndex(
                        fields.year_day_index,
                        "year_day_index",
                        state.numberOfYearDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                    localStartTime: parseLocalDateTime(fields.start, "start"),
                    localEndTime: parseLocalDateTime(fields.end, "end"),
                };
                requireBefore(request.localStartTime, request.localEndTime);
                await invoke("setYearDaySchedule", request);
                return null;
            }
            case "lock_get_year_day_schedule": {
                const request = {
                    yearDayIndex: toIndex(
                        fields.year_day_index,
                        "year_day_index",
                        state.numberOfYearDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                };
                const entry = successfulEntry(await invoke("getYearDaySchedule", request), command);
                if (entry === null) return null;
                const schedule: LockYearDaySchedule = {
                    user_index: request.userIndex,
                    year_day_index: request.yearDayIndex,
                    start: formatLocalDateTime(requireNumber(entry, "localStartTime", command)),
                    end: formatLocalDateTime(requireNumber(entry, "localEndTime", command)),
                };
                return schedule;
            }
            case "lock_clear_year_day_schedule":
                await invoke("clearYearDaySchedule", {
                    yearDayIndex: toIndexOrAll(
                        fields.year_day_index,
                        "year_day_index",
                        state.numberOfYearDaySchedulesSupportedPerUser,
                        MAX_SCHEDULE_INDEX,
                    ),
                    userIndex: userIndex(),
                });
                return null;

            case "lock_set_holiday_schedule": {
                const request = {
                    holidayIndex: toIndex(
                        fields.holiday_index,
                        "holiday_index",
                        state.numberOfHolidaySchedulesSupported,
                        MAX_SCHEDULE_INDEX,
                    ),
                    localStartTime: parseLocalDateTime(fields.start, "start"),
                    localEndTime: parseLocalDateTime(fields.end, "end"),
                    operatingMode: parseOperatingMode(fields.operating_mode),
                };
                requireBefore(request.localStartTime, request.localEndTime);
                await invoke("setHolidaySchedule", request);
                return null;
            }
            case "lock_get_holiday_schedule": {
                const holidayIndex = toIndex(
                    fields.holiday_index,
                    "holiday_index",
                    state.numberOfHolidaySchedulesSupported,
                    MAX_SCHEDULE_INDEX,
                );
                const entry = successfulEntry(await invoke("getHolidaySchedule", { holidayIndex }), command);
                // The 1.4 cluster made these fields nullable; a null entry holds no schedule.
                if (entry === null || entry.localStartTime === null) return null;
                const schedule: LockHolidaySchedule = {
                    holiday_index: holidayIndex,
                    start: formatLocalDateTime(requireNumber(entry, "localStartTime", command)),
                    end: formatLocalDateTime(requireNumber(entry, "localEndTime", command)),
                    operating_mode: formatOperatingMode(requireNumber(entry, "operatingMode", command)),
                };
                return schedule;
            }
            case "lock_clear_holiday_schedule":
                await invoke("clearHolidaySchedule", {
                    holidayIndex: toIndexOrAll(
                        fields.holiday_index,
                        "holiday_index",
                        state.numberOfHolidaySchedulesSupported,
                        MAX_SCHEDULE_INDEX,
                    ),
                });
                return null;
        }
    }

    #requireFeature(nodeId: NodeId, endpointId: EndpointNumber, type: LockScheduleType): LockState {
        const state = this.#io.readLockState(nodeId, endpointId);
        if (state === undefined) throw ServerError.lockScheduleNotSupported(type);
        if (!state.features[FEATURE_OF[type]]) {
            throw ServerError.lockScheduleNotSupported(type, FEATURE_NAME_OF[type]);
        }
        return state;
    }
}

function capabilitiesOf(state: LockState): LockScheduleCapabilities {
    const { features } = state;
    return {
        total_users: state.numberOfTotalUsersSupported ?? null,
        week_day: {
            supported: features.weekDayAccessSchedules,
            per_user: features.weekDayAccessSchedules ? (state.numberOfWeekDaySchedulesSupportedPerUser ?? null) : null,
        },
        year_day: {
            supported: features.yearDayAccessSchedules,
            per_user: features.yearDayAccessSchedules ? (state.numberOfYearDaySchedulesSupportedPerUser ?? null) : null,
        },
        holiday: {
            supported: features.holidaySchedules,
            total: features.holidaySchedules ? (state.numberOfHolidaySchedulesSupported ?? null) : null,
        },
    };
}
