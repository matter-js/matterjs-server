/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { tagField as field, toBoolean, toNumber, toText } from "./attribute-shapes.js";
import { formatDuration } from "./duration.js";
import { MATTER_EPOCH_OFFSET_SECONDS } from "./time.js";

export const COMMODITY_TARIFF_CLUSTER_ID = 1792;

const ATTR_TARIFF_INFO = 0;
const ATTR_TARIFF_UNIT = 1;
const ATTR_START_DATE = 2;
const ATTR_DAY_ENTRIES = 3;
const ATTR_DAY_PATTERNS = 4;
const ATTR_CALENDAR_PERIODS = 5;
const ATTR_INDIVIDUAL_DAYS = 6;
const ATTR_CURRENT_DAY = 7;
const ATTR_NEXT_DAY = 8;
const ATTR_CURRENT_DAY_ENTRY = 9;
const ATTR_CURRENT_DAY_ENTRY_DATE = 10;
const ATTR_NEXT_DAY_ENTRY = 11;
const ATTR_NEXT_DAY_ENTRY_DATE = 12;
const ATTR_TARIFF_COMPONENTS = 13;
const ATTR_TARIFF_PERIODS = 14;
const ATTR_CURRENT_TARIFF_COMPONENTS = 15;
const ATTR_NEXT_TARIFF_COMPONENTS = 16;
const ATTR_DEFAULT_RANDOMIZATION_OFFSET = 17;
const ATTR_DEFAULT_RANDOMIZATION_TYPE = 18;
const ATTR_FEATURE_MAP = 0xfffc;

const MINUTES_PER_DAY = 24 * 60;

/** DayEntry.StartTime reaches 1499: Matter's day axis carries the extra hour of a DST fall-back day. */
const MAX_DAY_MINUTES = 1500;

/** ISO 4217 allows at most 4 minor units; toFixed rejects more than 100 digits. */
const MAX_DECIMAL_POINTS = 6;

const BLOCK_MODE_NAMES: Record<number, string> = {
    0: "No usage blocks",
    1: "Combined usage blocks",
    2: "Individual usage blocks",
};

/** Matter 1.6 §9.12.5.6: what a tariff component's Threshold field(s) actually meter. */
const BLOCK_MODE_DESCRIPTIONS: Record<number, string> = {
    0: "This tariff has no usage-based price tiers.",
    1: "Price tiers apply to total usage combined across all tariff components during the billing period.",
    2: "Price tiers apply separately to usage during each tariff component's own active period.",
};
const DAY_TYPE_NAMES: Record<number, string> = { 0: "Standard", 1: "Holiday", 2: "Dynamic", 3: "Event" };
/** AuxiliaryLoadSettingEnum per Matter 1.6 §9.12.5.2. */
const AUX_LOAD_SETTING_NAMES: Record<number, string> = { 0: "Off", 1: "On", 2: "None" };
/** PeakPeriodSeverityEnum per Matter 1.6 §9.12.5.4. */
const PEAK_SEVERITY_NAMES: Record<number, string> = { 0: "Unused", 1: "Low", 2: "Medium", 3: "High" };
/** PowerThresholdSourceEnum per Matter 1.6 §9.1.4. */
const POWER_THRESHOLD_SOURCE_NAMES: Record<number, string> = { 0: "Contract", 1: "Regulator", 2: "Equipment" };
/** DayEntryRandomizationTypeEnum per Matter 1.6 §9.12.5.5. */
const RANDOMIZATION_NONE = 0;
const RANDOMIZATION_FIXED = 1;
const RANDOMIZATION_RANDOM = 2;
const RANDOMIZATION_RANDOM_POSITIVE = 3;
const RANDOMIZATION_RANDOM_NEGATIVE = 4;
const TARIFF_PRICE_TYPE_NAMES: Record<number, string> = {
    0: "Standard",
    1: "Critical Peak",
    2: "Virtual Power Plant",
    3: "Incentive",
    4: "Incentive Signal",
};
/** TariffUnitEnum per Matter 1.6 §9.1.3. */
export const TARIFF_UNIT_NAMES: Record<number, string> = { 0: "kWh", 1: "kVAh" };

/** ISO 4217 numeric currency codes; falls back to the raw code when not listed here. */
const CURRENCY_SYMBOLS: Record<number, string> = { 978: "€", 840: "$", 826: "£", 756: "CHF" };

export interface CurrencyInfo {
    code: number;
    decimalPoints: number;
    symbol?: string;
}

export interface TariffInfo {
    label?: string;
    providerName?: string;
    currency?: CurrencyInfo;
    blockMode?: string;
    blockModeDescription?: string;
}

