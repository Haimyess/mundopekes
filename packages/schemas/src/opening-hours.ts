import {
  CALENDAR_DAY_KINDS,
  DAY_KEYS,
  DAY_RULE_PRESETS,
  isIsoDate,
  monthDayInRange,
  OPENING_HOURS_MODES,
  OPENING_HOURS_VERSION,
  parseClock,
  SLOT_AUDIENCES,
  slotToInterval,
  UNKNOWN_OPENING_HOURS,
  type DayKey,
  type OpeningHours,
  type OpeningSlot,
} from '@mundopekes/core'
import { isContentLocale } from '@mundopekes/i18n'
import { SCHEDULE_DAYS, type Json, type WizardSchedule } from '@mundopekes/types'
import { z } from 'zod'
import { VALIDATION_ERRORS } from './errors'
import { optionalHttpUrl } from './fields'

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const MONTH_DAY_PATTERN = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const
const MINUTES_PER_DAY = 1440

export const OPENING_HOURS_LIMITS = {
  noteMaxLength: 500,
  sourceUrlMaxLength: 2048,
  maxSeasons: 12,
  maxSlotsPerDay: 6,
  maxExceptions: 60,
} as const

const isRealMonthDay = (value: string): boolean => {
  const [month = 1, day = 0] = value.split('-').map(Number)
  return day <= (DAYS_IN_MONTH[month - 1] ?? 0)
}

const MONTH_DAYS_OF_YEAR: readonly string[] = DAYS_IN_MONTH.flatMap((days, monthIndex) =>
  Array.from(
    { length: days },
    (_, dayIndex) =>
      `${String(monthIndex + 1).padStart(2, '0')}-${String(dayIndex + 1).padStart(2, '0')}`
  )
)

export const clockSchema = z.string().regex(TIME_PATTERN, { error: VALIDATION_ERRORS.invalidTime })

export const monthDaySchema = z
  .string()
  .regex(MONTH_DAY_PATTERN, { error: VALIDATION_ERRORS.invalidMonthDay })
  .refine(isRealMonthDay, { error: VALIDATION_ERRORS.invalidMonthDay })

export const isoDateSchema = z.string().refine(isIsoDate, { error: VALIDATION_ERRORS.invalidDate })

export const openingSlotSchema = z
  .object({
    open: clockSchema,
    close: clockSchema,
    lastEntry: clockSchema.optional(),
    audience: z.enum(SLOT_AUDIENCES).default('public'),
  })
  .superRefine((slot, context) => {
    if (!slot.lastEntry) return
    const { start, end, lastEntry = start } = slotToInterval(slot)
    if (lastEntry <= start || lastEntry > end) {
      context.addIssue({
        code: 'custom',
        path: ['lastEntry'],
        message: VALIDATION_ERRORS.lastEntryOutsideSlot,
      })
    }
  })

const slotsOverlap = (slots: readonly z.output<typeof openingSlotSchema>[]): boolean => {
  const intervals = slots
    .flatMap((slot) => {
      const { start, end } = slotToInterval(slot)
      return end > MINUTES_PER_DAY
        ? [
            [start, MINUTES_PER_DAY],
            [0, end - MINUTES_PER_DAY],
          ]
        : [[start, end]]
    })
    .sort((first, second) => first[0]! - second[0]!)
  return intervals.some((interval, index) => index > 0 && interval[0]! < intervals[index - 1]![1]!)
}

export const openingSlotListSchema = z
  .array(openingSlotSchema)
  .max(OPENING_HOURS_LIMITS.maxSlotsPerDay, { error: VALIDATION_ERRORS.tooLong })
  .superRefine((slots, context) => {
    if (slotsOverlap(slots)) {
      context.addIssue({ code: 'custom', message: VALIDATION_ERRORS.overlappingSlots })
    }
  })

const weeklyShape = Object.fromEntries(
  DAY_KEYS.map((day) => [day, openingSlotListSchema.optional()])
) as Record<DayKey, z.ZodOptional<typeof openingSlotListSchema>>

export const openingSeasonSchema = z.object({
  from: monthDaySchema,
  to: monthDaySchema,
  weekly: z.object(weeklyShape),
})

export const dayRuleSchema = z.union([z.enum(DAY_RULE_PRESETS), openingSlotListSchema])

export const openingExceptionSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    slots: z.union([z.literal('closed'), openingSlotListSchema]),
  })
  .refine((exception) => exception.from <= exception.to, {
    path: ['to'],
    error: VALIDATION_ERRORS.invalidDateRange,
  })

