import { addDays, weekdayOf, type DateRange, type IsoDate, type ZonedMoment } from './calendar'
import { MINUTES_PER_DAY, type TimeInterval, type WeeklyHours } from './opening-hours'

export const OPENING_HOURS_VERSION = 1

export const OPENING_HOURS_MODES = [
  'regular',
  'by_appointment',
  'temporarily_closed',
  'unknown',
] as const

export type OpeningHoursMode = (typeof OPENING_HOURS_MODES)[number]

export const SLOT_AUDIENCES = ['public', 'groups_only'] as const

export type SlotAudience = (typeof SLOT_AUDIENCES)[number]

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

export type DayKey = (typeof DAY_KEYS)[number]

export const CALENDAR_DAY_KINDS = ['chag', 'erev_chag', 'chol_hamoed', 'school_vacation'] as const

export type CalendarDayKind = (typeof CALENDAR_DAY_KINDS)[number]

export const DAY_TYPE_KEYS = ['chag', 'erevChag', 'cholHamoed', 'schoolVacation'] as const

export type DayTypeKey = (typeof DAY_TYPE_KEYS)[number]

export const DAY_TYPE_BY_CALENDAR_KIND: Readonly<Record<CalendarDayKind, DayTypeKey>> = {
  chag: 'chag',
  erev_chag: 'erevChag',
  chol_hamoed: 'cholHamoed',
  school_vacation: 'schoolVacation',
}

export const DAY_RULE_PRESETS = ['as_fri', 'as_sat', 'closed'] as const

export type DayRulePreset = (typeof DAY_RULE_PRESETS)[number]

export const STATUS_LOOKAHEAD_DAYS = 7

export interface OpeningSlot {
  open: string
  close: string
  lastEntry?: string
  audience: SlotAudience
}

export type WeeklySlots = Partial<Record<DayKey, readonly OpeningSlot[]>>

export interface OpeningSeason {
  from: string
  to: string
  weekly: WeeklySlots
}

export type DayRule = DayRulePreset | readonly OpeningSlot[]

export type DayTypeRules = Partial<Record<DayTypeKey, DayRule>>

export interface OpeningException {
  from: IsoDate
  to: IsoDate
  slots: 'closed' | readonly OpeningSlot[]
}

export interface OpeningHours {
  version: typeof OPENING_HOURS_VERSION
  mode: OpeningHoursMode
  seasons: readonly OpeningSeason[]
  dayTypes: DayTypeRules
  exceptions: readonly OpeningException[]
  notesI18n: Partial<Record<string, string>>
  verifiedAt: IsoDate | null
  sourceUrl: string | null
}

export interface CalendarDay {
  date: IsoDate
  kind: CalendarDayKind
}

export type CalendarIndex = ReadonlyMap<IsoDate, readonly CalendarDayKind[]>

export type HoursSource =
  { kind: 'structured'; openingHours: OpeningHours } | { kind: 'weekly'; weekly: WeeklyHours }

export interface NextOpening {
  date: IsoDate
  minutes: number
  dayOffset: number
}

export type OpeningStatus =
  | { kind: 'unknown' }
  | { kind: 'by_appointment' }
  | { kind: 'temporarily_closed' }
  | { kind: 'open'; closesAt: number; lastEntry: number | null; closesNextDay: boolean }
  | { kind: 'closed'; nextOpening: NextOpening | null }

export interface SpecialDay {
  date: IsoDate
  kinds: CalendarDayKind[]
  isException: boolean
  intervals: TimeInterval[]
}

export const UNKNOWN_OPENING_HOURS: OpeningHours = {
  version: OPENING_HOURS_VERSION,
  mode: 'unknown',
  seasons: [],
  dayTypes: {},
  exceptions: [],
  notesI18n: {},
  verifiedAt: null,
  sourceUrl: null,
}

const EMPTY_CALENDAR: CalendarIndex = new Map()
const ALL_YEAR = { from: '01-01', to: '12-31' } as const
const MAX_RANGE_DAYS = 62

export function parseClock(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return (hours ?? 0) * 60 + (minutes ?? 0)
}

export function formatClock(minutes: number): string {
  const normalized = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(normalized / 60)
  return `${String(hours).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`
}

function minutesAfter(start: number, time: string): number {
  const value = parseClock(time)
  return value > start ? value : value + MINUTES_PER_DAY
}

export function slotToInterval(slot: OpeningSlot): TimeInterval {
  const start = parseClock(slot.open)
  const end = minutesAfter(start, slot.close)
  return slot.lastEntry
    ? { start, end, lastEntry: minutesAfter(start, slot.lastEntry) }
    : { start, end }
}

