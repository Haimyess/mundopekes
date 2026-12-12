import {
  addDays,
  buildCalendarIndex,
  displayWeeklyHours,
  getOpeningStatus,
  STATUS_LOOKAHEAD_DAYS,
  toZonedMoment,
  upcomingSpecialDays,
  type CalendarDay,
  type HoursSource,
} from '@mundopekes/core'
import type { DetailHours } from '#shared/types/detail'

export function buildDetailHours(
  source: HoursSource | null,
  now: Date,
  calendarDays: readonly CalendarDay[]
): DetailHours {
  const moment = toZonedMoment(now)
  const calendar = buildCalendarIndex(calendarDays)
  const status = getOpeningStatus(source, moment, calendar)
  const openingHours = source?.kind === 'structured' ? source.openingHours : null
  const notes = Object.fromEntries(
    Object.entries(openingHours?.notesI18n ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0
    )
  )
  return {
    weekly: displayWeeklyHours(source, moment.date),
    isOpenNow: status.kind === 'open' ? true : status.kind === 'closed' ? false : null,
    today: moment.weekday,
    status,
    mode: openingHours?.mode ?? null,
    specialDays: upcomingSpecialDays(
      source,
      { from: moment.date, to: addDays(moment.date, STATUS_LOOKAHEAD_DAYS) },
      calendar
    ),
    notes: Object.keys(notes).length > 0 ? notes : null,
    verifiedAt: openingHours?.verifiedAt ?? null,
  }
}