export interface TariffPriceInfo {
    priceType: string;
    amount?: string;
    priceLevel?: number;
}

export interface AuxiliaryLoadInfo {
    number: number;
    requiredState: string;
}

export interface PeakPeriodInfo {
    severity: string;
    peakPeriod: number;
}

export interface PowerThresholdInfo {
    /** Watts; undefined when the device omits it. */
    powerThreshold?: number;
    /** Volt-amperes; undefined when the device omits it. */
    apparentPowerThreshold?: number;
    source?: string;
}

export interface TariffComponentInfo {
    id: number;
    label?: string;
    price?: TariffPriceInfo;
    threshold?: number;
    friendlyCredit?: boolean;
    auxiliaryLoad?: AuxiliaryLoadInfo;
    peakPeriod?: PeakPeriodInfo;
    powerThreshold?: PowerThresholdInfo;
    predicted?: boolean;
}

/** How far a day entry's real start may be from its StartTime (Randomization feature). */
export interface RandomizationInfo {
    /** DayEntryRandomizationTypeEnum; undefined when the device omits it. */
    type?: number;
    /** Seconds; undefined when the device omits it. */
    offset?: number;
}

export interface DayEntryInfo {
    id: number;
    startMinutes: number;
    durationMinutes?: number;
    randomization?: RandomizationInfo;
}

export interface DayPatternInfo {
    id: number;
    /** DayPatternDayOfWeekBitmap: bit 0 = Sunday … bit 6 = Saturday, matching Date#getDay(). 0 means rotating. */
    daysOfWeek: number;
    dayEntryIds: number[];
}

export interface CalendarPeriodInfo {
    /** Matter epoch-s the period starts at; undefined ("null" on the wire) means it is active from the start. */
    startDate?: number;
    dayPatternIds: number[];
}

export interface TariffPeriodInfo {
    /** Position in the TariffPeriods list; identifies a period, since labels are neither unique nor mandatory. */
    index: number;
    label?: string;
    dayEntryIds: number[];
    tariffComponentIds: number[];
}

export interface DayInfo {
    date?: number;
    dayType?: string;
    dayEntryIds: number[];
}

export interface ScheduleRow {
    entryId: number;
    startMinutes: number;
    endMinutes: number;
    label?: string;
    price?: TariffPriceInfo;
    /** The component `price` comes from. */
    component?: TariffComponentInfo;
    /** Every component active during the row. */
    components: TariffComponentInfo[];
    randomization?: RandomizationInfo;
}

export interface TariffRange {
    /** Epoch seconds the range starts at. */
    start: number;
    /** Epoch seconds the range ends at, when known. */
    end?: number;
}

export interface CommodityTariffInfo {
    supported: boolean;
    tariffInfo?: TariffInfo;
    tariffUnit?: string;
    startDate?: number;
    /** The priced component of `currentComponents`, which is what the "Now" line names. */
    currentComponent?: TariffComponentInfo;
    /** Every component active now: friendly credit, auxiliary load and the like can each be a component of their own. */
    currentComponents: TariffComponentInfo[];
    nextComponent?: TariffComponentInfo;
    nextComponents: TariffComponentInfo[];
    currentRange?: TariffRange;
    nextRange?: TariffRange;
    currentRandomization?: RandomizationInfo;
    nextRandomization?: RandomizationInfo;
    /** Applies to every day entry that doesn't carry its own type or offset. */
    defaultRandomization: RandomizationInfo;
    /** True when any schedule or "Now"/"Next" value is resolved from the calendar and `now`, not reported by the device. */
    calculated: boolean;
    todayType?: string;
    tomorrowType?: string;
    todaySchedule: ScheduleRow[];
    tomorrowSchedule: ScheduleRow[];
}

function attr(attributes: Record<string, unknown>, endpoint: number, attributeId: number): unknown {
    return attributes[`${endpoint}/${COMMODITY_TARIFF_CLUSTER_ID}/${attributeId}`];
}

function numberList(value: unknown): number[] {
    return Array.isArray(value)
        ? value.map(toNumber).filter((v): v is number => v !== undefined && Number.isFinite(v))
        : [];
}

function enumName(value: unknown, names: Record<number, string>): string | undefined {
    const raw = toNumber(value);
    if (raw === undefined) return undefined;
    return names[raw] ?? `Unknown (${raw})`;
}

export function currencyInfo(code: unknown, decimalPoints: unknown): CurrencyInfo | undefined {
    const codeValue = toNumber(code);
    const decimalPointsValue = toNumber(decimalPoints);
    if (codeValue === undefined || decimalPointsValue === undefined) return undefined;
    if (decimalPointsValue < 0 || decimalPointsValue > MAX_DECIMAL_POINTS) return undefined;
    return { code: codeValue, decimalPoints: decimalPointsValue, symbol: CURRENCY_SYMBOLS[codeValue] };
}

