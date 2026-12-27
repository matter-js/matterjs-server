/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    commodityTariffInfo,
    formatMinutesOfDay,
    formatPowerThreshold,
    formatPrice,
    formatRandomization,
    formatTariffPrice,
    type CurrencyInfo,
} from "../src/util/commodity-tariff.js";
import { formatEpochTime } from "../src/util/time.js";

const MATTER_EPOCH_OFFSET_SECONDS = 946_684_800;

const EUR: CurrencyInfo = { code: 978, decimalPoints: 4, symbol: "€" };

/**
 * A two-period tariff: peak 07:00–22:00 split across day entries 2 and 4, off-peak 22:00–07:00 modeled as
 * entries 3 (22:00) and 1 (00:00) because DayEntry.startTime cannot cross midnight. Entries 10 and 11 come
 * from a second day pattern (weekend) that neither today nor tomorrow uses.
 */
const DAY_ENTRIES = [
    { "0": 1, "1": 0 }, // 00:00 off-peak, continues yesterday's block
    { "0": 2, "1": 420 }, // 07:00 peak
    { "0": 4, "1": 720 }, // 12:00 peak, second block
    { "0": 3, "1": 1320 }, // 22:00 off-peak
    { "0": 10, "1": 1380 }, // weekend pattern only
    { "0": 11, "1": 600 }, // weekend pattern only
];

/** Both periods carry the same label, so period identity cannot be derived from labels. */
const TARIFF_PERIODS = [
    { "0": "Tariff", "1": [1, 3], "2": [100, 101] },
    { "0": "Tariff", "1": [2, 4, 10, 11], "2": [200] },
];

const TARIFF_COMPONENTS = [
    { "0": 100, "6": 0, "7": "Off-peak threshold" }, // no Price field
    { "0": 101, "1": { "0": 0, "1": 1200 }, "6": 0, "7": "Off-peak" },
    { "0": 200, "1": { "0": 1, "1": 3500 }, "6": 0, "7": "Peak" },
];

const DAY_ENTRY_IDS = [1, 2, 4, 3];

/** Matter epoch-s midnight the CurrentDay struct reports; entry start times are offsets from it. */
const TODAY_DATE = 838_339_200;
/** Day entry 2 (07:00) is active, day entry 4 (12:00) comes next. */
const CURRENT_DAY_ENTRY_DATE = TODAY_DATE + 420 * 60;
const NEXT_DAY_ENTRY_DATE = CURRENT_DAY_ENTRY_DATE + 5 * 3600;
/** The period the 22:00 off-peak entry starts ends at 07:00 the following day. */
const OFF_PEAK_START = CURRENT_DAY_ENTRY_DATE + 15 * 3600;

const TARIFF_ATTRS: Record<string, unknown> = {
    "1/1792/0": { "0": "Tempo", "1": "EDF", "2": { "0": 978, "1": 4 }, "3": 1 },
    "1/1792/1": 0, // TariffUnit kWh
    "1/1792/2": 820_454_400, // StartDate
    "1/1792/3": DAY_ENTRIES,
    "1/1792/7": { "0": TODAY_DATE, "1": 0, "2": DAY_ENTRY_IDS }, // CurrentDay, Standard
    "1/1792/8": { "0": TODAY_DATE + 86_400, "1": 1, "2": DAY_ENTRY_IDS }, // NextDay, Holiday
    "1/1792/9": { "0": 2, "1": 420 }, // CurrentDayEntry
    "1/1792/10": CURRENT_DAY_ENTRY_DATE,
    "1/1792/11": { "0": 4, "1": 720 }, // NextDayEntry
    "1/1792/12": NEXT_DAY_ENTRY_DATE,
    "1/1792/13": TARIFF_COMPONENTS,
    "1/1792/14": TARIFF_PERIODS,
    "1/1792/15": [TARIFF_COMPONENTS[2]],
    "1/1792/16": [TARIFF_COMPONENTS[2]],
    "1/1792/65532": 0b100001, // PRICE | RNDM
};

/** Same tariff, but the 22:00 off-peak entry is the one coming up next. */
const OFF_PEAK_NEXT_ATTRS: Record<string, unknown> = {
    ...TARIFF_ATTRS,
    "1/1792/9": { "0": 4, "1": 720 },
    "1/1792/10": NEXT_DAY_ENTRY_DATE,
    "1/1792/11": { "0": 3, "1": 1320 },
    "1/1792/12": OFF_PEAK_START,
    "1/1792/16": [TARIFF_COMPONENTS[1]],
};