const seasonsOverlap = (seasons: readonly { from: string; to: string }[]): boolean =>
  MONTH_DAYS_OF_YEAR.some(
    (monthDay) =>
      seasons.filter((season) => monthDayInRange(monthDay, season.from, season.to)).length > 1
  )

export const openingHoursSchema = z
  .object({
    version: z.literal(OPENING_HOURS_VERSION).default(OPENING_HOURS_VERSION),
    mode: z.enum(OPENING_HOURS_MODES, { error: VALIDATION_ERRORS.invalidOption }),
    seasons: z
      .array(openingSeasonSchema)
      .max(OPENING_HOURS_LIMITS.maxSeasons, { error: VALIDATION_ERRORS.tooLong })
      .default([]),
    dayTypes: z
      .object({
        chag: dayRuleSchema.optional(),
        erevChag: dayRuleSchema.optional(),
        cholHamoed: dayRuleSchema.optional(),
        schoolVacation: dayRuleSchema.optional(),
      })
      .default({}),
    exceptions: z
      .array(openingExceptionSchema)
      .max(OPENING_HOURS_LIMITS.maxExceptions, { error: VALIDATION_ERRORS.tooLong })
      .default([]),
    notesI18n: z
      .record(
        z.string(),
        z
          .string()
          .trim()
          .max(OPENING_HOURS_LIMITS.noteMaxLength, { error: VALIDATION_ERRORS.tooLong })
      )
      .refine((notes) => Object.keys(notes).every(isContentLocale), {
        error: VALIDATION_ERRORS.invalidOption,
      })
      .default({}),
    verifiedAt: isoDateSchema.nullable().default(null),
    sourceUrl: optionalHttpUrl(OPENING_HOURS_LIMITS.sourceUrlMaxLength)
      .nullable()
      .transform((value) => value ?? null)
      .default(null),
  })
  .superRefine((hours, context) => {
    if (hours.mode === 'regular' && hours.seasons.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['seasons'],
        message: VALIDATION_ERRORS.missingSeasons,
      })
    }
    if (seasonsOverlap(hours.seasons)) {
      context.addIssue({
        code: 'custom',
        path: ['seasons'],
        message: VALIDATION_ERRORS.overlappingSeasons,
      })
    }
  })

export type OpeningHoursInput = z.input<typeof openingHoursSchema>

export function parseOpeningHours(value: unknown): OpeningHours {
  const result = openingHoursSchema.safeParse(value)
  return result.success ? (result.data as OpeningHours) : UNKNOWN_OPENING_HOURS
}

export function hasKnownOpeningHours(value: unknown): boolean {
  return parseOpeningHours(value).mode !== 'unknown'
}

export const calendarDaySchema = z.object({
  date: isoDateSchema,
  kind: z.enum(CALENDAR_DAY_KINDS),
})

const isUsableWizardDay = (day: WizardSchedule[keyof WizardSchedule] | undefined): boolean =>
  !!day?.open &&
  TIME_PATTERN.test(day.start) &&
  TIME_PATTERN.test(day.end) &&
  parseClock(day.start) !== parseClock(day.end)

export function wizardScheduleToOpeningHours(
  schedule: Partial<WizardSchedule> | null | undefined,
  options: { hoursUnknown?: boolean } = {}
): OpeningHours {
  if (!schedule || options.hoursUnknown) return UNKNOWN_OPENING_HOURS
  const weekly: Record<string, OpeningSlot[]> = Object.fromEntries(
    SCHEDULE_DAYS.map((wizardDay, index) => {
      const day = schedule[wizardDay]
      const slots: OpeningSlot[] =
        day && isUsableWizardDay(day)
          ? [{ open: day.start, close: day.end, audience: 'public' }]
          : []
      return [DAY_KEYS[index], slots]
    })
  )
  const hasAnySlot = Object.values(weekly).some((slots) => slots.length > 0)
  if (!hasAnySlot) return UNKNOWN_OPENING_HOURS
  return parseOpeningHours({
    mode: 'regular',
    seasons: [{ from: '01-01', to: '12-31', weekly }],
  })
}

export interface LegacyScheduleMetadata {
  schedule_structured?: unknown
  hours_unknown?: unknown
}

export function resolveOpeningHours(
  openingHours: unknown,
  metadata: LegacyScheduleMetadata | null | undefined
): OpeningHours {
  const structured = parseOpeningHours(openingHours)
  if (structured.mode !== 'unknown') return structured
  const legacy = metadata?.schedule_structured
  if (!legacy || typeof legacy !== 'object') return structured
  return wizardScheduleToOpeningHours(legacy as Partial<WizardSchedule>, {
    hoursUnknown: metadata?.hours_unknown === true,
  })
}

export function openingHoursToJson(value: OpeningHours): Json {
  return value as unknown as Json
}