function decodeCurrency(value: unknown): CurrencyInfo | undefined {
    return currencyInfo(field(value, 0), field(value, 1));
}

/**
 * Formats a raw tariff price integer using the currency's decimal point scale (e.g. 1579 @ 4dp -> "0.1579 €").
 * Without a currency the scale is unknown, and a raw integer would read as a price it is not.
 */
export function formatPrice(price: unknown, currency: CurrencyInfo | undefined): string | undefined {
    const raw = toNumber(price);
    if (raw === undefined || currency === undefined) return undefined;
    const amount = (raw / 10 ** currency.decimalPoints).toFixed(currency.decimalPoints);
    return currency.symbol ? `${amount} ${currency.symbol}` : `${amount} (ISO 4217 #${currency.code})`;
}

/** "0.25 €, level 2": the price and the price level, whichever the component has. */
export function formatTariffPrice(price: TariffPriceInfo | undefined): string | undefined {
    const parts = new Array<string>();
    if (price?.amount !== undefined) parts.push(price.amount);
    if (price?.priceLevel !== undefined) parts.push(`level ${price.priceLevel}`);
    return parts.length > 0 ? parts.join(", ") : undefined;
}

/** "+5 min" for a fixed offset, "up to ±15 min" for a random one; undefined when the start isn't shifted. */
export function formatRandomization(randomization: RandomizationInfo | undefined): string | undefined {
    const { type, offset } = randomization ?? {};
    if (type === undefined || type === RANDOMIZATION_NONE || offset === 0) return undefined;
    if (offset === undefined) return "by an unknown offset";
    const duration = formatDuration(Math.abs(offset));
    switch (type) {
        case RANDOMIZATION_FIXED:
            return `${offset < 0 ? "-" : "+"}${duration}`;
        case RANDOMIZATION_RANDOM:
            return `up to ±${duration}`;
        case RANDOMIZATION_RANDOM_POSITIVE:
            return `up to +${duration}`;
        case RANDOMIZATION_RANDOM_NEGATIVE:
            return `up to -${duration}`;
        default:
            return `${offset < 0 ? "-" : ""}${duration}, unknown type (${type})`;
    }
}

/** Formats watts/volt-amperes, in kilo from 10,000 up. */
export function formatPowerThreshold(value: number, unit: "W" | "VA"): string {
    const kilo = Math.abs(value) >= 10_000;
    return `${Number((kilo ? value / 1000 : value).toFixed(2))} ${kilo ? "k" : ""}${unit}`;
}

function decodeTariffInfo(value: unknown): TariffInfo | undefined {
    const blockMode = toNumber(field(value, 3));
    const present = [0, 1, 2].some(tag => field(value, tag) !== undefined) || blockMode !== undefined;
    if (!present) return undefined;
    return {
        label: toText(field(value, 0)),
        providerName: toText(field(value, 1)),
        currency: decodeCurrency(field(value, 2)),
        blockMode: enumName(blockMode, BLOCK_MODE_NAMES),
        blockModeDescription: blockMode !== undefined ? BLOCK_MODE_DESCRIPTIONS[blockMode] : undefined,
    };
}

function decodeTariffPrice(value: unknown, currency: CurrencyInfo | undefined): TariffPriceInfo | undefined {
    const priceType = toNumber(field(value, 0));
    const price = field(value, 1);
    if (priceType === undefined && price === undefined) return undefined;
    return {
        priceType: enumName(priceType, TARIFF_PRICE_TYPE_NAMES) ?? "Unknown",
        amount: formatPrice(price, currency),
        priceLevel: toNumber(field(value, 2)),
    };
}

function decodeAuxiliaryLoad(value: unknown): AuxiliaryLoadInfo | undefined {
    const number = toNumber(field(value, 0));
    if (number === undefined) return undefined;
    return { number, requiredState: enumName(field(value, 1), AUX_LOAD_SETTING_NAMES) ?? "Unknown" };
}

function decodePeakPeriod(value: unknown): PeakPeriodInfo | undefined {
    const peakPeriod = toNumber(field(value, 1));
    if (peakPeriod === undefined) return undefined;
    return { severity: enumName(field(value, 0), PEAK_SEVERITY_NAMES) ?? "Unknown", peakPeriod };
}

