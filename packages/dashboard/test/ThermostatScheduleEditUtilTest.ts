/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { MatterNode, type MatterClient, type MatterNodeData } from "@matter-server/ws-client";
import {
    ALL_DAYS,
    applyScheduleDraft,
    availableScheduleTypes,
    draftToSchedule,
    newScheduleDraft,
    newTransitionDraft,
    parseTimeInput,
    readScheduleLimits,
    readScheduleTypes,
    type ScheduleDraft,
    scheduleRemoveBlockedReason,
    type ScheduleValidationContext,
    setActiveSchedule,
    type ThermostatScheduleType,
    toggleDay,
    toScheduleDraft,
    toScheduleStruct,
    type TransitionDraft,
    transitionModeOptions,
    validateScheduleDraft,
    writeThermostatSchedules,
} from "../src/util/thermostat-schedule-edit.js";
import type { ThermostatPreset, ThermostatSchedule } from "../src/util/thermostat-schedule.js";

function node(attributes: Record<string, unknown>): MatterNode {
    const data: MatterNodeData = {
        node_id: 1,
        date_commissioned: "",
        last_interview: "",
        interview_version: 1,
        available: true,
        is_bridge: false,
        attributes,
        attribute_subscriptions: [],
    };
    return new MatterNode(data);
}

const HANDLE_1 = "AQ==";
const HANDLE_2 = "Ag==";
const PRESET_A = "Cg==";

const HEAT = 4;
const COOL = 3;
const AUTO = 1;
const OFF = 0;
const WEEKDAYS = 0b0111110;
const WEEKEND = 0b1000001;

const heatType: ThermostatScheduleType = {
    systemMode: HEAT,
    numberOfSchedules: 2,
    supportsPresets: true,
    supportsSetpoints: true,
    supportsNames: true,
    supportsOff: false,
};

const presetA: ThermostatPreset = {
    handle: PRESET_A,
    scenario: 1,
    name: "Home",
    coolingSetpoint: null,
    heatingSetpoint: 2100,
    builtIn: true,
};

function schedule(handle: string, overrides: Partial<ThermostatSchedule> = {}): ThermostatSchedule {
    return {
        handle,
        systemMode: HEAT,
        name: null,
        presetHandle: null,
        builtIn: false,
        transitions: [
            {
                dayOfWeek: ALL_DAYS,
                transitionTimeMin: 0,
                presetHandle: null,
                systemMode: null,
                coolingSetpoint: null,
                heatingSetpoint: 2000,
            },
        ],
        ...overrides,
    };
}

function transition(overrides: Partial<TransitionDraft> = {}): TransitionDraft {
    return {
        dayOfWeek: ALL_DAYS,
        time: "07:00",
        source: "setpoint",
        presetHandle: null,
        systemMode: null,
        heating: "20",
        cooling: "26",
        ...overrides,
    };
}

function draft(overrides: Partial<ScheduleDraft> = {}): ScheduleDraft {
    return {
        handle: HANDLE_1,
        systemMode: HEAT,
        name: "",
        presetHandle: null,
        builtIn: false,
        transitions: [transition()],
        original: null,
        ...overrides,
    };
}

function ctx(overrides: Partial<ScheduleValidationContext> = {}): ScheduleValidationContext {
    return {
        types: [heatType],
        limits: { numberOfSchedules: 4, numberOfScheduleTransitions: 6, numberOfScheduleTransitionPerDay: 3 },
        presets: [presetA],
        otherSchedules: [],
        features: { heat: true, cool: true, auto: true },
        ...overrides,
    };
}