describe("commodity tariff util", () => {
    describe("formatPrice", () => {
        it("scales by the currency's decimal points", () => {
            expect(formatPrice(1579, EUR)).to.equal("0.1579 €");
        });
        it("names the ISO code when the symbol is unknown", () => {
            expect(formatPrice(1579, { code: 949, decimalPoints: 2 })).to.equal("15.79 (ISO 4217 #949)");
        });
        it("reads a bigint money field", () => {
            expect(formatPrice(12345n, EUR)).to.equal("1.2345 €");
        });
        it("keeps a negative price (export tariff)", () => {
            expect(formatPrice(-500, EUR)).to.equal("-0.0500 €");
        });
        it("is absent without a price", () => {
            expect(formatPrice(undefined, EUR)).to.equal(undefined);
        });
        it("is absent without a currency, since the scale is then unknown", () => {
            expect(formatPrice(1579, undefined)).to.equal(undefined);
        });
        it("is absent for a money value no number can hold exactly", () => {
            expect(formatPrice(9_007_199_254_740_993n, EUR)).to.equal(undefined);
        });
    });

    describe("formatPowerThreshold", () => {
        it("renders watts below 10,000", () => {
            expect(formatPowerThreshold(3000, "W")).to.equal("3000 W");
        });
        it("switches to kilo from 10,000 up", () => {
            expect(formatPowerThreshold(12_000, "VA")).to.equal("12 kVA");
            expect(formatPowerThreshold(12_345, "W")).to.equal("12.35 kW");
        });
    });

    describe("formatTariffPrice", () => {
        it("shows the price, the level, or both", () => {
            expect(formatTariffPrice({ priceType: "Standard", amount: "0.1200 €" })).to.equal("0.1200 €");
            expect(formatTariffPrice({ priceType: "Standard", priceLevel: 0 })).to.equal("level 0");
            expect(formatTariffPrice({ priceType: "Standard", amount: "0.1200 €", priceLevel: 2 })).to.equal(
                "0.1200 €, level 2",
            );
            expect(formatTariffPrice({ priceType: "Standard" })).to.equal(undefined);
        });
    });

    describe("formatRandomization", () => {
        it("signs a fixed offset", () => {
            expect(formatRandomization({ type: 1, offset: 300 })).to.equal("+5 min");
            expect(formatRandomization({ type: 1, offset: -30 })).to.equal("-30 s");
        });
        it("gives the bounds of a random offset", () => {
            expect(formatRandomization({ type: 2, offset: 900 })).to.equal("up to ±15 min");
            expect(formatRandomization({ type: 3, offset: 900 })).to.equal("up to +15 min");
            expect(formatRandomization({ type: 4, offset: -900 })).to.equal("up to -15 min");
        });
        it("is absent when the start is not shifted", () => {
            expect(formatRandomization(undefined)).to.equal(undefined);
            expect(formatRandomization({ offset: 900 })).to.equal(undefined);
            expect(formatRandomization({ type: 0, offset: 900 })).to.equal(undefined);
            expect(formatRandomization({ type: 2, offset: 0 })).to.equal(undefined);
        });
        it("does not hide a missing offset or an unknown type", () => {
            expect(formatRandomization({ type: 2 })).to.equal("by an unknown offset");
            expect(formatRandomization({ type: 9, offset: 60 })).to.equal("1 min, unknown type (9)");
        });
    });

    describe("formatMinutesOfDay", () => {
        it("pads hours and minutes", () => {
            expect(formatMinutesOfDay(425)).to.equal("07:05");
        });
        it("renders end of day as 24:00", () => {
            expect(formatMinutesOfDay(1440)).to.equal("24:00");
        });
        it("keeps the 25th hour of a DST fall-back day readable", () => {
            expect(formatMinutesOfDay(1470)).to.equal("24:30");
        });
    });

    describe("formatEpochTime", () => {
        const localTime = (matterEpochSeconds: number) =>
            new Date((matterEpochSeconds + MATTER_EPOCH_OFFSET_SECONDS) * 1000).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
            });
        const at = (matterEpochSeconds: number) => new Date((matterEpochSeconds + MATTER_EPOCH_OFFSET_SECONDS) * 1000);

        it("shows only the time for the same day", () => {
            expect(formatEpochTime(CURRENT_DAY_ENTRY_DATE, at(CURRENT_DAY_ENTRY_DATE))).to.equal(
                localTime(CURRENT_DAY_ENTRY_DATE),
            );
        });
        it("marks the following day", () => {
            expect(formatEpochTime(CURRENT_DAY_ENTRY_DATE, at(CURRENT_DAY_ENTRY_DATE - 86_400))).to.equal(
                `tomorrow ${localTime(CURRENT_DAY_ENTRY_DATE)}`,
            );
        });
        it("prefixes the date further out in the same year", () => {
            const now = at(CURRENT_DAY_ENTRY_DATE - 5 * 86_400);
            const date = at(CURRENT_DAY_ENTRY_DATE).toLocaleDateString(undefined, {
                month: "2-digit",
                day: "2-digit",
            });
            expect(formatEpochTime(CURRENT_DAY_ENTRY_DATE, now)).to.equal(
                `${date} ${localTime(CURRENT_DAY_ENTRY_DATE)}`,
            );
        });
        it("includes the year for another year, as the StartDate row needs", () => {
            const now = at(CURRENT_DAY_ENTRY_DATE);
            const startDate = CURRENT_DAY_ENTRY_DATE - 3 * 365 * 86_400;
            const expected = at(startDate).toLocaleDateString(undefined, {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            });
            expect(formatEpochTime(startDate, now)).to.equal(`${expected} ${localTime(startDate)}`);
        });
    });

    describe("commodityTariffInfo", () => {
        it("reports unsupported when the cluster is absent", () => {
            const info = commodityTariffInfo({ "1/40/5": "label" }, 1);
            expect(info.supported).to.equal(false);
            expect(info.todaySchedule).to.have.lengthOf(0);
        });

        it("reports unsupported when the FeatureMap was removed (null)", () => {
            const info = commodityTariffInfo({ "1/1792/65532": null }, 1);
            expect(info.supported).to.equal(false);
        });

        it("decodes tariff header, unit and block mode", () => {
            const info = commodityTariffInfo(TARIFF_ATTRS, 1);
            expect(info.supported).to.equal(true);
            expect(info.tariffInfo?.label).to.equal("Tempo");
            expect(info.tariffInfo?.providerName).to.equal("EDF");
            expect(info.tariffInfo?.currency).to.deep.equal({ code: 978, decimalPoints: 4, symbol: "€" });
            expect(info.tariffInfo?.blockMode).to.equal("Combined usage blocks");
            expect(info.tariffUnit).to.equal("kWh");
            expect(info.startDate).to.equal(820_454_400);
        });

        it("treats a blank label as absent", () => {
            const info = commodityTariffInfo({ ...TARIFF_ATTRS, "1/1792/0": { "0": "  ", "1": "EDF", "3": 0 } }, 1);
            expect(info.tariffInfo?.label).to.equal(undefined);
            expect(info.tariffInfo?.providerName).to.equal("EDF");
        });

        it("names unknown enum values", () => {
            const info = commodityTariffInfo({ ...TARIFF_ATTRS, "1/1792/1": 7 }, 1);
            expect(info.tariffUnit).to.equal("Unknown (7)");
        });

        it("keeps the currency of a TariffInfo struct that carries nothing else", () => {
            const info = commodityTariffInfo({ ...TARIFF_ATTRS, "1/1792/0": { "2": { "0": 840, "1": 2 } } }, 1);
            expect(info.tariffInfo?.currency).to.deep.equal({ code: 840, decimalPoints: 2, symbol: "$" });
            expect(info.currentComponent?.price?.amount).to.equal("35.00 $");
        });

        it("drops a decimal point count that no currency uses instead of throwing", () => {
            const info = commodityTariffInfo(
                { ...TARIFF_ATTRS, "1/1792/0": { "0": "Tempo", "2": { "0": 978, "1": 200 }, "3": 0 } },
                1,
            );
            expect(info.tariffInfo?.currency).to.equal(undefined);
            expect(info.currentComponent?.price?.amount).to.equal(undefined);
        });

        it("decodes friendlyCredit, auxiliaryLoad, peakPeriod, powerThreshold and predicted", () => {
            const component = {
                "0": 300,
                "2": true, // friendlyCredit
                "3": { "0": 1, "1": 0 }, // auxiliaryLoad: switch 1 required Off
                "4": { "0": 3, "1": 42 }, // peakPeriod: High severity, period 42
                "5": { "0": 6_000_000, "1": 9_000_000, "2": 0 }, // powerThreshold: 6kW / 9kVA, Contract
                "6": 100,
                "8": true, // predicted
            };
            const info = commodityTariffInfo({ ...TARIFF_ATTRS, "1/1792/15": [component] }, 1);
            const current = info.currentComponent;
            expect(current?.friendlyCredit).to.equal(true);
            expect(current?.predicted).to.equal(true);
            expect(current?.auxiliaryLoad).to.deep.equal({ number: 1, requiredState: "Off" });
            expect(current?.peakPeriod).to.deep.equal({ severity: "High", peakPeriod: 42 });
            expect(current?.powerThreshold).to.deep.equal({
                powerThreshold: 6000,
                apparentPowerThreshold: 9000,
                source: "Contract",
            });
        });

        it("omits friendlyCredit, auxiliaryLoad, peakPeriod and powerThreshold when the device doesn't report them", () => {
            const info = commodityTariffInfo(TARIFF_ATTRS, 1);
            const current = info.currentComponent;
            expect(current?.friendlyCredit).to.equal(undefined);
            expect(current?.auxiliaryLoad).to.equal(undefined);
            expect(current?.peakPeriod).to.equal(undefined);
            expect(current?.powerThreshold).to.equal(undefined);
        });

        it("resolves each day entry's randomization, falling back to the defaults per field", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/3": [
                    { "0": 1, "1": 0, "4": 0 }, // None overrides the default type
                    { "0": 2, "1": 420 },
                    { "0": 4, "1": 720, "3": 60 },
                    { "0": 3, "1": 1320, "3": -120, "4": 4 },
                ],
                "1/1792/11": { "0": 4, "1": 720, "3": 60 },
                "1/1792/17": 900,
                "1/1792/18": 2,
            };
            const info = commodityTariffInfo(attrs, 1);
            expect(info.defaultRandomization).to.deep.equal({ type: 2, offset: 900 });
            expect(info.todaySchedule.map(row => row.randomization)).to.deep.equal([
                { type: 0, offset: 900 },
                { type: 2, offset: 900 },
                { type: 2, offset: 60 },
                { type: 4, offset: -120 },
            ]);
            expect(info.currentRandomization).to.deep.equal({ type: 2, offset: 900 });
            expect(info.nextRandomization).to.deep.equal({ type: 2, offset: 60 });
        });

        it("lists every component of a schedule row", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/13": [{ "0": 100, "2": true, "6": null }, ...TARIFF_COMPONENTS.slice(1)],
            };
            const row = commodityTariffInfo(attrs, 1).todaySchedule[0];
            expect(row.component?.id).to.equal(101);
            expect(row.components.map(component => [component.id, component.friendlyCredit])).to.deep.equal([
                [100, true],
                [101, undefined],
            ]);
        });

        it("prefers the priced entry of CurrentTariffComponents", () => {
            const info = commodityTariffInfo(
                { ...TARIFF_ATTRS, "1/1792/15": [TARIFF_COMPONENTS[0], TARIFF_COMPONENTS[2]] },
                1,
            );
            expect(info.currentComponent?.label).to.equal("Peak");
            expect(info.currentComponent?.price?.amount).to.equal("0.3500 €");
        });

        it("collects the components of every period a day entry belongs to", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/14": [
                    { "0": "Peak thresholds", "1": [2, 4], "2": [100] },
                    { "0": "Peak price", "1": [2, 4], "2": [200] },
                    { "0": "Off-peak", "1": [1, 3], "2": [101] },
                ],
            };
            const info = commodityTariffInfo(attrs, 1);
            const peak = info.todaySchedule.find(row => row.entryId === 2);
            expect(peak?.label).to.equal("Peak thresholds");
            expect(peak?.price?.amount).to.equal("0.3500 €");
        });

        it("resolves the next day entry to its occurrence after the current one", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/9": { "0": 4, "1": 720 },
                "1/1792/10": TODAY_DATE + 720 * 60,
                "1/1792/11": { "0": 1, "1": 0 }, // day entry 1 recurs tomorrow at 00:00
                "1/1792/12": TODAY_DATE + 86_400,
                "1/1792/8": { "0": TODAY_DATE + 86_400, "1": 0, "2": [1, 4] }, // tomorrow skips the 07:00 entry
                "1/1792/14": [
                    { "0": "Off-peak", "1": [1], "2": [101] },
                    { "0": "Peak", "1": [2, 4], "2": [200] },
                    { "0": "Evening", "1": [3], "2": [200] },
                ],
            };
            const info = commodityTariffInfo(attrs, 1);
            // Tomorrow off-peak runs 00:00–12:00; today's occurrence of the same entry would end after 7 h.
            expect(info.nextRange?.end).to.equal(TODAY_DATE + 86_400 + 12 * 3600);
        });

        it("reports no end rather than a backwards one for a start time past the day axis", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/3": [
                    { "0": 1, "1": 0 },
                    { "0": 5, "1": 2000 }, // beyond the 1499 the spec allows
                ],
                "1/1792/7": { "0": TODAY_DATE, "1": 0, "2": [1, 5] },
                "1/1792/8": { "0": TODAY_DATE + 86_400, "1": 0, "2": [1] },
                "1/1792/9": { "0": 5, "1": 2000 },
                "1/1792/10": TODAY_DATE + 2000 * 60,
                "1/1792/14": [
                    { "0": "Off-peak", "1": [1], "2": [101] },
                    { "0": "Peak", "1": [5], "2": [200] },
                ],
            };
            const info = commodityTariffInfo(attrs, 1);
            expect(info.currentRange?.end).to.equal(undefined);
        });

        it("keeps ranges forward-running on a 25-hour day", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/3": [
                    { "0": 1, "1": 0 },
                    { "0": 2, "1": 420 },
                    { "0": 3, "1": 1470 }, // the extra hour of a DST fall-back day
                ],
                "1/1792/7": { "0": TODAY_DATE, "1": 0, "2": [1, 2, 3] },
                "1/1792/8": { "0": TODAY_DATE + 90_000, "1": 0, "2": [1, 2, 3] },
                "1/1792/9": { "0": 3, "1": 1470 },
                "1/1792/10": TODAY_DATE + 1470 * 60,
                "1/1792/11": { "0": 1, "1": 0 },
                "1/1792/12": TODAY_DATE + 1500 * 60,
                "1/1792/14": [
                    { "0": "Off-peak", "1": [1, 3], "2": [101] },
                    { "0": "Peak", "1": [2], "2": [200] },
                ],
            };
            const info = commodityTariffInfo(attrs, 1);
            const end = info.currentRange?.end;
            expect(end === undefined || end > (info.currentRange?.start ?? 0)).to.equal(true);
            expect(info.todaySchedule.map(row => [row.startMinutes, row.endMinutes])).to.deep.equal([
                [0, 420],
                [420, 1470],
                [1470, 1500],
            ]);
        });

        it("ends the current range when the period changes, not when the next day entry starts", () => {
            const info = commodityTariffInfo(TARIFF_ATTRS, 1);
            expect(info.currentRange?.start).to.equal(CURRENT_DAY_ENTRY_DATE);
            // Peak continues across the 12:00 day entry and ends at 22:00, 15 h after 07:00.
            expect(info.currentRange?.end).to.equal(CURRENT_DAY_ENTRY_DATE + 15 * 3600);
        });

        it("merges an off-peak block spanning midnight into one next range", () => {
            const info = commodityTariffInfo(OFF_PEAK_NEXT_ATTRS, 1);
            // Off-peak starts 22:00 today and ends 07:00 tomorrow: 9 h, not 2 h to midnight.
            expect(info.nextRange?.start).to.equal(OFF_PEAK_START);
            expect(info.nextRange?.end).to.equal(OFF_PEAK_START + 9 * 3600);
        });

        it("leaves the range end unknown when the next day is not cached", () => {
            const attrs = { ...OFF_PEAK_NEXT_ATTRS };
            delete attrs["1/1792/8"];
            const info = commodityTariffInfo(attrs, 1);
            expect(info.nextRange?.start).to.equal(OFF_PEAK_START);
            expect(info.nextRange?.end).to.equal(undefined);
        });

        it("picks the priced component of a period", () => {
            const info = commodityTariffInfo(TARIFF_ATTRS, 1);
            const offPeak = info.todaySchedule.find(row => row.entryId === 3);
            expect(offPeak?.price?.amount).to.equal("0.1200 €");
            expect(offPeak?.price?.priceType).to.equal("Standard");
        });

        it("orders the day's schedule and closes the last row at 24:00", () => {
            const info = commodityTariffInfo(TARIFF_ATTRS, 1);
            expect(info.todaySchedule.map(row => [row.startMinutes, row.endMinutes])).to.deep.equal([
                [0, 420],
                [420, 720],
                [720, 1320],
                [1320, 1440],
            ]);
            expect(info.todayType).to.equal("Standard");
            expect(info.tomorrowType).to.equal("Holiday");
        });

        it("clamps a duration that overruns the next entry", () => {
            const attrs = {
                ...TARIFF_ATTRS,
                "1/1792/3": [
                    { "0": 1, "1": 0, "2": 600 }, // claims 10 h but the next entry starts after 7 h
                    { "0": 2, "1": 420 },
                    { "0": 4, "1": 720 },
                    { "0": 3, "1": 1320, "2": 300 }, // claims 5 h, i.e. past midnight
                ],
            };
            const info = commodityTariffInfo(attrs, 1);
            expect(info.todaySchedule.map(row => row.endMinutes)).to.deep.equal([420, 720, 1320, 1440]);
        });

        it("sorts a day whose entry ids arrive out of order", () => {
            const attrs = { ...TARIFF_ATTRS, "1/1792/7": { "0": TODAY_DATE, "1": 0, "2": [3, 4, 1, 2] } };
            const info = commodityTariffInfo(attrs, 1);
            expect(info.todaySchedule.map(row => row.startMinutes)).to.deep.equal([0, 420, 720, 1320]);
        });

        it("skips day entry ids the DayEntries attribute does not describe", () => {
            const attrs = { ...TARIFF_ATTRS, "1/1792/7": { "0": TODAY_DATE, "1": 0, "2": [...DAY_ENTRY_IDS, 99] } };
            const info = commodityTariffInfo(attrs, 1);
            expect(info.todaySchedule).to.have.lengthOf(4);
        });
    });

    describe("commodityTariffInfo - static calendar without the current/next attributes", () => {
        /** Matter epoch-s of a moment in the viewer's time zone, the zone the decoder reads the calendar in. */
        const matterEpoch = (date: Date) => Math.floor(date.getTime() / 1000) - MATTER_EPOCH_OFFSET_SECONDS;
        const PERIOD_START = new Date(2026, 11, 5, 15, 0, 0);
        const THURSDAY_10_00 = new Date(2026, 11, 10, 10, 0, 0);
        const CALENDAR_DAY_ENTRIES = [
            { "0": 1, "1": 0, "2": 360 }, // 00:00-06:00
            { "0": 2, "1": 360, "2": 155 }, // 06:00-08:35
            { "0": 3, "1": 515, "2": 205 }, // 08:35-12:00
            { "0": 4, "1": 720, "2": 26 }, // 12:00-12:26
            { "0": 5, "1": 746, "2": 149 }, // 12:26-14:55
            { "0": 6, "1": 895, "2": 65 }, // 14:55-16:00
            { "0": 7, "1": 960, "2": 55 }, // 16:00-16:55
            { "0": 8, "1": 1015, "2": 305 }, // 16:55-22:00
            { "0": 9, "1": 1320, "2": 120 }, // 22:00-24:00
        ];
        /** The attribute set a tested bridge reports: the full calendar, and null for every current/next attribute. */
        const CALENDAR_ATTRS: Record<string, unknown> = {
            "2/1792/0": { "0": "Off-peak / Peak", "1": null, "2": { "0": 978, "1": 4 }, "3": 0 },
            "2/1792/1": 0, // TariffUnit kWh
            "2/1792/2": matterEpoch(PERIOD_START), // StartDate
            "2/1792/3": CALENDAR_DAY_ENTRIES,
            "2/1792/4": [{ "0": 1, "1": 127, "2": [1, 2, 3, 4, 5, 6, 7, 8, 9] }], // every day of the week
            "2/1792/5": [{ "0": matterEpoch(PERIOD_START), "1": [1] }],
            "2/1792/6": null, // IndividualDays
            "2/1792/7": null, // CurrentDay
            "2/1792/8": null, // NextDay
            "2/1792/9": null, // CurrentDayEntry
            "2/1792/10": null, // CurrentDayEntryDate
            "2/1792/11": null, // NextDayEntry
            "2/1792/12": null, // NextDayEntryDate
            "2/1792/13": [
                { "0": 1, "1": { "0": 0, "1": 1387 }, "6": null, "7": "Off-peak" },
                { "0": 2, "1": { "0": 0, "1": 1807 }, "6": null, "7": "Peak" },
            ],
            "2/1792/14": [
                { "0": "Off-peak", "1": [2, 4, 6, 8], "2": [1] },
                { "0": "Peak", "1": [1, 3, 5, 7, 9], "2": [2] },
            ],
            "2/1792/15": null, // CurrentTariffComponents
            "2/1792/16": null, // NextTariffComponents
            "2/1792/65532": 1, // FeatureMap: PRICE only
        };

        it("resolves today's schedule from DayPatterns/CalendarPeriods when CurrentDay is null", () => {
            const info = commodityTariffInfo(CALENDAR_ATTRS, 2, THURSDAY_10_00);
            expect(info.todaySchedule.map(row => [row.startMinutes, row.endMinutes, row.price?.amount])).to.deep.equal([
                [0, 360, "0.1807 €"],
                [360, 515, "0.1387 €"],
                [515, 720, "0.1807 €"],
                [720, 746, "0.1387 €"],
                [746, 895, "0.1807 €"],
                [895, 960, "0.1387 €"],
                [960, 1015, "0.1807 €"],
                [1015, 1320, "0.1387 €"],
                [1320, 1440, "0.1807 €"],
            ]);
            expect(info.tomorrowSchedule).to.have.lengthOf(9);
            expect(info.calculated).to.equal(true);
        });

        it("does not mark the values of a device that reports them as calculated", () => {
            expect(commodityTariffInfo(TARIFF_ATTRS, 1).calculated).to.equal(false);
        });

        it("marks a range start that is resolved because only the date is missing as calculated", () => {
            const info = commodityTariffInfo({ ...TARIFF_ATTRS, "1/1792/10": null }, 1);
            expect(info.currentRange?.start).to.not.equal(undefined);
            expect(info.calculated).to.equal(true);
        });

        it("picks the current and next component and their ranges from the clock", () => {
            // 10:00 falls in entry 3 (08:35-12:00, Peak); entry 4 (12:00-12:26, Off-peak) is next.
            const info = commodityTariffInfo(CALENDAR_ATTRS, 2, THURSDAY_10_00);
            const midnight = matterEpoch(new Date(2026, 11, 10));
            expect(info.currentComponent?.label).to.equal("Peak");
            expect(info.currentComponent?.price?.amount).to.equal("0.1807 €");
            expect(info.currentRange).to.deep.equal({ start: midnight + 515 * 60, end: midnight + 720 * 60 });
            expect(info.nextComponent?.label).to.equal("Off-peak");
            expect(info.nextComponent?.price?.amount).to.equal("0.1387 €");
            expect(info.nextRange).to.deep.equal({ start: midnight + 720 * 60, end: midnight + 746 * 60 });
        });

        it("starts the next range where the period changes, also across midnight", () => {
            // 23:00 is in entry 9 (22:00-24:00, Peak), and tomorrow's entry 1 (00:00-06:00) is Peak too.
            const info = commodityTariffInfo(CALENDAR_ATTRS, 2, new Date(2026, 11, 10, 23, 0, 0));
            const tomorrow06 = matterEpoch(new Date(2026, 11, 11)) + 360 * 60;
            expect(info.currentComponent?.label).to.equal("Peak");
            expect(info.currentRange?.end).to.equal(tomorrow06);
            expect(info.nextComponent?.label).to.equal("Off-peak");
            expect(info.nextRange?.start).to.equal(tomorrow06);
        });

        it("shows no next line for a tariff with a single period", () => {
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/14": [{ "0": "Flat", "1": [1, 2, 3, 4, 5, 6, 7, 8, 9], "2": [1] }],
            };
            const info = commodityTariffInfo(attrs, 2, THURSDAY_10_00);
            expect(info.currentComponent?.label).to.equal("Off-peak");
            expect(info.nextComponent).to.equal(undefined);
            expect(info.nextRange).to.equal(undefined);
        });

        it("resolves the rest of the day a CalendarPeriod starts on", () => {
            const info = commodityTariffInfo(CALENDAR_ATTRS, 2, new Date(2026, 11, 5, 17, 0, 0));
            expect(info.todaySchedule).to.have.lengthOf(9);
            expect(info.currentComponent?.label).to.equal("Off-peak");
        });

        it("does not resolve a day before any CalendarPeriod has started", () => {
            const info = commodityTariffInfo(CALENDAR_ATTRS, 2, new Date(2026, 11, 5, 14, 0, 0));
            expect(info.todaySchedule).to.have.lengthOf(0);
            expect(info.currentComponent).to.equal(undefined);
            expect(info.currentRange).to.equal(undefined);
            // Tomorrow's first entry is the next one known.
            expect(info.tomorrowSchedule).to.have.lengthOf(9);
            expect(info.nextRange?.start).to.equal(matterEpoch(new Date(2026, 11, 6)));
        });

        it("uses the day pattern whose DaysOfWeek covers the day", () => {
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/4": [
                    { "0": 1, "1": 0b0111110, "2": [1, 2, 3, 4, 5, 6, 7, 8, 9] }, // Monday to Friday
                    { "0": 2, "1": 0b1000001, "2": [1] }, // Saturday and Sunday
                ],
                "2/1792/5": [{ "0": matterEpoch(PERIOD_START), "1": [1, 2] }],
            };
            // 2026-12-11 is a Friday, so tomorrow is a Saturday.
            const info = commodityTariffInfo(attrs, 2, new Date(2026, 11, 11, 10, 0, 0));
            expect(info.todaySchedule).to.have.lengthOf(9);
            expect(info.tomorrowSchedule.map(row => [row.startMinutes, row.endMinutes])).to.deep.equal([[0, 1440]]);
        });

        it("uses the last CalendarPeriod that has started", () => {
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/4": [
                    { "0": 1, "1": 127, "2": [1, 2, 3, 4, 5, 6, 7, 8, 9] },
                    { "0": 2, "1": 127, "2": [1] },
                ],
                "2/1792/5": [
                    { "0": matterEpoch(PERIOD_START), "1": [1] },
                    { "0": matterEpoch(new Date(2026, 11, 11)), "1": [2] },
                ],
            };
            const info = commodityTariffInfo(attrs, 2, THURSDAY_10_00);
            expect(info.todaySchedule).to.have.lengthOf(9);
            expect(info.tomorrowSchedule).to.have.lengthOf(1);
        });

        it("lets an IndividualDays entry that covers the day replace the day pattern", () => {
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/3": [...CALENDAR_DAY_ENTRIES, { "0": 30, "1": 0 }], // all day: no Duration
                "2/1792/6": [{ "0": matterEpoch(new Date(2026, 11, 10)), "1": 1, "2": [30] }],
            };
            const info = commodityTariffInfo(attrs, 2, THURSDAY_10_00);
            expect(info.todayType).to.equal("Holiday");
            expect(info.todaySchedule.map(row => [row.entryId, row.startMinutes, row.endMinutes])).to.deep.equal([
                [30, 0, 1440],
            ]);
            expect(info.tomorrowType).to.equal(undefined);
            expect(info.tomorrowSchedule).to.have.lengthOf(9);
        });

        describe("an event with a Duration", () => {
            // 10:00-11:40, inside the pattern's entry 3 (08:35-12:00, Peak).
            const EVENT_ATTRS = {
                ...CALENDAR_ATTRS,
                "2/1792/3": [...CALENDAR_DAY_ENTRIES, { "0": 20, "1": 600, "2": 100 }],
                "2/1792/6": [{ "0": matterEpoch(new Date(2026, 11, 10)), "1": 3, "2": [20] }],
                "2/1792/13": [
                    { "0": 1, "1": { "0": 0, "1": 1387 }, "6": null, "7": "Off-peak" },
                    { "0": 2, "1": { "0": 0, "1": 1807 }, "6": null, "7": "Peak" },
                    { "0": 3, "1": { "0": 1, "1": 5000 }, "6": null, "7": "Critical" },
                ],
                "2/1792/14": [
                    { "0": "Off-peak", "1": [2, 4, 6, 8], "2": [1] },
                    { "0": "Peak", "1": [1, 3, 5, 7, 9], "2": [2] },
                    { "0": "Critical", "1": [20], "2": [3] },
                ],
            };
            const midnight = matterEpoch(new Date(2026, 11, 10));

            it("is laid over the day pattern, which resumes when the event ends", () => {
                const info = commodityTariffInfo(EVENT_ATTRS, 2, THURSDAY_10_00);
                expect(info.todayType).to.equal("Event");
                expect(
                    info.todaySchedule.slice(2, 6).map(row => [row.entryId, row.startMinutes, row.endMinutes]),
                ).to.deep.equal([
                    [3, 515, 600],
                    [20, 600, 700],
                    [3, 700, 720],
                    [4, 720, 746],
                ]);
                expect(info.todaySchedule).to.have.lengthOf(11);
            });

            it("does not randomize the point where the day pattern resumes", () => {
                const attrs = { ...EVENT_ATTRS, "2/1792/17": 300, "2/1792/18": 2 };
                const info = commodityTariffInfo(attrs, 2, new Date(2026, 11, 10, 11, 50, 0));
                expect(info.todaySchedule.slice(2, 6).map(row => row.randomization?.offset)).to.deep.equal([
                    300,
                    300,
                    undefined,
                    300,
                ]);
                expect(info.currentRandomization).to.equal(undefined);
                expect(info.nextRandomization).to.deep.equal({ type: 2, offset: 300 });
            });

            it("is the current component while it runs", () => {
                const info = commodityTariffInfo(EVENT_ATTRS, 2, new Date(2026, 11, 10, 11, 0, 0));
                expect(info.currentComponent?.label).to.equal("Critical");
                expect(info.currentRange).to.deep.equal({ start: midnight + 600 * 60, end: midnight + 700 * 60 });
                expect(info.nextComponent?.label).to.equal("Peak");
            });

            it("gives way to the day pattern once it has ended", () => {
                const info = commodityTariffInfo(EVENT_ATTRS, 2, new Date(2026, 11, 10, 11, 50, 0));
                expect(info.currentComponent?.label).to.equal("Peak");
                expect(info.currentRange).to.deep.equal({ start: midnight + 700 * 60, end: midnight + 720 * 60 });
            });

            it("leaves the time around it unresolved without a day pattern to fall back on", () => {
                const attrs = { ...EVENT_ATTRS, "2/1792/4": [{ "0": 1, "1": 0, "2": [1] }] }; // rotating
                expect(
                    commodityTariffInfo(attrs, 2, new Date(2026, 11, 10, 11, 0, 0)).currentComponent?.label,
                ).to.equal("Critical");
                const after = commodityTariffInfo(attrs, 2, new Date(2026, 11, 10, 13, 0, 0));
                expect(after.currentComponent).to.equal(undefined);
                expect(after.currentRange).to.equal(undefined);
            });
        });

        it("reports every component of the current period, not only the priced one", () => {
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/13": [
                    { "0": 1, "1": { "0": 0, "1": 1387 }, "6": null, "7": "Off-peak" },
                    { "0": 2, "1": { "0": 0, "1": 1807 }, "6": null, "7": "Peak" },
                    { "0": 3, "2": true, "6": null }, // friendly credit, carried by a component of its own
                ],
                "2/1792/14": [
                    { "0": "Off-peak", "1": [2, 4, 6, 8], "2": [1] },
                    { "0": "Peak", "1": [1, 3, 5, 7, 9], "2": [3, 2] },
                ],
            };
            const info = commodityTariffInfo(attrs, 2, THURSDAY_10_00);
            expect(info.currentComponent?.label).to.equal("Peak");
            expect(info.currentComponents.map(component => component.id)).to.deep.equal([2, 3]);
            expect(info.currentComponents.some(component => component.friendlyCredit)).to.equal(true);
            expect(info.nextComponents.map(component => component.id)).to.deep.equal([1]);
        });

        describe("on a DST fall-back day", () => {
            let originalTimeZone: string | undefined;

            before(() => {
                originalTimeZone = process.env["TZ"];
                process.env["TZ"] = "Europe/Berlin";
            });

            after(() => {
                if (originalTimeZone === undefined) delete process.env["TZ"];
                else process.env["TZ"] = originalTimeZone;
            });

            it("counts elapsed minutes, not wall-clock time", function () {
                // 12:10 on the wall clock is 13 h 10 min after midnight on the day that repeats an hour.
                const now = new Date(2027, 9, 31, 12, 10, 0);
                const elapsedMinutes = (now.getTime() - new Date(2027, 9, 31).getTime()) / 60_000;
                if (elapsedMinutes !== 790) this.skip(); // the runtime did not take over the time zone
                // The fixture's dates were built in the runner's own zone, so the calendar starts here instead.
                const attrs = { ...CALENDAR_ATTRS, "2/1792/5": [{ "0": null, "1": [1] }] };
                const info = commodityTariffInfo(attrs, 2, now);
                // Minute 790 is in entry 5 (12:26-14:55, Peak); the wall clock would land in entry 4 (Off-peak).
                expect(info.currentComponent?.label).to.equal("Peak");
                // 23:30 is minute 1470, past the 1440 at which tomorrow's entries start on the timeline.
                const late = commodityTariffInfo(attrs, 2, new Date(2027, 9, 31, 23, 30, 0));
                expect(late.currentRange?.start).to.equal(matterEpoch(new Date(2027, 9, 31)) + 1320 * 60);
                expect(late.nextRange?.start).to.equal(matterEpoch(new Date(2027, 10, 1)) + 360 * 60);
            });
        });

        it("does not guess a rotating day pattern (every DaysOfWeek bit clear)", () => {
            const attrs = { ...CALENDAR_ATTRS, "2/1792/4": [{ "0": 1, "1": 0, "2": [1, 2, 3, 4, 5, 6, 7, 8, 9] }] };
            const info = commodityTariffInfo(attrs, 2, THURSDAY_10_00);
            expect(info.todaySchedule).to.have.lengthOf(0);
        });

        it("keeps the values of a device that reports the current attributes", () => {
            const dayStart = matterEpoch(new Date(2026, 11, 10));
            const attrs = {
                ...CALENDAR_ATTRS,
                "2/1792/7": { "0": dayStart, "1": 0, "2": [1, 2, 3, 4, 5, 6, 7, 8, 9] },
                "2/1792/9": { "0": 3, "1": 515 },
                "2/1792/10": dayStart + 515 * 60,
                "2/1792/15": [{ "0": 7, "1": { "0": 0, "1": 1807 }, "6": null, "7": "Reported" }],
            };
            // 23:00 is far from the reported CurrentDayEntry: the reported values win over the clock.
            const info = commodityTariffInfo(attrs, 2, new Date(2026, 11, 10, 23, 0, 0));
            expect(info.currentComponent?.label).to.equal("Reported");
            expect(info.currentRange?.start).to.equal(dayStart + 515 * 60);
            // NextDayEntry is null, so the entry after the reported current one stands in for it.
            expect(info.nextRange?.start).to.equal(dayStart + 720 * 60);
        });
    });
});
