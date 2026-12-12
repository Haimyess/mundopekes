import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: { value: 'en' },
    t: (key: string, params?: unknown) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}))

vi.mock('~/app/composables/useI18nContent', () => ({
  useI18nContent: () => ({ tc: (text: Record<string, string> | null) => text?.es ?? '' }),
}))

const Hours = (await import('~/app/components/detail/Hours.vue')).default

type HoursProp = InstanceType<typeof Hours>['$props']['hours']

const baseHours = (overrides: Partial<HoursProp> = {}): HoursProp => ({
  weekly: null,
  isOpenNow: null,
  today: 2,
  status: { kind: 'unknown' },
  mode: null,
  specialDays: [],
  notes: null,
  verifiedAt: null,
  ...overrides,
})

const mountHours = (weekly: Record<number, { start: number; end: number }[]> | null, today = 2) =>
  mount(Hours, { props: { hours: baseHours({ weekly, today: today as HoursProp['today'] }) } })

describe('DetailHours', () => {
  it('lists the week from Sunday with today marked as the current date', () => {
    const wrapper = mountHours({ 0: [], 2: [{ start: 540, end: 1020 }] })
    const rows = wrapper.findAll('tbody tr')
    expect(rows.map((row) => row.find('th').text().split(' ')[0])).toEqual([
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ])
    expect(rows[2]!.attributes('aria-current')).toBe('date')
    expect(rows[2]!.find('th').text()).toContain('detail.today')
    expect(wrapper.findAll('[aria-current]')).toHaveLength(1)
  })

  it('describes closed, unknown, split and all-day hours', () => {
    const wrapper = mountHours({
      0: [],
      1: [{ start: 0, end: 1440 }],
      2: [
        { start: 390, end: 780 },
        { start: 960, end: 1200 },
      ],
    })
    const times = wrapper.findAll('td').map((cell) => cell.text())
    expect(times.slice(0, 4)).toEqual([
      'detail.closed',
      'detail.alwaysOpen',
      '06:30–13:00, 16:00–20:00',
      'detail.unknownHours',
    ])
  })

  it('has a table caption for screen readers', () => {
    expect(mountHours({}).find('caption').text()).toBe('detail.hours')
  })

  it('says when no hours were published', () => {
    expect(mountHours(null).find('table').exists()).toBe(false)
    expect(mountHours(null).text()).toBe('detail.unknownHours')
  })

  it('explains appointment-only and temporarily closed places instead of the empty text', () => {
    const appointment = mount(Hours, { props: { hours: baseHours({ mode: 'by_appointment' }) } })
    expect(appointment.text()).toBe('detail.byAppointment')
    const closed = mount(Hours, { props: { hours: baseHours({ mode: 'temporarily_closed' }) } })
    expect(closed.text()).toBe('detail.temporarilyClosed')
  })

  it('lists upcoming special days with their resolved hours', () => {
    const wrapper = mount(Hours, {
      props: {
        hours: baseHours({
          weekly: {},
          specialDays: [
            {
              date: '2027-04-22',
              kinds: ['chag', 'school_vacation'],
              isException: false,
              intervals: [],
            },
            {
              date: '2027-04-23',
              kinds: [],
              isException: true,
              intervals: [{ start: 540, end: 1260 }],
            },
          ],
        }),
      },
    })
    const items = wrapper.findAll('[data-testid="special-days"] li').map((item) => item.text())
    expect(items[0]).toContain('detail.dayKinds.chag · detail.dayKinds.school_vacation')
    expect(items[0]).toContain('detail.closed')
    expect(items[1]).toContain('detail.specialHours')
    expect(items[1]).toContain('09:00–21:00')
  })

  it('shows visitor notes and when the hours were verified', () => {
    const wrapper = mount(Hours, {
      props: {
        hours: baseHours({
          weekly: {},
          notes: { es: 'Reserva obligatoria' },
          verifiedAt: '2026-12-12',
        }),
      },
    })
    expect(wrapper.text()).toContain('Reserva obligatoria')
    expect(wrapper.text()).toContain('detail.verifiedOn')
  })
})