describe("thermostat-schedule-edit util", () => {
    describe("readScheduleTypes and readScheduleLimits", () => {
        it("decodes ScheduleTypeStruct entries and their feature bits", () => {
            const n = node({
                "1/513/73": [
                    { "0": HEAT, "1": 2, "2": 0b0111 },
                    { "0": COOL, "1": 1, "2": 0b1010 },
                ],
                "1/513/75": 4,
                "1/513/76": 6,
                "1/513/77": null,
            });
            expect(readScheduleTypes(n, 1)).to.deep.equal([
                heatType,
                {
                    systemMode: COOL,
                    numberOfSchedules: 1,
                    supportsPresets: false,
                    supportsSetpoints: true,
                    supportsNames: false,
                    supportsOff: true,
                },
            ]);
            expect(readScheduleLimits(n, 1)).to.deep.equal({
                numberOfSchedules: 4,
                numberOfScheduleTransitions: 6,
                numberOfScheduleTransitionPerDay: null,
            });
        });

        it("returns undefined when ScheduleTypes is not cached", () => {
            expect(readScheduleTypes(node({}), 1)).to.equal(undefined);
        });
    });

    describe("time and day inputs", () => {
        it("parses HH:MM and refuses anything else", () => {
            expect(parseTimeInput("07:30")).to.equal(450);
            expect(parseTimeInput("23:59")).to.equal(1439);
            expect(parseTimeInput("24:00")).to.equal(null);
            expect(parseTimeInput("")).to.equal(null);
        });

        it("toggles a Mon..Sun display day on its ScheduleDayOfWeekBitmap bit", () => {
            expect(toggleDay(0, 0)).to.equal(0b10);
            expect(toggleDay(0, 6)).to.equal(0b1);
            expect(toggleDay(ALL_DAYS, 6)).to.equal(0b1111110);
        });
    });

    describe("draft round trip", () => {
        it("keeps a reported schedule unchanged through toScheduleDraft and draftToSchedule", () => {
            const reported = schedule(HANDLE_1, {
                name: "Week",
                presetHandle: PRESET_A,
                transitions: [
                    {
                        dayOfWeek: WEEKDAYS,
                        transitionTimeMin: 420,
                        presetHandle: PRESET_A,
                        systemMode: null,
                        coolingSetpoint: null,
                        heatingSetpoint: null,
                    },
                    {
                        dayOfWeek: WEEKDAYS,
                        transitionTimeMin: 1320,
                        presetHandle: null,
                        systemMode: null,
                        coolingSetpoint: null,
                        heatingSetpoint: 1750,
                    },
                    {
                        dayOfWeek: WEEKEND,
                        transitionTimeMin: 0,
                        presetHandle: null,
                        systemMode: null,
                        coolingSetpoint: null,
                        heatingSetpoint: null,
                    },
                ],
            });
            const d = toScheduleDraft(reported);
            expect(d.transitions.map(t => t.source)).to.deep.equal(["preset", "setpoint", "default"]);
            expect(draftToSchedule(d)).to.deep.equal(reported);
        });

        it("drops the setpoint the transition's mode does not use, and an override equal to the schedule's mode", () => {
            const written = draftToSchedule(draft({ transitions: [transition({ systemMode: HEAT })] }));
            expect(written.transitions[0]).to.deep.include({
                systemMode: null,
                heatingSetpoint: 2000,
                coolingSetpoint: null,
            });
            const off = draftToSchedule(draft({ transitions: [transition({ systemMode: OFF })] }));
            expect(off.transitions[0]).to.deep.include({
                systemMode: OFF,
                heatingSetpoint: null,
                coolingSetpoint: null,
            });
        });

        it("writes no name for a blank one", () => {
            expect(draftToSchedule(draft({ name: "  " })).name).to.equal(null);
        });
    });

    describe("new drafts", () => {
        it("starts a new schedule with one whole-week setpoint transition", () => {
            const d = newScheduleDraft(heatType, [presetA]);
            expect(d).to.deep.include({ handle: null, systemMode: HEAT, builtIn: false });
            expect(d.transitions).to.have.length(1);
            expect(d.transitions[0]).to.deep.include({ dayOfWeek: ALL_DAYS, time: "00:00", source: "setpoint" });
        });

        it("uses a preset when the schedule type has no setpoints", () => {
            const d = newScheduleDraft({ ...heatType, supportsSetpoints: false }, [presetA]);
            expect(d.transitions[0]).to.deep.include({ source: "preset", presetHandle: PRESET_A });
        });

        it("appends a transition like the last one, an hour later", () => {
            const next = newTransitionDraft(
                draft({ transitions: [transition({ dayOfWeek: WEEKDAYS })] }),
                heatType,
                [],
            );
            expect(next).to.deep.include({ time: "08:00", dayOfWeek: WEEKDAYS });
        });
    });

    describe("validateScheduleDraft", () => {
        it("refuses an Auto transition when the thermostat lacks the AUTO feature", () => {
            const d = draft({ transitions: [transition({ systemMode: AUTO, heating: "20", cooling: "26" })] });
            expect(validateScheduleDraft(d, ctx())).to.deep.equal([]);
            expect(validateScheduleDraft(d, ctx({ features: { heat: true, cool: true, auto: false } }))).to.deep.equal([
                "Transition 1: the thermostat has no Auto mode",
            ]);
        });

        it("limits the name to 64 bytes, not 64 characters", () => {
            const named = (name: string) => draft({ name });
            const types = [{ ...heatType, supportsNames: true }];
            expect(validateScheduleDraft(named("a".repeat(64)), ctx({ types }))).to.deep.equal([]);
            expect(validateScheduleDraft(named("ä".repeat(40)), ctx({ types }))).to.deep.equal([
                "The name is longer than 64 bytes",
            ]);
        });

        it("accepts a valid draft", () => {
            expect(validateScheduleDraft(draft(), ctx())).to.deep.equal([]);
        });

        it("refuses a mode the thermostat has no schedule type for", () => {
            expect(validateScheduleDraft(draft({ systemMode: COOL }), ctx())).to.deep.equal([
                "The thermostat has no schedule type for Cool",
            ]);
        });

        it("refuses an empty schedule and too many transitions", () => {
            expect(validateScheduleDraft(draft({ transitions: [] }), ctx())).to.include(
                "A schedule needs at least one transition",
            );
            const many = ["00:00", "01:00", "02:00", "03:00"].map(time => transition({ time, dayOfWeek: 0b1 }));
            const errors = validateScheduleDraft(
                draft({ transitions: many }),
                ctx({
                    limits: {
                        numberOfSchedules: 4,
                        numberOfScheduleTransitions: 3,
                        numberOfScheduleTransitionPerDay: 3,
                    },
                }),
            );
            expect(errors).to.include("A schedule holds at most 3 transitions");
            expect(errors).to.include("Sun: at most 3 transitions per day");
        });

        it("refuses a transition without day or time, and two at the same time on a shared day", () => {
            const errors = validateScheduleDraft(
                draft({
                    transitions: [
                        transition({ dayOfWeek: WEEKDAYS }),
                        transition({ dayOfWeek: ALL_DAYS }),
                        transition({ dayOfWeek: 0, time: "" }),
                    ],
                }),
                ctx(),
            );
            expect(errors).to.deep.equal([
                "Transition 2: same time and day as transition 1",
                "Transition 3: pick at least one day",
                "Transition 3: enter a time",
            ]);
        });

        it("allows the same time on different days", () => {
            const d = draft({
                transitions: [transition({ dayOfWeek: WEEKDAYS }), transition({ dayOfWeek: WEEKEND })],
            });
            expect(validateScheduleDraft(d, ctx())).to.deep.equal([]);
        });

        it("needs a setpoint for the transition's mode unless the schedule has a default preset", () => {
            const d = draft({ transitions: [transition({ heating: "" })] });
            expect(validateScheduleDraft(d, ctx())).to.deep.equal(["Transition 1: enter a heating setpoint"]);
            expect(validateScheduleDraft({ ...d, presetHandle: PRESET_A }, ctx())).to.deep.equal([]);
            const auto = draft({ transitions: [transition({ systemMode: AUTO, cooling: "" })] });
            expect(validateScheduleDraft(auto, ctx())).to.deep.equal(["Transition 1: enter a cooling setpoint"]);
        });

        it("checks presets and defaults against the device's presets and the type's features", () => {
            const errors = validateScheduleDraft(
                draft({
                    presetHandle: HANDLE_2,
                    transitions: [transition({ source: "preset", presetHandle: HANDLE_2 })],
                }),
                ctx(),
            );
            expect(errors).to.deep.equal(["The default preset no longer exists", "Transition 1: pick a preset"]);
            expect(
                validateScheduleDraft(draft({ transitions: [transition({ source: "default" })] }), ctx()),
            ).to.deep.equal(["Transition 1: the schedule has no default preset"]);
            expect(
                validateScheduleDraft(draft({ transitions: [transition({ systemMode: OFF })] }), ctx()),
            ).to.deep.equal(["Transition 1: this schedule type cannot turn the thermostat off"]);
        });

        it("refuses a schedule beyond the per-mode or total limit", () => {
            const errors = validateScheduleDraft(
                draft({ handle: null }),
                ctx({
                    limits: {
                        numberOfSchedules: 2,
                        numberOfScheduleTransitions: 6,
                        numberOfScheduleTransitionPerDay: null,
                    },
                    otherSchedules: [schedule(HANDLE_1), schedule(HANDLE_2)],
                }),
            );
            expect(errors).to.deep.equal([
                "The thermostat holds at most 2 Heat schedules",
                "The thermostat holds at most 2 schedules",
            ]);
        });

        it("refuses a name when the schedule type has none", () => {
            const errors = validateScheduleDraft(
                draft({ name: "Week" }),
                ctx({ types: [{ ...heatType, supportsNames: false }] }),
            );
            expect(errors).to.deep.equal(["Heat schedules cannot have a name"]);
        });
    });

    describe("schedule limits and removal", () => {
        it("blocks removing a built-in or the active schedule", () => {
            expect(scheduleRemoveBlockedReason(schedule(HANDLE_1, { builtIn: true }), null)).to.equal(
                "Built-in schedules cannot be removed",
            );
            expect(scheduleRemoveBlockedReason(schedule(HANDLE_1), HANDLE_1)).to.equal(
                "The active schedule cannot be removed",
            );
            expect(scheduleRemoveBlockedReason(schedule(HANDLE_1), HANDLE_2)).to.equal(null);
        });

        it("offers only the schedule types with room left", () => {
            const coolType = { ...heatType, systemMode: COOL, numberOfSchedules: 1 };
            const limits = {
                numberOfSchedules: 3,
                numberOfScheduleTransitions: 6,
                numberOfScheduleTransitionPerDay: null,
            };
            const schedules = [schedule(HANDLE_1, { systemMode: COOL })];
            expect(availableScheduleTypes([heatType, coolType], schedules, limits)).to.deep.equal([heatType]);
            expect(
                availableScheduleTypes([heatType, coolType], schedules, { ...limits, numberOfSchedules: 1 }),
            ).to.deep.equal([]);
        });

        it("offers the other modes a transition may switch to", () => {
            expect(transitionModeOptions(heatType, HEAT, { heat: true, cool: true, auto: true })).to.deep.equal([
                AUTO,
                COOL,
            ]);
            expect(
                transitionModeOptions({ ...heatType, supportsOff: true }, HEAT, {
                    heat: true,
                    cool: false,
                    auto: false,
                }),
            ).to.deep.equal([OFF]);
        });

        it("offers Auto only with the AUTO feature, not for HEAT and COOL alone", () => {
            expect(transitionModeOptions(heatType, HEAT, { heat: true, cool: true, auto: false })).to.deep.equal([
                COOL,
            ]);
        });
    });

    describe("applyScheduleDraft", () => {
        const edited = (s: ThermostatSchedule) => ({ ...toScheduleDraft(s), name: "Renamed" });

        it("replaces the edited schedule and keeps the others", () => {
            const mine = schedule(HANDLE_1);
            const other = schedule(HANDLE_2);
            const next = applyScheduleDraft([other, mine], edited(mine));
            expect(next[0]).to.equal(other);
            expect(next[1]).to.deep.include({ handle: HANDLE_1, name: "Renamed" });
        });

        it("appends a new schedule", () => {
            const next = applyScheduleDraft([schedule(HANDLE_1)], draft({ handle: null }));
            expect(next).to.have.length(2);
            expect(next[1].handle).to.equal(null);
        });

        it("refuses when the schedule changed on the device during editing", () => {
            const mine = schedule(HANDLE_1);
            const changed = schedule(HANDLE_1, {
                transitions: [{ ...mine.transitions[0], heatingSetpoint: 2200 }],
            });
            expect(() => applyScheduleDraft([changed], edited(mine))).to.throw("changed on the device");
        });

        it("refuses when the schedule was removed from the device", () => {
            expect(() => applyScheduleDraft([schedule(HANDLE_2)], edited(schedule(HANDLE_1)))).to.throw(
                "no longer exists",
            );
        });
    });

    describe("toScheduleStruct", () => {
        it("writes tag-keyed structs, omits absent optional fields and keeps a null handle for a new schedule", () => {
            expect(
                toScheduleStruct({
                    ...draftToSchedule(draft({ handle: null, name: "Week", presetHandle: PRESET_A })),
                    builtIn: false,
                }),
            ).to.deep.equal({
                "0": null,
                "1": HEAT,
                "2": "Week",
                "3": PRESET_A,
                "4": [{ "0": ALL_DAYS, "1": 420, "5": 2000 }],
                "5": false,
            });
        });

        it("keeps a null BuiltIn as reported", () => {
            expect(toScheduleStruct(schedule(HANDLE_1, { builtIn: null }))["5"]).to.equal(null);
        });
    });

    describe("writeThermostatSchedules", () => {
        function fakeClient(deviceSchedules: unknown) {
            const steps = new Array<string>();
            const writes = new Array<{ path: unknown; value: unknown; dataVersion: unknown }>();
            const client = {
                read: () => {
                    steps.push("read");
                    return Promise.resolve({
                        attributes: { "6/513/81": deviceSchedules },
                        events: [],
                        data_versions: { "6/513": 7 },
                    });
                },
                writeAtomicAttribute: (_nodeId: unknown, path: unknown, value: unknown, dataVersion: unknown) => {
                    steps.push("write");
                    writes.push({ path, value, dataVersion });
                    return Promise.resolve([{ Path: { EndpointId: 6, ClusterId: 513, AttributeId: 81 }, Status: 0 }]);
                },
            } as unknown as MatterClient;
            return { client, steps, writes };
        }

        it("reads the schedules, then writes the list built from them with the data version", async () => {
            const { client, steps, writes } = fakeClient([
                { "0": HANDLE_1, "1": HEAT, "4": [{ "0": ALL_DAYS, "1": 0, "5": 2000 }], "5": true },
            ]);
            await writeThermostatSchedules(client, 1, 6, current => [
                ...current,
                draftToSchedule(draft({ handle: null })),
            ]);
            expect(steps).to.deep.equal(["read", "write"]);
            expect(writes).to.deep.equal([
                {
                    path: "6/513/81",
                    dataVersion: 7,
                    value: [
                        { "0": HANDLE_1, "1": HEAT, "4": [{ "0": ALL_DAYS, "1": 0, "5": 2000 }], "5": true },
                        { "0": null, "1": HEAT, "4": [{ "0": ALL_DAYS, "1": 420, "5": 2000 }], "5": false },
                    ],
                },
            ]);
        });

        it("names schedules in the failure message", async () => {
            const { client } = fakeClient(undefined);
            await expect(writeThermostatSchedules(client, 1, 6, current => current)).to.be.rejectedWith(
                "The device did not report its schedules",
            );
        });
    });

    describe("setActiveSchedule", () => {
        it("invokes SetActiveScheduleRequest with the handle", async () => {
            const calls = new Array<unknown[]>();
            const client = {
                deviceCommand: (...args: unknown[]) => {
                    calls.push(args);
                    return Promise.resolve();
                },
            } as unknown as MatterClient;
            await setActiveSchedule(client, 1, 6, HANDLE_2);
            expect(calls).to.deep.equal([[1, 6, 513, "SetActiveScheduleRequest", { scheduleHandle: HANDLE_2 }]]);
        });
    });
});
