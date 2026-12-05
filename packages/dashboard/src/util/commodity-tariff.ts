/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { tagField as field, toBoolean, toNumber, toText } from "./attribute-shapes.js";
import { MATTER_EPOCH_OFFSET_SECONDS } from "./time.js";

export const COMMODITY_TARIFF_CLUSTER_ID = 1792;

const ATTR_TARIFF_INFO = 0;
const ATTR_TARIFF_UNIT = 1;
const ATTR_START_DATE = 2;
const ATTR_DAY_ENTRIES = 3;
const ATTR_DAY_PATTERNS = 4;
const ATTR_CALENDAR_PERIODS = 5;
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
/** AuxiliaryLoadSettingEnum per Matter 1.6 §9.12.5.3. */
const AUX_LOAD_SETTING_NAMES: Record<number, string> = { 0: "Off", 1: "On", 2: "None" };
/** PeakPeriodSeverityEnum per Matter 1.6 §9.12.5.4. */
const PEAK_SEVERITY_NAMES: Record<number, string> = { 0: "Unused", 1: "Low", 2: "Medium", 3: "High" };
/** PowerThresholdSourceEnum per Matter 1.6 §9.1.4. */
const POWER_THRESHOLD_SOURCE_NAMES: Record<number, string> = { 0: "Contract", 1: "Regulator", 2: "Equipment" };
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