/** Globals.PowerThresholdStruct fields are milli-watts/milli-volt-amperes; the dashboard works in W/VA. */
function decodePowerThreshold(value: unknown): PowerThresholdInfo | undefined {
    const powerThreshold = toNumber(field(value, 0));
    const apparentPowerThreshold = toNumber(field(value, 1));
    const source = enumName(field(value, 2), POWER_THRESHOLD_SOURCE_NAMES);
    if (powerThreshold === undefined && apparentPowerThreshold === undefined && source === undefined) return undefined;
    return {
        powerThreshold: powerThreshold !== undefined ? powerThreshold / 1000 : undefined,
        apparentPowerThreshold: apparentPowerThreshold !== undefined ? apparentPowerThreshold / 1000 : undefined,
        source,
    };
}

function decodeTariffComponent(value: unknown, currency: CurrencyInfo | undefined): TariffComponentInfo | undefined {
    const id = toNumber(field(value, 0));
    if (id === undefined) return undefined;
    return {
        id,
        label: toText(field(value, 7)),
        price: decodeTariffPrice(field(value, 1), currency),
        threshold: toNumber(field(value, 6)),
        friendlyCredit: toBoolean(field(value, 2)),
        auxiliaryLoad: decodeAuxiliaryLoad(field(value, 3)),
        peakPeriod: decodePeakPeriod(field(value, 4)),
        powerThreshold: decodePowerThreshold(field(value, 5)),
        predicted: toBoolean(field(value, 8)),
    };
}

function decodeTariffComponents(value: unknown, currency: CurrencyInfo | undefined): TariffComponentInfo[] {
    return Array.isArray(value)
        ? value
              .map(entry => decodeTariffComponent(entry, currency))
              .filter((c): c is TariffComponentInfo => c !== undefined)
        : [];
}

function decodeDayEntry(value: unknown, defaultRandomization: RandomizationInfo): DayEntryInfo | undefined {
    const id = toNumber(field(value, 0));
    const startMinutes = toNumber(field(value, 1));
    if (id === undefined || startMinutes === undefined) return undefined;
    return {
        id,
        startMinutes,
        durationMinutes: toNumber(field(value, 2)),
        randomization: {
            type: toNumber(field(value, 4)) ?? defaultRandomization.type,
            offset: toNumber(field(value, 3)) ?? defaultRandomization.offset,
        },
    };
}

function decodeDayEntries(value: unknown, defaultRandomization: RandomizationInfo): DayEntryInfo[] {
    return Array.isArray(value)
        ? value
              .map(entry => decodeDayEntry(entry, defaultRandomization))
              .filter((e): e is DayEntryInfo => e !== undefined)
        : [];
}

function decodeDayPattern(value: unknown): DayPatternInfo | undefined {
    const id = toNumber(field(value, 0));
    if (id === undefined) return undefined;
    return { id, daysOfWeek: toNumber(field(value, 1)) ?? 0, dayEntryIds: numberList(field(value, 2)) };
}

function decodeDayPatterns(value: unknown): DayPatternInfo[] {
    return Array.isArray(value) ? value.map(decodeDayPattern).filter((p): p is DayPatternInfo => p !== undefined) : [];
}

function decodeCalendarPeriod(value: unknown): CalendarPeriodInfo | undefined {
    const dayPatternIds = numberList(field(value, 1));
    const startDate = toNumber(field(value, 0));
    if (dayPatternIds.length === 0 && startDate === undefined) return undefined;
    return { startDate, dayPatternIds };
}

function decodeCalendarPeriods(value: unknown): CalendarPeriodInfo[] {
    return Array.isArray(value)
        ? value.map(decodeCalendarPeriod).filter((p): p is CalendarPeriodInfo => p !== undefined)
        : [];
}

function decodeTariffPeriods(value: unknown): TariffPeriodInfo[] {
    return Array.isArray(value)
        ? value.map((entry, index) => ({
              index,
              label: toText(field(entry, 0)),
              dayEntryIds: numberList(field(entry, 1)),
              tariffComponentIds: numberList(field(entry, 2)),
          }))
        : [];
}

function decodeDay(value: unknown): DayInfo | undefined {
    const dayEntryIds = numberList(field(value, 2));
    const date = toNumber(field(value, 0));
    const dayType = enumName(field(value, 1), DAY_TYPE_NAMES);
    if (dayEntryIds.length === 0 && date === undefined && dayType === undefined) return undefined;
    return { date, dayType, dayEntryIds };
}

function decodeDays(value: unknown): DayInfo[] {
    return Array.isArray(value) ? value.map(decodeDay).filter((d): d is DayInfo => d !== undefined) : [];
}

function matterEpochSeconds(date: Date): number {
    return Math.floor(date.getTime() / 1000) - MATTER_EPOCH_OFFSET_SECONDS;
}

function localMidnight(date: Date, dayOffset = 0): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset);
}

