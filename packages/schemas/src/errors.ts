export const VALIDATION_ERRORS = {
  required: 'validation.required',
  tooShort: 'validation.tooShort',
  tooLong: 'validation.tooLong',
  invalidEmail: 'validation.invalidEmail',
  invalidUrl: 'validation.invalidUrl',
  invalidPhone: 'validation.invalidPhone',
  mustAccept: 'validation.mustAccept',
  invalidOption: 'validation.invalidOption',
  selectAtLeastOne: 'validation.selectAtLeastOne',
  invalidNumber: 'validation.invalidNumber',
  payloadTooLarge: 'validation.payloadTooLarge',
  invalidTime: 'validation.invalidTime',
  invalidMonthDay: 'validation.invalidMonthDay',
  invalidDate: 'validation.invalidDate',
  invalidDateRange: 'validation.invalidDateRange',
  lastEntryOutsideSlot: 'validation.lastEntryOutsideSlot',
  overlappingSlots: 'validation.overlappingSlots',
  overlappingSeasons: 'validation.overlappingSeasons',
  missingSeasons: 'validation.missingSeasons',
} as const

export type ValidationErrorKey = (typeof VALIDATION_ERRORS)[keyof typeof VALIDATION_ERRORS]
