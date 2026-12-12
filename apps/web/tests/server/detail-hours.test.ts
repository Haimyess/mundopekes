import { describe, expect, it } from 'vitest'
import { UNKNOWN_OPENING_HOURS, type HoursSource, type OpeningHours } from '@mundopekes/core'
import { buildDetailHours } from '../../server/utils/detail-hours'

const aquarium: OpeningHours = {
  ...UNKNOWN_OPENING_HOURS,
  mode: 'regular',
  seasons: [
    {
      from: '01-01',
      to: '12-31',
      weekly: {
        mon: [{ open: '09:00', close: '17:00', lastEntry: '15:00', audience: 'public' }],
        wed: [{ open: '09:00', close: '17:00', audience: 'public' }],
      },
    },
  ],
  dayTypes: { chag: 'closed' },
  notesI18n: { es: 'Reserva obligatoria', en: '' },
  verifiedAt: '2026-12-12',
}

const structured = (openingHours: OpeningHours): HoursSource => ({
  kind: 'structured',
  openingHours,
})

describe('buildDetailHours', () => {
  it('describes the current status, weekly table, notes and verification', () => {
    const hours = buildDetailHours(structured(aquarium), new Date('2026-12-14T08:00:00Z'), [])
    expect(hours).toMatchObject({
      isOpenNow: true,
      today: 1,
      mode: 'regular',
      status: { kind: 'open', closesAt: 1020, lastEntry: 900 },
      notes: { es: 'Reserva obligatoria' },
      verifiedAt: '2026-12-12',
    })
    expect(hours.weekly?.[0]).toEqual([])
    expect(hours.weekly?.[1]).toEqual([{ start: 540, end: 1020, lastEntry: 900 }])
  })

  it('lists holidays in the next week and skips the next opening past them', () => {
    const hours = buildDetailHours(structured(aquarium), new Date('2026-12-14T16:00:00Z'), [
      { date: '2026-12-16', kind: 'chag' },
    ])
    expect(hours.specialDays).toEqual([
      { date: '2026-12-16', kinds: ['chag'], isException: false, intervals: [] },
    ])
    expect(hours.status).toEqual({
      kind: 'closed',
      nextOpening: { date: '2026-12-21', minutes: 540, dayOffset: 7 },
    })
    expect(hours.isOpenNow).toBe(false)
  })

  it('keeps unknown and appointment-only hours without a weekly table', () => {
    const unknown = buildDetailHours(null, new Date('2026-12-14T08:00:00Z'), [])
    expect(unknown).toMatchObject({
      weekly: null,
      isOpenNow: null,
      status: { kind: 'unknown' },
      mode: null,
    })
    const appointment = buildDetailHours(
      structured({ ...UNKNOWN_OPENING_HOURS, mode: 'by_appointment' }),
      new Date('2026-12-14T08:00:00Z'),
      []
    )
    expect(appointment).toMatchObject({ weekly: null, mode: 'by_appointment', isOpenNow: null })
  })

  it('passes Google weekly hours through unchanged', () => {
    const weekly = { 1: [{ start: 0, end: 1440 }] }
    const hours = buildDetailHours({ kind: 'weekly', weekly }, new Date('2026-12-14T08:00:00Z'), [])
    expect(hours.weekly).toEqual(weekly)
    expect(hours.isOpenNow).toBe(true)
    expect(hours.mode).toBeNull()
  })
})