/** The first DayPattern referenced by `dayPatternIds` whose DaysOfWeek bitmap covers `dayOfWeek` (Date#getDay()). */
function dayPatternFor(
    dayOfWeek: number,
    dayPatterns: DayPatternInfo[],
    dayPatternIds: number[],
): DayPatternInfo | undefined {
    for (const id of dayPatternIds) {
        const pattern = dayPatterns.find(candidate => candidate.id === id);
        if (pattern && (pattern.daysOfWeek & (1 << dayOfWeek)) !== 0) return pattern;
    }
    return undefined;
}

/** CalendarPeriods are ordered by StartDate; the active one is the last that has started (null starts immediately). */
function activeCalendarPeriod(
    calendarPeriods: CalendarPeriodInfo[],
    atEpochSeconds: number,
): CalendarPeriodInfo | undefined {
    let active: CalendarPeriodInfo | undefined;
    for (const period of calendarPeriods) {
        if (period.startDate === undefined || period.startDate <= atEpochSeconds) active = period;
    }
    return active;
}

/** A day as its entries in time order, whether the device reported it or the calendar resolved it. */
interface ResolvedDay {
    dayType?: string;
    entries: DayEntryInfo[];
}

/** The entries in time order; ids the DayEntries attribute doesn't describe are dropped. */
function orderedDayEntries(dayEntryIds: number[], dayEntries: DayEntryInfo[]): DayEntryInfo[] {
    return dayEntryIds
        .map(id => dayEntries.find(entry => entry.id === id))
        .filter((entry): entry is DayEntryInfo => entry !== undefined)
        .sort((a, b) => a.startMinutes - b.startMinutes);
}

function reportedDay(value: unknown, dayEntries: DayEntryInfo[]): ResolvedDay | undefined {
    const day = decodeDay(value);
    return day ? { dayType: day.dayType, entries: orderedDayEntries(day.dayEntryIds, dayEntries) } : undefined;
}

/** A day that uses the 25th hour spans further than midnight. */
function daySpanMinutes(entries: DayEntryInfo[]): number {
    const lastStart = entries[entries.length - 1]?.startMinutes ?? 0;
    return lastStart >= MINUTES_PER_DAY ? MAX_DAY_MINUTES : MINUTES_PER_DAY;
}

/** The pattern entries covering [from, until): the one running at `from`, restarted there, and those starting later. */
function patternBetween(pattern: DayEntryInfo[], from: number, until: number): DayEntryInfo[] {
    if (from >= until) return [];
    const running = pattern.filter(entry => entry.startMinutes <= from).pop();
    const later = pattern.filter(entry => entry.startMinutes > from && entry.startMinutes < until);
    if (running === undefined) return later;
    // Randomization shifts an entry's own start, not the point where it resumes after an individual entry.
    const randomization = running.startMinutes === from ? running.randomization : undefined;
    return [{ ...running, startMinutes: from, randomization }, ...later];
}

/**
 * Lays the entries of an IndividualDays day over the day pattern, per Matter 1.6 §9.12.9: an individual entry runs
 * until its Duration ends or the next individual entry starts, and the pattern covers the rest of the day.
 */
function overlayEntries(individual: DayEntryInfo[], pattern: DayEntryInfo[]): DayEntryInfo[] {
    const dayEnd = Math.max(daySpanMinutes(individual), daySpanMinutes(pattern));
    const entries = new Array<DayEntryInfo>();
    let coveredUntil = 0;
    for (const [index, entry] of individual.entries()) {
        entries.push(...patternBetween(pattern, coveredUntil, entry.startMinutes), entry);
        const nextStart = individual[index + 1]?.startMinutes ?? dayEnd;
        coveredUntil =
            entry.durationMinutes !== undefined
                ? Math.min(entry.startMinutes + entry.durationMinutes, nextStart)
                : nextStart;
    }
    entries.push(...patternBetween(pattern, coveredUntil, dayEnd));
    return entries;
}

interface TariffCalendar {
    dayEntries: DayEntryInfo[];
    calendarPeriods: CalendarPeriodInfo[];
    dayPatterns: DayPatternInfo[];
    individualDays: DayInfo[];
}

/**
 * Resolves the day starting at `dayStart` (a local midnight) per Matter 1.6 §9.12.9, for a device that reports
 * null for CurrentDay/NextDay: the day pattern of the calendar period active at `atEpochSeconds`, with the
 * IndividualDays entry for that date laid over it. Dates are read in the viewer's time zone, which stands in for
 * the meter's. A rotating day pattern (every DaysOfWeek bit clear) is not resolved: the attributes carry no
 * reference point for where the rotation starts.
 */
