/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EndpointNumber, NodeId } from "@matter/main";
import { Status } from "@matter/main/types";
import {
    type DoorLockScheduleCommand,
    formatLocalDateTime,
    type LockDeviceIo,
    LockSchedules,
    type LockState,
    parseLocalDateTime,
} from "../src/lock/lockSchedules.js";
import { ServerError, ServerErrorCode } from "../src/types/WebSocketMessageTypes.js";

const TARGET = { node_id: 1, endpoint_id: 1 };

function fullLock(): LockState {
    return {
        features: { weekDayAccessSchedules: true, yearDayAccessSchedules: true, holidaySchedules: true },
        numberOfTotalUsersSupported: 10,
        numberOfWeekDaySchedulesSupportedPerUser: 5,
        numberOfYearDaySchedulesSupportedPerUser: 5,
        numberOfHolidaySchedulesSupported: 3,
    };
}

class FakeLockIo implements LockDeviceIo {
    state: LockState | undefined = fullLock();
    response: unknown = undefined;
    readonly invoked = new Array<{ command: DoorLockScheduleCommand; fields: Record<string, unknown> }>();

    readLockState(_nodeId: NodeId, _endpointId: EndpointNumber): LockState | undefined {
        return this.state;
    }

    async invoke(
        _nodeId: NodeId,
        _endpointId: EndpointNumber,
        command: DoorLockScheduleCommand,
        fields: Record<string, unknown>,
    ): Promise<unknown> {
        this.invoked.push({ command, fields });
        return this.response;
    }
}

async function serverError(promise: Promise<unknown>): Promise<ServerError> {
    try {
        await promise;
    } catch (error) {
        expect(error).to.be.instanceOf(ServerError);
        return error as ServerError;
    }
    throw new Error("expected a ServerError");
}

