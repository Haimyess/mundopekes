import { UNKNOWN_OPENING_HOURS } from '@mundopekes/core'
import { describe, expect, it } from 'vitest'
import {
  calendarDaySchema,
  hasKnownOpeningHours,
  openingHoursSchema,
  openingSlotSchema,
  parseOpeningHours,
  resolveOpeningHours,
  VALIDATION_ERRORS,
  wizardScheduleToOpeningHours,
} from '../src'

const messagesOf = (input: unknown): string[] => {
  const result = openingHoursSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

const yearRound = (weekly: Record<string, unknown>) => ({
  mode: 'regular',
  seasons: [{ from: '01-01', to: '12-31', weekly }],
})

describe('openingSlotSchema', () => {
  it('defaults the audience to public', () => {
    expect(openingSlotSchema.parse({ open: '09:00', close: '17:00' })).toEqual({
      open: '09:00',
      close: '17:00',
      audience: 'public',
    })
  })

  it('accepts overnight and full-day slots', () => {
    expect(openingSlotSchema.safeParse({ open: '10:00', close: '03:00' }).success).toBe(true)
    expect(openingSlotSchema.safeParse({ open: '00:00', close: '00:00' }).success).toBe(true)
  })

  it('rejects malformed times', () => {
    const result = openingSlotSchema.safeParse({ open: '9:00', close: '24:00' })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      VALIDATION_ERRORS.invalidTime,
      VALIDATION_ERRORS.invalidTime,
    ])
  })

  it('accepts a last entry inside the slot, also after midnight', () => {
    expect(
      openingSlotSchema.safeParse({ open: '09:00', close: '17:00', lastEntry: '15:00' }).success
    ).toBe(true)
    expect(
      openingSlotSchema.safeParse({ open: '20:00', close: '03:00', lastEntry: '01:00' }).success
    ).toBe(true)
  })

  it('rejects a last entry outside the slot', () => {
    const result = openingSlotSchema.safeParse({
      open: '09:00',
      close: '17:00',
      lastEntry: '18:00',
    })
    expect(result.error?.issues[0]).toMatchObject({
      path: ['lastEntry'],
      message: VALIDATION_ERRORS.lastEntryOutsideSlot,
    })
  })
})

describe('openingHoursSchema', () => {
  it('fills defaults for a minimal unknown schedule', () => {
    expect(openingHoursSchema.parse({ mode: 'unknown' })).toEqual(UNKNOWN_OPENING_HOURS)
  })

  it('requires a season in regular mode', () => {
    expect(messagesOf({ mode: 'regular' })).toContain(VALIDATION_ERRORS.missingSeasons)
  })

  it('rejects overlapping seasons, including ones that wrap the year', () => {
    expect(
      messagesOf({
        mode: 'regular',
        seasons: [
          { from: '11-01', to: '02-28', weekly: {} },
          { from: '02-01', to: '10-31', weekly: {} },
        ],
      })
    ).toContain(VALIDATION_ERRORS.overlappingSeasons)
  })

  it('accepts complementary seasons that wrap the year', () => {
    expect(
      messagesOf({
        mode: 'regular',
        seasons: [
          { from: '11-01', to: '02-29', weekly: {} },
          { from: '03-01', to: '10-31', weekly: {} },
        ],
      })
    ).toEqual([])
  })

  it('rejects impossible month-days and dates', () => {
    expect(
      messagesOf({ mode: 'regular', seasons: [{ from: '02-30', to: '03-01', weekly: {} }] })
    ).toContain(VALIDATION_ERRORS.invalidMonthDay)
    expect(
      messagesOf({
        mode: 'unknown',
        exceptions: [{ from: '2027-02-30', to: '2027-03-01', slots: 'closed' }],
      })
    ).toContain(VALIDATION_ERRORS.invalidDate)
  })

  it('rejects overlapping slots, including across midnight', () => {
    expect(
      messagesOf(
        yearRound({
          sun: [
            { open: '09:00', close: '13:00' },
            { open: '12:00', close: '18:00' },
          ],
        })
      )
    ).toContain(VALIDATION_ERRORS.overlappingSlots)
    expect(
      messagesOf(
        yearRound({
          sun: [
            { open: '20:00', close: '03:00' },
            { open: '02:00', close: '05:00' },
          ],
        })
      )
    ).toContain(VALIDATION_ERRORS.overlappingSlots)
  })

  it('rejects an exception that ends before it starts', () => {
    expect(
      messagesOf({
        mode: 'unknown',
        exceptions: [{ from: '2027-04-24', to: '2027-04-23', slots: 'closed' }],
      })
    ).toContain(VALIDATION_ERRORS.invalidDateRange)
  })

  it('keeps notes only for content locales and validates the source URL', () => {
    expect(messagesOf({ mode: 'unknown', notesI18n: { fr: 'Bonjour' } })).toContain(
      VALIDATION_ERRORS.invalidOption
    )
    expect(messagesOf({ mode: 'unknown', sourceUrl: 'javascript:alert(1)' })).toContain(
      VALIDATION_ERRORS.invalidUrl
    )
    expect(openingHoursSchema.parse({ mode: 'unknown', sourceUrl: '' }).sourceUrl).toBeNull()
  })
})