function resolveCalendarDay(dayStart: Date, atEpochSeconds: number, calendar: TariffCalendar): ResolvedDay | undefined {
    const period = activeCalendarPeriod(calendar.calendarPeriods, atEpochSeconds);
    const pattern = period && dayPatternFor(dayStart.getDay(), calendar.dayPatterns, period.dayPatternIds);
    // A day pattern entry runs until the next one starts (§9.12.5.12.3.1), whatever Duration a device adds to it.
    const patternEntries = orderedDayEntries(pattern?.dayEntryIds ?? [], calendar.dayEntries).map(entry => ({
        ...entry,
        durationMinutes: undefined,
    }));

    const from = matterEpochSeconds(dayStart);
    const until = matterEpochSeconds(localMidnight(dayStart, 1));
    const individualDay = calendar.individualDays.find(
        day => day.date !== undefined && day.date >= from && day.date < until,
    );
    if (individualDay) {
        const individualEntries = orderedDayEntries(individualDay.dayEntryIds, calendar.dayEntries);
        return { dayType: individualDay.dayType, entries: overlayEntries(individualEntries, patternEntries) };
    }
    return pattern ? { entries: patternEntries } : undefined;
}

/** A day entry may appear in several periods, each contributing its own components. */
function periodsOf(entryId: number, tariffPeriods: TariffPeriodInfo[]): TariffPeriodInfo[] {
    return tariffPeriods.filter(period => period.dayEntryIds.includes(entryId));
}

/** Periods list every component that applies (price, friendly credit, thresholds). */
function resolveComponents(
    periods: TariffPeriodInfo[],
    tariffComponents: TariffComponentInfo[],
): TariffComponentInfo[] {
    const ids = new Set(periods.flatMap(period => period.tariffComponentIds));
    return tariffComponents.filter(component => ids.has(component.id));
}

/** Price is what a schedule row and the "Now"/"Next" lines name. */
function pickPricedComponent(components: TariffComponentInfo[]): TariffComponentInfo | undefined {
    return components.find(component => component.price !== undefined) ?? components[0];
}

/** The set of periods an entry belongs to, since one period changing is what starts a new price range. */
function periodKey(periods: TariffPeriodInfo[]): string | undefined {
    return periods.length > 0 ? periods.map(period => period.index).join(",") : undefined;
}

interface TimelineSlot {
    entryId: number;
    /** Index of the slot's day in the days the timeline was built from. */
    day: number;
    /** Minutes since the midnight of the slot's own day. */
    minutesOfDay: number;
    /** Minutes since the start of the timeline's first day, so a slot on the following day is >= that day's span. */
    startMinutes: number;
    /** Set for an entry that carries a Duration. */
    endMinutes?: number;
    randomization?: RandomizationInfo;
    periodKey?: string;
}

/**
 * Lays consecutive days' entries onto one minute axis. A period active at day-end and resumed at day-start
 * (e.g. an off-peak block spanning midnight) is modeled as two DayEntry records because DayEntry.startTime
 * can't cross midnight, so spotting where a period really ends needs the following day's entries too.
 */
function buildTimeline(days: DayEntryInfo[][], tariffPeriods: TariffPeriodInfo[]): TimelineSlot[] {
    const timeline = new Array<TimelineSlot>();
    let dayStartMinutes = 0;
    for (const [day, entries] of days.entries()) {
        for (const entry of entries) {
            const startMinutes = entry.startMinutes + dayStartMinutes;
            timeline.push({
                entryId: entry.id,
                day,
                minutesOfDay: entry.startMinutes,
                startMinutes,
                endMinutes: entry.durationMinutes !== undefined ? startMinutes + entry.durationMinutes : undefined,
                randomization: entry.randomization,
                periodKey: periodKey(periodsOf(entry.id, tariffPeriods)),
            });
        }
        dayStartMinutes += daySpanMinutes(entries);
    }
    return timeline;
}

function findSlot(timeline: TimelineSlot[], entryId: number, afterPosition: number): number {
    return timeline.findIndex((slot, position) => position > afterPosition && slot.entryId === entryId);
}

/**
 * The slot of the timeline's first day that is running `minutes` after that day's midnight, or -1 before the first
 * entry and after an entry whose Duration has ended.
 */
function slotAt(timeline: TimelineSlot[], minutes: number): number {
    let index = -1;
    timeline.forEach((slot, position) => {
        if (slot.day === 0 && slot.startMinutes <= minutes) index = position;
    });
    const end = timeline[index]?.endMinutes;
    return end !== undefined && end < minutes ? -1 : index;
}

/**
 * The slot "Next" starts at: the first one after `currentPosition` that belongs to another period, which is where
 * `rangeEnd` ends the current range. Without a current slot, the first one starting after `minutes`.
 */
