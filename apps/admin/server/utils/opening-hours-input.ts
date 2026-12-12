import type { OpeningHours } from '@mundopekes/core'
import { openingHoursSchema } from '@mundopekes/schemas'

export function parseOpeningHoursInput(value: unknown): OpeningHours {
  const result = openingHoursSchema.safeParse(value)
  if (!result.success) {
    throw createError({
      statusCode: 400,
      message: 'opening_hours inválido',
      data: { issues: result.error.issues.map(({ path, message }) => ({ path, message })) },
    })
  }
  return result.data as OpeningHours
}

export function normalizeOpeningHoursBody(body: Record<string, unknown>): void {
  delete body.open_weekends
  if (body.opening_hours !== undefined)
    body.opening_hours = parseOpeningHoursInput(body.opening_hours)
}