describe('parseOpeningHours', () => {
  it('falls back to unknown hours for invalid or legacy values', () => {
    expect(parseOpeningHours(null)).toEqual(UNKNOWN_OPENING_HOURS)
    expect(parseOpeningHours('Dom–Jue 9–17')).toEqual(UNKNOWN_OPENING_HOURS)
    expect(parseOpeningHours({ mode: 'regular' })).toEqual(UNKNOWN_OPENING_HOURS)
    expect(hasKnownOpeningHours({ mode: 'by_appointment' })).toBe(true)
    expect(hasKnownOpeningHours(null)).toBe(false)
  })
})

describe('calendarDaySchema', () => {
  it('accepts known kinds only', () => {
    expect(calendarDaySchema.safeParse({ date: '2027-04-22', kind: 'chag' }).success).toBe(true)
    expect(calendarDaySchema.safeParse({ date: '2027-04-22', kind: 'birthday' }).success).toBe(
      false
    )
  })
})

describe('wizardScheduleToOpeningHours', () => {
  const closedDay = { open: false, start: '09:00', end: '17:00' }
  const openDay = { open: true, start: '09:00', end: '17:00' }

  it('converts the wizard schedule into a year-round season', () => {
    const hours = wizardScheduleToOpeningHours({
      sunday: openDay,
      monday: closedDay,
      friday: { open: true, start: '09:00', end: '14:00' },
    })
    expect(hours.mode).toBe('regular')
    expect(hours.seasons).toEqual([
      {
        from: '01-01',
        to: '12-31',
        weekly: {
          sun: [{ open: '09:00', close: '17:00', audience: 'public' }],
          mon: [],
          tue: [],
          wed: [],
          thu: [],
          fri: [{ open: '09:00', close: '14:00', audience: 'public' }],
          sat: [],
        },
      },
    ])
  })

  it('returns unknown hours when flagged unknown, empty or malformed', () => {
    expect(wizardScheduleToOpeningHours({ sunday: openDay }, { hoursUnknown: true })).toEqual(
      UNKNOWN_OPENING_HOURS
    )
    expect(wizardScheduleToOpeningHours({ sunday: closedDay })).toEqual(UNKNOWN_OPENING_HOURS)
    expect(
      wizardScheduleToOpeningHours({ sunday: { open: true, start: '', end: '17:00' } })
    ).toEqual(UNKNOWN_OPENING_HOURS)
    expect(wizardScheduleToOpeningHours(null)).toEqual(UNKNOWN_OPENING_HOURS)
  })
})

describe('resolveOpeningHours', () => {
  const legacySchedule = {
    sunday: { open: true, start: '09:00', end: '17:00' },
    monday: { open: false, start: '09:00', end: '17:00' },
    tuesday: { open: false, start: '09:00', end: '17:00' },
    wednesday: { open: false, start: '09:00', end: '17:00' },
    thursday: { open: false, start: '09:00', end: '17:00' },
    friday: { open: false, start: '09:00', end: '17:00' },
    saturday: { open: false, start: '09:00', end: '17:00' },
  }

  it('prefers known structured hours over legacy metadata', () => {
    const result = resolveOpeningHours(
      { version: 1, mode: 'by_appointment' },
      { schedule_structured: legacySchedule }
    )
    expect(result.mode).toBe('by_appointment')
  })

  it('falls back to the legacy wizard schedule', () => {
    const result = resolveOpeningHours(null, { schedule_structured: legacySchedule })
    expect(result.mode).toBe('regular')
    expect(result.seasons[0]?.weekly.sun).toEqual([
      { open: '09:00', close: '17:00', audience: 'public' },
    ])
  })

  it('stays unknown when the legacy schedule is flagged as unknown', () => {
    const result = resolveOpeningHours(null, {
      schedule_structured: legacySchedule,
      hours_unknown: true,
    })
    expect(result.mode).toBe('unknown')
  })

  it('stays unknown without any source', () => {
    expect(resolveOpeningHours(undefined, null).mode).toBe('unknown')
  })
})