function slotAfter(timeline: TimelineSlot[], currentPosition: number, minutes: number): number {
    const current = timeline[currentPosition];
    if (current === undefined) return timeline.findIndex(slot => slot.day > 0 || slot.startMinutes > minutes);
    return timeline.findIndex((slot, position) => position > currentPosition && slot.periodKey !== current.periodKey);
}

/**
 * Epoch seconds at which the period starting at `position` gives way to another one, or undefined when the
 * timeline doesn't reach that far. The timeline counts a day as 24 hours unless its entries use the 25th, so a
 * DST change inside the range shifts the computed end by an hour.
 */
function rangeEnd(startEpochSeconds: number, timeline: TimelineSlot[], position: number): number | undefined {
    const from = timeline[position];
    if (from === undefined) return undefined;
    for (const slot of timeline.slice(position + 1)) {
        if (slot.startMinutes <= from.startMinutes) continue;
        if (slot.periodKey !== from.periodKey) {
            return startEpochSeconds + (slot.startMinutes - from.startMinutes) * 60;
        }
    }
    return undefined;
}

/** Turns a day's entries into rows, each showing the period label and price active during it. */
function buildDailySchedule(
    entries: DayEntryInfo[],
    tariffPeriods: TariffPeriodInfo[],
    tariffComponents: TariffComponentInfo[],
): ScheduleRow[] {
    const dayEnd = daySpanMinutes(entries);
    return entries.map((entry, index) => {
        const nextStart = entries[index + 1]?.startMinutes ?? dayEnd;
        const periods = periodsOf(entry.id, tariffPeriods);
        const components = resolveComponents(periods, tariffComponents);
        const component = pickPricedComponent(components);
        return {
            entryId: entry.id,
            startMinutes: entry.startMinutes,
            endMinutes:
                entry.durationMinutes !== undefined
                    ? Math.min(entry.startMinutes + entry.durationMinutes, Math.max(nextStart, entry.startMinutes))
                    : Math.max(nextStart, entry.startMinutes),
            label: periods.find(period => period.label !== undefined)?.label ?? component?.label,
            price: component?.price,
            component,
            components,
            randomization: entry.randomization,
        };
    });
}

