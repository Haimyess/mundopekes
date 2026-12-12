import { describe, expect, it } from 'vitest'
import {
  buildCalendarIndex,
  displayWeeklyHours,
  getOpeningStatus,
  intervalsOn,
  isAvailableOn,
  isOpenForEntryAt,
  opensOnWeekends,
  resolveSlots,
  slotToInterval,
  toZonedMoment,
  UNKNOWN_OPENING_HOURS,
  upcomingSpecialDays,
  weeklyHoursToOpeningHours,
  type HoursSource,
  type OpeningHours,
  type OpeningSlot,
  type WeeklySlots,
} from '../src'

const slot = (open: string, close: string, extra: Partial<OpeningSlot> = {}): OpeningSlot => ({
  open,
  close,
  audience: 'public',
  ...extra,
})

const hours = (overrides: Partial<OpeningHours>): OpeningHours => ({
  ...UNKNOWN_OPENING_HOURS,
  mode: 'regular',
  ...overrides,
})

const everyDay = (slots: readonly OpeningSlot[]): WeeklySlots => ({
  sun: slots,
  mon: slots,
  tue: slots,
  wed: slots,
  thu: slots,
  fri: slots,
  sat: slots,
})

const structured = (openingHours: OpeningHours): HoursSource => ({
  kind: 'structured',
  openingHours,
})

const at = (iso: string) => toZonedMoment(new Date(iso))

const utopia = hours({
  seasons: [
    {
      from: '11-01',
      to: '02-28',
      weekly: {
        sun: [slot('08:30', '17:00', { lastEntry: '15:30' })],
        fri: [slot('08:30', '15:00', { lastEntry: '13:30' })],
        sat: [slot('08:30', '18:00', { lastEntry: '16:30' })],
      },
    },
    {
      from: '03-01',
      to: '10-31',
      weekly: { sun: [slot('08:30', '18:00')], sat: [slot('08:30', '19:00')] },
    },
  ],
  dayTypes: { erevChag: 'as_fri', chag: 'as_sat' },
})

const bowling = hours({
  seasons: [{ from: '01-01', to: '12-31', weekly: everyDay([slot('10:00', '03:00')]) }],
})

const kiftzuba = hours({
  seasons: [
    {
      from: '01-01',
      to: '12-31',
      weekly: {
        mon: [slot('09:00', '16:00', { audience: 'groups_only' })],
        fri: [slot('10:00', '16:00')],
        sat: [slot('10:00', '17:00')],
      },
    },
  ],
  dayTypes: { schoolVacation: 'as_sat', erevChag: [slot('10:00', '14:00')] },
})

const aquarium = hours({
  seasons: [
    {
      from: '01-01',
      to: '12-31',
      weekly: everyDay([slot('09:00', '17:00', { lastEntry: '15:00' })]),
    },
  ],
  exceptions: [{ from: '2027-04-23', to: '2027-04-24', slots: [slot('09:00', '21:00')] }],
  dayTypes: { chag: 'closed' },
})

const calendar = buildCalendarIndex([
  { date: '2027-04-21', kind: 'erev_chag' },
  { date: '2027-04-21', kind: 'school_vacation' },
  { date: '2027-04-22', kind: 'chag' },
  { date: '2027-04-26', kind: 'chol_hamoed' },
  { date: '2027-04-26', kind: 'school_vacation' },
])

describe('slotToInterval', () => {
  it('converts clock times to minutes and extends overnight slots', () => {
    expect(slotToInterval(slot('09:00', '17:00'))).toEqual({ start: 540, end: 1020 })
    expect(slotToInterval(slot('20:00', '03:00', { lastEntry: '01:00' }))).toEqual({
      start: 1200,
      end: 1620,
      lastEntry: 1500,
    })
  })

  it('treats equal opening and closing times as a full day', () => {
    expect(slotToInterval(slot('00:00', '00:00'))).toEqual({ start: 0, end: 1440 })
  })
})