describe("LockSchedules", () => {
    let io: FakeLockIo;
    let schedules: LockSchedules;

    beforeEach(() => {
        io = new FakeLockIo();
        schedules = new LockSchedules(io);
    });

    describe("local date-times", () => {
        it("are the Unix seconds of the wall-clock reading taken as UTC, with no time zone applied", () => {
            expect(parseLocalDateTime("2000-01-01T00:00:00", "start")).to.equal(946_684_800);
            expect(parseLocalDateTime("2000-01-02T00:00", "start")).to.equal(946_684_800 + 86_400);
            expect(formatLocalDateTime(946_684_800 + 86_400 + 3_661)).to.equal("2000-01-02T01:01:01");
        });

        it("round-trip", () => {
            const value = "2026-12-24T18:30:15";
            expect(formatLocalDateTime(parseLocalDateTime(value, "start"))).to.equal(value);
        });

        it("refuse an offset, an impossible date and a time before the Matter epoch", () => {
            for (const value of [
                "2026-12-24T18:30:00Z",
                "2026-12-24T18:30:00+01:00",
                "2026-02-30T00:00",
                "1999-12-31T23:59",
            ]) {
                expect(() => parseLocalDateTime(value, "start"), value).to.throw(ServerError);
            }
        });
    });

    describe("lock_get_schedule_capabilities", () => {
        it("reports counts only for supported schedule types", async () => {
            io.state = { ...fullLock(), features: { ...fullLock().features, holidaySchedules: false } };
            expect(await schedules.handle("lock_get_schedule_capabilities", TARGET)).to.deep.equal({
                total_users: 10,
                week_day: { supported: true, per_user: 5 },
                year_day: { supported: true, per_user: 5 },
                holiday: { supported: false, total: null },
            });
        });

        it("refuses an endpoint without a Door Lock cluster with error 107 naming no schedule", async () => {
            io.state = undefined;
            const error = await serverError(schedules.handle("lock_get_schedule_capabilities", TARGET));
            expect(error.code).to.equal(ServerErrorCode.LockScheduleNotSupported);
            expect(JSON.parse(error.message)).to.deep.equal({ message: "Endpoint has no Door Lock cluster" });
        });
    });

    describe("feature gating", () => {
        it("refuses a schedule type the lock does not support, naming the feature, without invoking", async () => {
            io.state = { ...fullLock(), features: { ...fullLock().features, yearDayAccessSchedules: false } };
            const error = await serverError(
                schedules.handle("lock_get_year_day_schedule", { ...TARGET, user_index: 1, year_day_index: 1 }),
            );
            expect(error.code).to.equal(ServerErrorCode.LockScheduleNotSupported);
            expect(JSON.parse(error.message)).to.deep.include({
                schedule: "year_day",
                feature: "YearDayAccessSchedules",
            });
            expect(io.invoked).to.be.empty;
        });
    });

    describe("week day schedules", () => {
        it("sends the days mask and times the lock expects", async () => {
            await schedules.handle("lock_set_week_day_schedule", {
                ...TARGET,
                user_index: 2,
                week_day_index: 1,
                days: ["monday", "friday"],
                start: "08:30",
                end: "17:05",
            });
            expect(io.invoked).to.deep.equal([
                {
                    command: "setWeekDaySchedule",
                    fields: {
                        weekDayIndex: 1,
                        userIndex: 2,
                        daysMask: { monday: true, friday: true },
                        startHour: 8,
                        startMinute: 30,
                        endHour: 17,
                        endMinute: 5,
                    },
                },
            ]);
        });

        it("refuses an end not later than the start, unknown or repeated days, and an index above capacity", async () => {
            const base = {
                ...TARGET,
                user_index: 1,
                week_day_index: 1,
                days: ["monday"],
                start: "08:00",
                end: "09:00",
            };
            for (const args of [
                { ...base, end: "08:00" },
                { ...base, days: ["mon"] },
                { ...base, days: ["monday", "monday"] },
                { ...base, days: [] },
                { ...base, week_day_index: 6 },
                { ...base, user_index: 11 },
                { ...base, start: "8:00" },
                { ...base, extra: true },
            ]) {
                const error = await serverError(schedules.handle("lock_set_week_day_schedule", args));
                expect(error.code, JSON.stringify(args)).to.equal(ServerErrorCode.InvalidArguments);
            }
            expect(io.invoked).to.be.empty;
        });

        it("answers the schedule with day names Monday first", async () => {
            io.response = {
                status: Status.Success,
                weekDayIndex: 1,
                userIndex: 2,
                daysMask: { sunday: true, wednesday: true },
                startHour: 7,
                startMinute: 0,
                endHour: 22,
                endMinute: 45,
            };
            expect(
                await schedules.handle("lock_get_week_day_schedule", { ...TARGET, user_index: 2, week_day_index: 1 }),
            ).to.deep.equal({
                user_index: 2,
                week_day_index: 1,
                days: ["wednesday", "sunday"],
                start: "07:00",
                end: "22:45",
            });
        });

        it("answers null for NOT_FOUND and error 8 for INVALID_COMMAND", async () => {
            io.response = { status: Status.NotFound, weekDayIndex: 1, userIndex: 2 };
            expect(
                await schedules.handle("lock_get_week_day_schedule", { ...TARGET, user_index: 2, week_day_index: 1 }),
            ).to.be.null;

            io.response = { status: Status.InvalidCommand, weekDayIndex: 1, userIndex: 2 };
            const error = await serverError(
                schedules.handle("lock_get_week_day_schedule", { ...TARGET, user_index: 2, week_day_index: 1 }),
            );
            expect(error.code).to.equal(ServerErrorCode.InvalidArguments);
        });

        it("clears every entry with the 0xFE index", async () => {
            await schedules.handle("lock_clear_week_day_schedule", { ...TARGET, user_index: 3, week_day_index: "all" });
            expect(io.invoked[0]).to.deep.equal({
                command: "clearWeekDaySchedule",
                fields: { weekDayIndex: 0xfe, userIndex: 3 },
            });
        });
    });

    describe("year day schedules", () => {
        it("converts local date-times both ways", async () => {
            await schedules.handle("lock_set_year_day_schedule", {
                ...TARGET,
                user_index: 1,
                year_day_index: 2,
                start: "2026-12-24T00:00",
                end: "2026-12-26T23:59:59",
            });
            const fields = io.invoked[0].fields;
            expect(fields.localStartTime).to.equal(Date.UTC(2026, 11, 24) / 1000);

            io.response = {
                status: Status.Success,
                yearDayIndex: 2,
                userIndex: 1,
                localStartTime: fields.localStartTime,
                localEndTime: fields.localEndTime,
            };
            expect(
                await schedules.handle("lock_get_year_day_schedule", { ...TARGET, user_index: 1, year_day_index: 2 }),
            ).to.deep.equal({
                user_index: 1,
                year_day_index: 2,
                start: "2026-12-24T00:00:00",
                end: "2026-12-26T23:59:59",
            });
        });
    });

    describe("holiday schedules", () => {
        it("maps the operating mode both ways", async () => {
            await schedules.handle("lock_set_holiday_schedule", {
                ...TARGET,
                holiday_index: 1,
                start: "2026-12-24T00:00",
                end: "2027-01-02T00:00",
                operating_mode: "no_remote_lock_unlock",
            });
            expect(io.invoked[0].fields.operatingMode).to.equal(3);

            io.response = {
                status: Status.Success,
                holidayIndex: 1,
                localStartTime: 946_684_800,
                localEndTime: 946_684_860,
                operatingMode: 1,
            };
            expect(await schedules.handle("lock_get_holiday_schedule", { ...TARGET, holiday_index: 1 })).to.deep.equal({
                holiday_index: 1,
                start: "2000-01-01T00:00:00",
                end: "2000-01-01T00:01:00",
                operating_mode: "vacation",
            });
        });

        it("refuses an unknown operating mode", async () => {
            const error = await serverError(
                schedules.handle("lock_set_holiday_schedule", {
                    ...TARGET,
                    holiday_index: 1,
                    start: "2026-12-24T00:00",
                    end: "2027-01-02T00:00",
                    operating_mode: "away",
                }),
            );
            expect(error.code).to.equal(ServerErrorCode.InvalidArguments);
        });

        it("takes no user index", async () => {
            await schedules.handle("lock_clear_holiday_schedule", { ...TARGET, holiday_index: "all" });
            expect(io.invoked[0]).to.deep.equal({ command: "clearHolidaySchedule", fields: { holidayIndex: 0xfe } });
        });
    });
});