/** Formats minutes on Matter's day axis as "HH:MM"; the hours past midnight of a 25-hour day read as 24:xx. */
export function formatMinutesOfDay(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/**
 * Decodes the CommodityTariff cluster. Each of CurrentDay, NextDay, CurrentDayEntry(Date), NextDayEntry(Date),
 * CurrentTariffComponents and NextTariffComponents that the device reports as null or empty is resolved from the
 * static calendar and `now` instead, read in the viewer's time zone. Values the device reports always win.
 */
export function commodityTariffInfo(
    attributes: Record<string, unknown>,
    endpoint: number,
    now: Date = new Date(),
): CommodityTariffInfo {
    const featureMap = attr(attributes, endpoint, ATTR_FEATURE_MAP);
    const tariffInfo = decodeTariffInfo(attr(attributes, endpoint, ATTR_TARIFF_INFO));
    const currency = tariffInfo?.currency;
    const defaultRandomization: RandomizationInfo = {
        type: toNumber(attr(attributes, endpoint, ATTR_DEFAULT_RANDOMIZATION_TYPE)),
        offset: toNumber(attr(attributes, endpoint, ATTR_DEFAULT_RANDOMIZATION_OFFSET)),
    };
    const dayEntries = decodeDayEntries(attr(attributes, endpoint, ATTR_DAY_ENTRIES), defaultRandomization);
    const calendar: TariffCalendar = {
        dayEntries,
        calendarPeriods: decodeCalendarPeriods(attr(attributes, endpoint, ATTR_CALENDAR_PERIODS)),
        dayPatterns: decodeDayPatterns(attr(attributes, endpoint, ATTR_DAY_PATTERNS)),
        individualDays: decodeDays(attr(attributes, endpoint, ATTR_INDIVIDUAL_DAYS)),
    };
    const tariffPeriods = decodeTariffPeriods(attr(attributes, endpoint, ATTR_TARIFF_PERIODS));
    const tariffComponents = decodeTariffComponents(attr(attributes, endpoint, ATTR_TARIFF_COMPONENTS), currency);

    const todayStart = localMidnight(now);
    const tomorrowStart = localMidnight(now, 1);
    const reportedToday = reportedDay(attr(attributes, endpoint, ATTR_CURRENT_DAY), dayEntries);
    const today = reportedToday ?? resolveCalendarDay(todayStart, matterEpochSeconds(now), calendar);
    const reportedTomorrow = reportedDay(attr(attributes, endpoint, ATTR_NEXT_DAY), dayEntries);
    const tomorrow = reportedTomorrow ?? resolveCalendarDay(tomorrowStart, matterEpochSeconds(tomorrowStart), calendar);
    const todayEntries = today?.entries ?? [];
    const tomorrowEntries = tomorrow?.entries ?? [];

    const timeline = buildTimeline([todayEntries, tomorrowEntries], tariffPeriods);
    // DayEntry.StartTime counts elapsed minutes, which differs from the wall clock on a DST change day.
    const minutesSinceMidnight = Math.floor((matterEpochSeconds(now) - matterEpochSeconds(todayStart)) / 60);
    const currentDayEntry = decodeDayEntry(attr(attributes, endpoint, ATTR_CURRENT_DAY_ENTRY), defaultRandomization);
    const currentPosition =
        currentDayEntry !== undefined
            ? findSlot(timeline, currentDayEntry.id, -1)
            : slotAt(timeline, minutesSinceMidnight);
    const nextDayEntry = decodeDayEntry(attr(attributes, endpoint, ATTR_NEXT_DAY_ENTRY), defaultRandomization);
    const nextPosition =
        nextDayEntry !== undefined
            ? findSlot(timeline, nextDayEntry.id, currentPosition)
            : slotAfter(timeline, currentPosition, minutesSinceMidnight);

    const slotStartDate = (position: number) => {
        const slot = timeline[position];
        if (slot === undefined) return undefined;
        return matterEpochSeconds(localMidnight(now, slot.day)) + slot.minutesOfDay * 60;
    };
    const reportedCurrentDate = toNumber(attr(attributes, endpoint, ATTR_CURRENT_DAY_ENTRY_DATE));
    const currentDayEntryDate = reportedCurrentDate ?? slotStartDate(currentPosition);
    const reportedNextDate = toNumber(attr(attributes, endpoint, ATTR_NEXT_DAY_ENTRY_DATE));
    const nextDayEntryDate = reportedNextDate ?? slotStartDate(nextPosition);

    const componentsOfSlot = (position: number) => {
        const slot = timeline[position];
        return slot ? resolveComponents(periodsOf(slot.entryId, tariffPeriods), tariffComponents) : [];
    };
    const reportedCurrentComponents = decodeTariffComponents(
        attr(attributes, endpoint, ATTR_CURRENT_TARIFF_COMPONENTS),
        currency,
    );
    const currentComponents =
        reportedCurrentComponents.length > 0 ? reportedCurrentComponents : componentsOfSlot(currentPosition);
    const reportedNextComponents = decodeTariffComponents(
        attr(attributes, endpoint, ATTR_NEXT_TARIFF_COMPONENTS),
        currency,
    );
    const nextComponents = reportedNextComponents.length > 0 ? reportedNextComponents : componentsOfSlot(nextPosition);

    const resolved = (reported: unknown, shown: unknown) => reported === undefined && shown !== undefined;

    return {
        supported: toNumber(featureMap) !== undefined,
        tariffInfo,
        tariffUnit: enumName(attr(attributes, endpoint, ATTR_TARIFF_UNIT), TARIFF_UNIT_NAMES),
        startDate: toNumber(attr(attributes, endpoint, ATTR_START_DATE)),
        currentComponent: pickPricedComponent(currentComponents),
        currentComponents,
        nextComponent: pickPricedComponent(nextComponents),
        nextComponents,
        currentRange:
            currentDayEntryDate !== undefined
                ? { start: currentDayEntryDate, end: rangeEnd(currentDayEntryDate, timeline, currentPosition) }
                : undefined,
        nextRange:
            nextDayEntryDate !== undefined
                ? { start: nextDayEntryDate, end: rangeEnd(nextDayEntryDate, timeline, nextPosition) }
                : undefined,
        currentRandomization: (currentDayEntry ?? timeline[currentPosition])?.randomization,
        nextRandomization: (nextDayEntry ?? timeline[nextPosition])?.randomization,
        defaultRandomization,
        calculated:
            resolved(reportedToday, today) ||
            resolved(reportedTomorrow, tomorrow) ||
            resolved(currentDayEntry, timeline[currentPosition]) ||
            resolved(nextDayEntry, timeline[nextPosition]) ||
            resolved(reportedCurrentDate, currentDayEntryDate) ||
            resolved(reportedNextDate, nextDayEntryDate) ||
            (reportedCurrentComponents.length === 0 && currentComponents.length > 0) ||
            (reportedNextComponents.length === 0 && nextComponents.length > 0),
        todayType: today?.dayType,
        tomorrowType: tomorrow?.dayType,
        todaySchedule: buildDailySchedule(todayEntries, tariffPeriods, tariffComponents),
        tomorrowSchedule: buildDailySchedule(tomorrowEntries, tariffPeriods, tariffComponents),
    };
}