describe('resolveSlots', () => {
  it('picks the season that wraps the year', () => {
    expect(resolveSlots(utopia, '2027-01-10')[0]?.close).toBe('17:00')
    expect(resolveSlots(utopia, '2027-05-09')[0]?.close).toBe('18:00')
  })

  it('applies holiday rules by priority and falls back to lower ones', () => {
    expect(resolveSlots(utopia, '2027-04-22', calendar)[0]?.close).toBe('19:00')
    expect(resolveSlots(kiftzuba, '2027-04-21', calendar)[0]?.close).toBe('14:00')
    expect(resolveSlots(kiftzuba, '2027-04-26', calendar)[0]?.close).toBe('17:00')
  })

  it('lets exceptions win over holidays and seasons', () => {
    expect(resolveSlots(aquarium, '2027-04-24', calendar)[0]?.close).toBe('21:00')
  })
})

describe('intervalsOn', () => {
  it('returns undefined when the hours are unknown or by appointment', () => {
    expect(intervalsOn(structured(UNKNOWN_OPENING_HOURS), '2027-01-10')).toBeUndefined()
    expect(intervalsOn(structured(hours({ mode: 'by_appointment' })), '2027-01-10')).toBeUndefined()
    expect(intervalsOn(null, '2027-01-10')).toBeUndefined()
  })

  it('returns no intervals when temporarily closed or outside the seasons', () => {
    expect(intervalsOn(structured(hours({ mode: 'temporarily_closed' })), '2027-01-10')).toEqual([])
    expect(intervalsOn(structured(utopia), '2027-05-10')).toEqual([])
  })

  it('ignores group-only slots', () => {
    expect(intervalsOn(structured(kiftzuba), '2026-12-14')).toEqual([])
  })

  it('reads weekly sources by weekday', () => {
    expect(intervalsOn({ kind: 'weekly', weekly: { 1: [] } }, '2026-12-14')).toEqual([])
    expect(intervalsOn({ kind: 'weekly', weekly: {} }, '2026-12-14')).toBeUndefined()
  })
})

describe('isOpenForEntryAt', () => {
  it('respects the last entry time', () => {
    expect(isOpenForEntryAt(structured(aquarium), at('2026-12-14T12:59:00Z'))).toBe(true)
    expect(isOpenForEntryAt(structured(aquarium), at('2026-12-14T13:00:00Z'))).toBe(false)
  })

  it('handles slots that cross midnight', () => {
    expect(isOpenForEntryAt(structured(bowling), at('2026-12-14T00:30:00Z'))).toBe(true)
    expect(isOpenForEntryAt(structured(bowling), at('2026-12-14T01:00:00Z'))).toBe(false)
    expect(isOpenForEntryAt(structured(bowling), at('2026-12-14T21:00:00Z'))).toBe(true)
  })

  it('opens group-only places to the public during school vacations', () => {
    const vacation = buildCalendarIndex([{ date: '2026-12-14', kind: 'school_vacation' }])
    expect(isOpenForEntryAt(structured(kiftzuba), at('2026-12-14T09:00:00Z'))).toBe(false)
    expect(isOpenForEntryAt(structured(kiftzuba), at('2026-12-14T09:00:00Z'), vacation)).toBe(true)
  })

  it('returns null when the hours are unknown', () => {
    expect(
      isOpenForEntryAt(structured(UNKNOWN_OPENING_HOURS), at('2026-12-14T09:00:00Z'))
    ).toBeNull()
  })
})

describe('isAvailableOn', () => {
  it('keeps unknown days and drops closed holidays', () => {
    expect(isAvailableOn(structured(UNKNOWN_OPENING_HOURS), '2027-04-22', calendar)).toBe(true)
    expect(isAvailableOn(structured(aquarium), '2027-04-22', calendar)).toBe(false)
    expect(isAvailableOn(structured(aquarium), '2027-04-23', calendar)).toBe(true)
  })
})