export function monthDayInRange(monthDay: string, from: string, to: string): boolean {
  return from <= to ? monthDay >= from && monthDay <= to : monthDay >= from || monthDay <= to
}

export function buildCalendarIndex(days: readonly CalendarDay[]): CalendarIndex {
  const index = new Map<IsoDate, CalendarDayKind[]>()
  for (const day of days) index.set(day.date, [...(index.get(day.date) ?? []), day.kind])
  return index
}

export function dayKeyOf(date: IsoDate): DayKey {
  return DAY_KEYS[weekdayOf(date)]!
}

function seasonFor(hours: OpeningHours, date: IsoDate): OpeningSeason | null {
  return (
    hours.seasons.find((season) => monthDayInRange(date.slice(5), season.from, season.to)) ?? null
  )
}

function weeklySlotsFor(hours: OpeningHours, date: IsoDate, day: DayKey): readonly OpeningSlot[] {
  return seasonFor(hours, date)?.weekly[day] ?? []
}

function applyDayRule(hours: OpeningHours, date: IsoDate, rule: DayRule): readonly OpeningSlot[] {
  if (rule === 'closed') return []
  if (rule === 'as_fri') return weeklySlotsFor(hours, date, 'fri')
  if (rule === 'as_sat') return weeklySlotsFor(hours, date, 'sat')
  return rule
}

function dayRuleFor(hours: OpeningHours, kinds: readonly CalendarDayKind[]): DayRule | null {
  const kind = CALENDAR_DAY_KINDS.find(
    (candidate) =>
      kinds.includes(candidate) &&
      hours.dayTypes[DAY_TYPE_BY_CALENDAR_KIND[candidate]] !== undefined
  )
  return kind ? (hours.dayTypes[DAY_TYPE_BY_CALENDAR_KIND[kind]] ?? null) : null
}

function exceptionFor(hours: OpeningHours, date: IsoDate): OpeningException | null {
  return (
    hours.exceptions.find((exception) => date >= exception.from && date <= exception.to) ?? null
  )
}

export function resolveSlots(
  hours: OpeningHours,
  date: IsoDate,
  calendar: CalendarIndex = EMPTY_CALENDAR
): readonly OpeningSlot[] {
  if (hours.mode !== 'regular') return []
  const exception = exceptionFor(hours, date)
  if (exception) return exception.slots === 'closed' ? [] : exception.slots
  const rule = dayRuleFor(hours, calendar.get(date) ?? [])
  if (rule !== null) return applyDayRule(hours, date, rule)
  return weeklySlotsFor(hours, date, dayKeyOf(date))
}

function publicIntervals(slots: readonly OpeningSlot[]): TimeInterval[] {
  return slots
    .filter((slot) => slot.audience === 'public')
    .map(slotToInterval)
    .sort((first, second) => first.start - second.start)
}

export function intervalsOn(
  source: HoursSource | null,
  date: IsoDate,
  calendar: CalendarIndex = EMPTY_CALENDAR
): readonly TimeInterval[] | undefined {
  if (!source) return undefined
  if (source.kind === 'weekly') return source.weekly[weekdayOf(date)]
  const { mode } = source.openingHours
  if (mode === 'unknown' || mode === 'by_appointment') return undefined
  if (mode === 'temporarily_closed') return []
  return publicIntervals(resolveSlots(source.openingHours, date, calendar))
}

const entryEnd = (interval: TimeInterval): number => interval.lastEntry ?? interval.end

function activeInterval(
  source: HoursSource,
  moment: ZonedMoment,
  calendar: CalendarIndex
): { interval: TimeInterval; startedPreviousDay: boolean } | null | undefined {
  const today = intervalsOn(source, moment.date, calendar)
  const yesterday = intervalsOn(source, addDays(moment.date, -1), calendar)
  const carried = (yesterday ?? []).find(
    (interval) =>
      entryEnd(interval) > MINUTES_PER_DAY && moment.minutes < entryEnd(interval) - MINUTES_PER_DAY
  )
  if (carried) return { interval: carried, startedPreviousDay: true }
  if (today === undefined) return undefined
  const current = today.find(
    (interval) => moment.minutes >= interval.start && moment.minutes < entryEnd(interval)
  )
  return current ? { interval: current, startedPreviousDay: false } : null
}

export function isOpenForEntryAt(
  source: HoursSource | null,
  moment: ZonedMoment,
  calendar: CalendarIndex = EMPTY_CALENDAR
): boolean | null {
  if (!source) return null
  const active = activeInterval(source, moment, calendar)
  return active === undefined ? null : active !== null
}