export interface DayEntryInfo {
    id: number;
    startMinutes: number;
    durationMinutes?: number;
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
    currentComponent?: TariffComponentInfo;
    nextComponent?: TariffComponentInfo;
    currentRange?: TariffRange;
    nextRange?: TariffRange;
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

/** Formats watts/volt-amperes, switching to kilo past 10,000 where the extra digits stop carrying meaning. */
export function formatPowerThreshold(value: number, unit: "W" | "VA"): string {
    if (Math.abs(value) >= 10_000) return `${(value / 1000).toFixed(2)} k${unit}`;
    return `${Number(value.toFixed(1))} ${unit}`;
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

function decodeDayEntry(value: unknown): DayEntryInfo | undefined {
    const id = toNumber(field(value, 0));
    const startMinutes = toNumber(field(value, 1));
    if (id === undefined || startMinutes === undefined) return undefined;
    return { id, startMinutes, durationMinutes: toNumber(field(value, 2)) };
}

function decodeDayEntries(value: unknown): DayEntryInfo[] {
    return Array.isArray(value) ? value.map(decodeDayEntry).filter((e): e is DayEntryInfo => e !== undefined) : [];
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

function localMidnightMatterEpoch(localDate: Date): number {
    const midnight = new Date(localDate.getFullYear(), localDate.getMonth(), localDate.getDate());
    return Math.floor(midnight.getTime() / 1000) - MATTER_EPOCH_OFFSET_SECONDS;
}

function addDays(localDate: Date, days: number): Date {
    const result = new Date(localDate);
    result.setDate(result.getDate() + days);
    return result;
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

/** CalendarPeriods are ordered by StartDate; the active one is the last whose start has already passed (or is null/immediate). */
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

/**
 * Resolves a calendar day (CalendarPeriods + DayPatterns) the way CurrentDay/NextDay would report it, for devices
 * that only publish the static calendar and never populate the optional "current" snapshot attributes. A rotating
 * day pattern (every DaysOfWeek bit clear) isn't resolved: the wire data carries no reference point for where the
 * rotation starts.
 */
function resolveCalendarDay(
    atLocalDate: Date,
    calendarPeriods: CalendarPeriodInfo[],
    dayPatterns: DayPatternInfo[],
): DayInfo | undefined {
    const period = activeCalendarPeriod(calendarPeriods, localMidnightMatterEpoch(atLocalDate));
    if (!period) return undefined;
    const pattern = dayPatternFor(atLocalDate.getDay(), dayPatterns, period.dayPatternIds);
    return pattern ? { dayEntryIds: pattern.dayEntryIds } : undefined;
}

/** The day's entries in time order; ids the DayEntries attribute doesn't describe are dropped. */
function orderedDayEntries(day: DayInfo | undefined, dayEntries: DayEntryInfo[]): DayEntryInfo[] {
    if (!day) return [];
    return day.dayEntryIds
        .map(id => dayEntries.find(entry => entry.id === id))
        .filter((entry): entry is DayEntryInfo => entry !== undefined)
        .sort((a, b) => a.startMinutes - b.startMinutes);
}

/** A day entry may appear in several periods, each contributing its own components. */
function periodsOf(entryId: number, tariffPeriods: TariffPeriodInfo[]): TariffPeriodInfo[] {
    return tariffPeriods.filter(period => period.dayEntryIds.includes(entryId));
}

/** Periods list every component that applies (price, friendly credit, thresholds); price is what a panel shows. */
function resolveComponent(
    periods: TariffPeriodInfo[],
    tariffComponents: TariffComponentInfo[],
): TariffComponentInfo | undefined {
    const ids = new Set(periods.flatMap(period => period.tariffComponentIds));
    return pickPricedComponent(tariffComponents.filter(component => ids.has(component.id)));
}

function pickPricedComponent(components: TariffComponentInfo[]): TariffComponentInfo | undefined {
    return components.find(component => component.price !== undefined) ?? components[0];
}

/** The set of periods an entry belongs to, since one period changing is what starts a new price range. */
function periodKey(periods: TariffPeriodInfo[]): string | undefined {
    return periods.length > 0 ? periods.map(period => period.index).join(",") : undefined;
}

/** A day that uses the 25th hour spans further than midnight. */
function daySpanMinutes(entries: DayEntryInfo[]): number {
    const lastStart = entries[entries.length - 1]?.startMinutes ?? 0;
    return lastStart >= MINUTES_PER_DAY ? MAX_DAY_MINUTES : MINUTES_PER_DAY;
}

interface TimelineSlot {
    entryId: number;
    /** Minutes since the start of the timeline's first day, so a slot on the following day is >= that day's span. */
    startMinutes: number;
    periodKey?: string;
}

/**
 * Lays consecutive days' entries onto one minute axis. A period active at day-end and resumed at day-start
 * (e.g. an off-peak block spanning midnight) is modeled as two DayEntry records because DayEntry.startTime
 * can't cross midnight, so spotting where a period really ends needs the following day's entries too.
 */
function buildTimeline(
    days: (DayInfo | undefined)[],
    dayEntries: DayEntryInfo[],
    tariffPeriods: TariffPeriodInfo[],
): TimelineSlot[] {
    const timeline = new Array<TimelineSlot>();
    let dayStartMinutes = 0;
    for (const day of days) {
        const entries = orderedDayEntries(day, dayEntries);
        for (const entry of entries) {
            timeline.push({
                entryId: entry.id,
                startMinutes: entry.startMinutes + dayStartMinutes,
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

/** The last slot that has already started as of `minutes` into the timeline's first day, or -1 before the first one. */
function timelineIndexAt(timeline: TimelineSlot[], minutes: number): number {
    let index = -1;
    timeline.forEach((slot, position) => {
        if (slot.startMinutes <= minutes) index = position;
    });
    return index;
}

/**
 * Epoch seconds at which the period starting at `position` gives way to another one, or undefined when the
 * timeline doesn't reach that far. Offsets are wall-clock minutes, so a DST change inside the range shifts
 * the computed end by an hour.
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

/** Resolves a day's entry ids into time-ordered rows, each showing the period label and price active during it. */
function buildDailySchedule(
    day: DayInfo | undefined,
    dayEntries: DayEntryInfo[],
    tariffPeriods: TariffPeriodInfo[],
    tariffComponents: TariffComponentInfo[],
): ScheduleRow[] {
    const entries = orderedDayEntries(day, dayEntries);
    const dayEnd = daySpanMinutes(entries);
    return entries.map((entry, index) => {
        const nextStart = entries[index + 1]?.startMinutes ?? dayEnd;
        const periods = periodsOf(entry.id, tariffPeriods);
        const component = resolveComponent(periods, tariffComponents);
        return {
            entryId: entry.id,
            startMinutes: entry.startMinutes,
            endMinutes:
                entry.durationMinutes !== undefined
                    ? Math.min(entry.startMinutes + entry.durationMinutes, Math.max(nextStart, entry.startMinutes))
                    : Math.max(nextStart, entry.startMinutes),
            label: periods.find(period => period.label !== undefined)?.label ?? component?.label,
            price: component?.price,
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
 * Decodes the CommodityTariff cluster. `now` drives the CalendarPeriods/DayPatterns fallback below; it defaults to
 * the real clock and only needs overriding in tests.
 */
export function commodityTariffInfo(
    attributes: Record<string, unknown>,
    endpoint: number,
    now: Date = new Date(),
): CommodityTariffInfo {
    const featureMap = attr(attributes, endpoint, ATTR_FEATURE_MAP);
    const tariffInfo = decodeTariffInfo(attr(attributes, endpoint, ATTR_TARIFF_INFO));
    const currency = tariffInfo?.currency;
    const dayEntries = decodeDayEntries(attr(attributes, endpoint, ATTR_DAY_ENTRIES));
    const dayPatterns = decodeDayPatterns(attr(attributes, endpoint, ATTR_DAY_PATTERNS));
    const calendarPeriods = decodeCalendarPeriods(attr(attributes, endpoint, ATTR_CALENDAR_PERIODS));
    const tariffPeriods = decodeTariffPeriods(attr(attributes, endpoint, ATTR_TARIFF_PERIODS));
    const tariffComponents = decodeTariffComponents(attr(attributes, endpoint, ATTR_TARIFF_COMPONENTS), currency);
    const currentComponents = decodeTariffComponents(
        attr(attributes, endpoint, ATTR_CURRENT_TARIFF_COMPONENTS),
        currency,
    );
    const nextComponents = decodeTariffComponents(attr(attributes, endpoint, ATTR_NEXT_TARIFF_COMPONENTS), currency);
    // CurrentDay/NextDay are optional; devices that only publish the static calendar leave them null.
    const today =
        decodeDay(attr(attributes, endpoint, ATTR_CURRENT_DAY)) ??
        resolveCalendarDay(now, calendarPeriods, dayPatterns);
    const tomorrow =
        decodeDay(attr(attributes, endpoint, ATTR_NEXT_DAY)) ??
        resolveCalendarDay(addDays(now, 1), calendarPeriods, dayPatterns);

    const timeline = buildTimeline([today, tomorrow], dayEntries, tariffPeriods);
    const minutesNow = now.getHours() * 60 + now.getMinutes();
    const currentDayEntry = decodeDayEntry(attr(attributes, endpoint, ATTR_CURRENT_DAY_ENTRY));
    // Without a reported CurrentDayEntry, the clock against the resolved calendar day stands in for it.
    const currentPosition =
        currentDayEntry !== undefined
            ? findSlot(timeline, currentDayEntry.id, -1)
            : timelineIndexAt(timeline, minutesNow);
    const nextDayEntry = decodeDayEntry(attr(attributes, endpoint, ATTR_NEXT_DAY_ENTRY));
    const nextPosition =
        nextDayEntry !== undefined
            ? findSlot(timeline, nextDayEntry.id, currentPosition)
            : currentDayEntry === undefined && currentPosition >= 0 && currentPosition + 1 < timeline.length
              ? currentPosition + 1
              : -1;
    const currentDayEntryDate =
        toNumber(attr(attributes, endpoint, ATTR_CURRENT_DAY_ENTRY_DATE)) ??
        (currentDayEntry === undefined && currentPosition >= 0
            ? localMidnightMatterEpoch(now) + timeline[currentPosition].startMinutes * 60
            : undefined);
    const nextDayEntryDate =
        toNumber(attr(attributes, endpoint, ATTR_NEXT_DAY_ENTRY_DATE)) ??
        (currentDayEntry === undefined && nextDayEntry === undefined && nextPosition >= 0
            ? localMidnightMatterEpoch(now) + timeline[nextPosition].startMinutes * 60
            : undefined);

    // CurrentTariffComponents/NextTariffComponents are likewise optional; fall back to resolving the same way
    // buildDailySchedule does for every other row, from the day entry the clock/calendar fallback landed on.
    const currentComponent =
        pickPricedComponent(currentComponents) ??
        (currentPosition >= 0
            ? resolveComponent(periodsOf(timeline[currentPosition].entryId, tariffPeriods), tariffComponents)
            : undefined);
    const nextComponent =
        pickPricedComponent(nextComponents) ??
        (nextPosition >= 0
            ? resolveComponent(periodsOf(timeline[nextPosition].entryId, tariffPeriods), tariffComponents)
            : undefined);

    return {
        supported: toNumber(featureMap) !== undefined,
        tariffInfo,
        tariffUnit: enumName(attr(attributes, endpoint, ATTR_TARIFF_UNIT), TARIFF_UNIT_NAMES),
        startDate: toNumber(attr(attributes, endpoint, ATTR_START_DATE)),
        currentComponent,
        nextComponent,
        currentRange:
            currentDayEntryDate !== undefined
                ? { start: currentDayEntryDate, end: rangeEnd(currentDayEntryDate, timeline, currentPosition) }
                : undefined,
        nextRange:
            nextDayEntryDate !== undefined
                ? { start: nextDayEntryDate, end: rangeEnd(nextDayEntryDate, timeline, nextPosition) }
                : undefined,
        todayType: today?.dayType,
        tomorrowType: tomorrow?.dayType,
        todaySchedule: buildDailySchedule(today, dayEntries, tariffPeriods, tariffComponents),
        tomorrowSchedule: buildDailySchedule(tomorrow, dayEntries, tariffPeriods, tariffComponents),
    };
}