describe('getOpeningStatus', () => {
  it('reports non-regular modes directly', () => {
    const moment = at('2026-12-14T09:00:00Z')
    expect(getOpeningStatus(structured(hours({ mode: 'by_appointment' })), moment).kind).toBe(
      'by_appointment'
    )
    expect(getOpeningStatus(structured(hours({ mode: 'temporarily_closed' })), moment).kind).toBe(
      'temporarily_closed'
    )
    expect(getOpeningStatus(null, moment).kind).toBe('unknown')
  })

  it('reports closing and last entry times while open', () => {
    expect(getOpeningStatus(structured(aquarium), at('2026-12-14T08:00:00Z'))).toEqual({
      kind: 'open',
      closesAt: 1020,
      lastEntry: 900,
      closesNextDay: false,
    })
  })

  it('marks overnight slots that close the next day', () => {
    expect(getOpeningStatus(structured(bowling), at('2026-12-14T20:00:00Z'))).toMatchObject({
      kind: 'open',
      closesAt: 180,
      closesNextDay: true,
    })
    expect(getOpeningStatus(structured(bowling), at('2026-12-13T23:00:00Z'))).toMatchObject({
      kind: 'open',
      closesNextDay: false,
    })
  })

  it('finds the next opening today or on a later day', () => {
    expect(getOpeningStatus(structured(aquarium), at('2026-12-14T05:00:00Z'))).toEqual({
      kind: 'closed',
      nextOpening: { date: '2026-12-14', minutes: 540, dayOffset: 0 },
    })
    expect(getOpeningStatus(structured(aquarium), at('2027-04-22T08:00:00Z'), calendar)).toEqual({
      kind: 'closed',
      nextOpening: { date: '2027-04-23', minutes: 540, dayOffset: 1 },
    })
  })

  it('works with weekly sources and unknown days', () => {
    const weekly: HoursSource = { kind: 'weekly', weekly: { 1: [{ start: 540, end: 1020 }] } }
    expect(getOpeningStatus(weekly, at('2026-12-14T08:00:00Z')).kind).toBe('open')
    expect(getOpeningStatus(weekly, at('2026-12-15T08:00:00Z')).kind).toBe('unknown')
  })
})

describe('displayWeeklyHours', () => {
  it('shows the season that covers the date with closed days as empty', () => {
    const weekly = displayWeeklyHours(structured(utopia), '2026-12-14')
    expect(weekly?.[0]).toEqual([{ start: 510, end: 1020, lastEntry: 930 }])
    expect(weekly?.[1]).toEqual([])
  })

  it('returns nothing for non-regular schedules', () => {
    expect(displayWeeklyHours(structured(UNKNOWN_OPENING_HOURS), '2026-12-14')).toBeNull()
  })
})

describe('upcomingSpecialDays', () => {
  it('lists holidays and exceptions with their resolved hours', () => {
    expect(
      upcomingSpecialDays(structured(aquarium), { from: '2027-04-21', to: '2027-04-23' }, calendar)
    ).toEqual([
      {
        date: '2027-04-21',
        kinds: ['erev_chag', 'school_vacation'],
        isException: false,
        intervals: [{ start: 540, end: 1020, lastEntry: 900 }],
      },
      { date: '2027-04-22', kinds: ['chag'], isException: false, intervals: [] },
      { date: '2027-04-23', kinds: [], isException: true, intervals: [{ start: 540, end: 1260 }] },
    ])
  })
})

describe('opensOnWeekends', () => {
  it('is true only for public Friday or Saturday slots', () => {
    expect(opensOnWeekends(kiftzuba)).toBe(true)
    expect(
      opensOnWeekends(
        hours({
          seasons: [{ from: '01-01', to: '12-31', weekly: { mon: [slot('09:00', '10:00')] } }],
        })
      )
    ).toBe(false)
    expect(opensOnWeekends(UNKNOWN_OPENING_HOURS)).toBe(false)
    expect(opensOnWeekends(null)).toBe(false)
  })
})

describe('weeklyHoursToOpeningHours', () => {
  it('turns weekly hours into a year-round season and keeps unknown days out', () => {
    expect(weeklyHoursToOpeningHours({ 5: [{ start: 1200, end: 1560 }], 6: [] })).toEqual({
      ...UNKNOWN_OPENING_HOURS,
      mode: 'regular',
      seasons: [
        {
          from: '01-01',
          to: '12-31',
          weekly: { fri: [{ open: '20:00', close: '02:00', audience: 'public' }], sat: [] },
        },
      ],
    })
  })
})