export function isAvailableOn(
  source: HoursSource | null,
  date: IsoDate,
  calendar: CalendarIndex = EMPTY_CALENDAR
): boolean {
  const intervals = intervalsOn(source, date, calendar)
  return intervals === undefined || intervals.length > 0
}

export function datesInRange(range: DateRange): IsoDate[] {
  const dates: IsoDate[] = []
  for (
    let date = range.from;
    date <= range.to && dates.length < MAX_RANGE_DAYS;
    date = addDays(date, 1)
  ) {
    dates.push(date)
  }
  return dates
}

function findNextOpening(
  source: HoursSource,
  moment: ZonedMoment,
  calendar: CalendarIndex
): NextOpening | null {
  for (let dayOffset = 0; dayOffset <= STATUS_LOOKAHEAD_DAYS; dayOffset += 1) {
    const date = addDays(moment.date, dayOffset)
    const next = (intervalsOn(source, date, calendar) ?? []).find(
      (interval) => dayOffset > 0 || interval.start > moment.minutes
    )
    if (next) return { date, minutes: next.start, dayOffset }
  }
  return null
}

export function getOpeningStatus(
  source: HoursSource | null,
  moment: ZonedMoment,
  calendar: CalendarIndex = EMPTY_CALENDAR
): OpeningStatus {
  if (!source) return { kind: 'unknown' }
  if (source.kind === 'structured') {
    const { mode } = source.openingHours
    if (mode === 'unknown') return { kind: 'unknown' }
    if (mode === 'by_appointment') return { kind: 'by_appointment' }
    if (mode === 'temporarily_closed') return { kind: 'temporarily_closed' }
  }
  const active = activeInterval(source, moment, calendar)
  if (active === undefined) return { kind: 'unknown' }
  if (active === null)
    return { kind: 'closed', nextOpening: findNextOpening(source, moment, calendar) }
  const { interval, startedPreviousDay } = active
  return {
    kind: 'open',
    closesAt: interval.end % MINUTES_PER_DAY,
    lastEntry: interval.lastEntry === undefined ? null : interval.lastEntry % MINUTES_PER_DAY,
    closesNextDay: !startedPreviousDay && interval.end > MINUTES_PER_DAY,
  }
}

export function displayWeeklyHours(source: HoursSource | null, date: IsoDate): WeeklyHours | null {
  if (!source) return null
  if (source.kind === 'weekly') return source.weekly
  if (source.openingHours.mode !== 'regular') return null
  const season = seasonFor(source.openingHours, date)
  return Object.fromEntries(
    DAY_KEYS.map((day, weekday) => [weekday, publicIntervals(season?.weekly[day] ?? [])])
  ) as WeeklyHours
}

export function upcomingSpecialDays(
  source: HoursSource | null,
  range: DateRange,
  calendar: CalendarIndex = EMPTY_CALENDAR
): SpecialDay[] {
  if (source?.kind !== 'structured' || source.openingHours.mode !== 'regular') return []
  return datesInRange(range).flatMap((date) => {
    const kinds = [...(calendar.get(date) ?? [])]
    const isException = exceptionFor(source.openingHours, date) !== null
    if (kinds.length === 0 && !isException) return []
    return [
      { date, kinds, isException, intervals: [...(intervalsOn(source, date, calendar) ?? [])] },
    ]
  })
}

export function opensOnWeekends(hours: OpeningHours | null | undefined): boolean {
  if (!hours || hours.mode !== 'regular') return false
  return hours.seasons.some((season) =>
    (['fri', 'sat'] as const).some((day) =>
      (season.weekly[day] ?? []).some((slot) => slot.audience === 'public')
    )
  )
}

export function weeklyToOpeningSlots(intervals: readonly TimeInterval[]): OpeningSlot[] {
  return intervals.map((interval) => ({
    open: formatClock(interval.start),
    close: formatClock(interval.end),
    audience: 'public',
  }))
}

export function allYearOpeningHours(weekly: WeeklySlots): OpeningHours {
  return { ...UNKNOWN_OPENING_HOURS, mode: 'regular', seasons: [{ ...ALL_YEAR, weekly }] }
}

export function weeklyHoursToOpeningHours(weekly: WeeklyHours): OpeningHours {
  return allYearOpeningHours(
    Object.fromEntries(
      DAY_KEYS.flatMap((day, weekday) => {
        const intervals = weekly[weekday as keyof WeeklyHours]
        return intervals === undefined ? [] : [[day, weeklyToOpeningSlots(intervals)]]
      })
    ) as WeeklySlots
  )
}
