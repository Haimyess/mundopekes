<script setup lang="ts">
import {
  formatMinutes,
  WEEKDAYS,
  type SpecialDay,
  type TimeInterval,
  type Weekday,
} from '@mundopekes/core'
import type { DetailHours } from '#shared/types/detail'

interface Props {
  hours: DetailHours
}

const props = defineProps<Props>()

const SUNDAY_REFERENCE = Date.UTC(2026, 0, 4)
const MS_PER_DAY = 86_400_000
const FULL_DAY_MINUTES = 1440

const { t, locale } = useI18n()
const { tc } = useI18nContent()

const dayName = (weekday: Weekday) =>
  new Intl.DateTimeFormat(locale.value, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(SUNDAY_REFERENCE + weekday * MS_PER_DAY)
  )

function describeIntervals(intervals: readonly TimeInterval[] | undefined): string {
  if (intervals === undefined) return t('detail.unknownHours')
  if (intervals.length === 0) return t('detail.closed')
  if (
    intervals.length === 1 &&
    intervals[0]!.start === 0 &&
    intervals[0]!.end >= FULL_DAY_MINUTES
  ) {
    return t('detail.alwaysOpen')
  }
  return intervals
    .map(({ start, end }) => `${formatMinutes(start)}–${formatMinutes(end)}`)
    .join(', ')
}

function describeDay(weekday: Weekday): string {
  return describeIntervals(props.hours.weekly?.[weekday])
}

const shortDateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
      timeZone: 'UTC',
    })
)

const longDateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
)

const toUtcDate = (date: string) => new Date(`${date}T00:00:00Z`)

function describeSpecialDayKind(day: SpecialDay): string {
  if (day.isException) return t('detail.specialHours')
  return day.kinds.map((kind) => t(`detail.dayKinds.${kind}`)).join(' · ')
}

const specialDays = computed(() =>
  (props.hours.specialDays ?? []).map((day) => ({
    date: day.date,
    dateLabel: shortDateFormatter.value.format(toUtcDate(day.date)),
    kindLabel: describeSpecialDayKind(day),
    description: describeIntervals(day.intervals),
  }))
)

const modeNotice = computed(() => {
  if (props.hours.mode === 'by_appointment') return t('detail.byAppointment')
  if (props.hours.mode === 'temporarily_closed') return t('detail.temporarilyClosed')
  return null
})

const notes = computed(() => tc(props.hours.notes ?? null))

const verifiedLabel = computed(() =>
  props.hours.verifiedAt
    ? t('detail.verifiedOn', {
        date: longDateFormatter.value.format(toUtcDate(props.hours.verifiedAt)),
      })
    : null
)

const rows = computed(() =>
  (Object.values(WEEKDAYS) as Weekday[]).map((weekday) => ({
    weekday,
    name: dayName(weekday),
    description: describeDay(weekday),
    isToday: weekday === props.hours.today,
  }))
)
</script>

<template>
  <div class="detail-hours-block">
    <p
      v-if="modeNotice"
      class="detail-hours__notice"
      :class="{ 'detail-hours__notice--closed': hours.mode === 'temporarily_closed' }"
    >
      {{ modeNotice }}
    </p>
    <table v-if="hours.weekly" class="detail-hours">
      <caption class="detail-hours__caption">
        {{
          t('detail.hours')
        }}
      </caption>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.weekday"
          class="detail-hours__row"
          :class="{ 'detail-hours__row--today': row.isToday }"
          :aria-current="row.isToday ? 'date' : undefined"
        >
          <th scope="row" class="detail-hours__day">
            {{ row.name }}
            <span v-if="row.isToday" class="detail-hours__today">{{ t('detail.today') }}</span>
          </th>
          <td class="detail-hours__time">
            <bdi>{{ row.description }}</bdi>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else-if="!modeNotice" class="detail-hours__empty">{{ t('detail.unknownHours') }}</p>
    <section v-if="specialDays.length" class="detail-hours__special" data-testid="special-days">
      <h3 class="detail-hours__subtitle">{{ t('detail.specialDays') }}</h3>
      <ul class="detail-hours__special-list">
        <li v-for="day in specialDays" :key="day.date" class="detail-hours__special-item">
          <span class="detail-hours__special-date">{{ day.dateLabel }} · {{ day.kindLabel }}</span>
          <bdi class="detail-hours__time">{{ day.description }}</bdi>
        </li>
      </ul>
    </section>
    <p v-if="notes" class="detail-hours__note">{{ notes }}</p>
    <p v-if="verifiedLabel" class="detail-hours__verified">{{ verifiedLabel }}</p>
  </div>
</template>

<style scoped>
.detail-hours {
  inline-size: 100%;
  border-collapse: collapse;
  font-size: var(--mp-fs-body-sm);
}

.detail-hours__caption {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.detail-hours__row {
  border-block-end: 1px solid var(--mp-border-soft);
}

.detail-hours__day,
.detail-hours__time {
  padding-block: 8px;
  text-align: start;
  font-weight: var(--mp-fw-regular);
}

.detail-hours__time {
  text-align: end;
  color: var(--mp-text-2);
}

.detail-hours__row--today .detail-hours__day,
.detail-hours__row--today .detail-hours__time {
  color: var(--mp-ink);
  font-weight: var(--mp-fw-bold);
}

.detail-hours__today {
  margin-inline-start: 6px;
  padding: 1px 8px;
  border-radius: var(--mp-r-pill);
  background: var(--mp-ink);
  color: var(--mp-surface);
  font-size: var(--mp-fs-label-sm);
}

.detail-hours-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detail-hours__empty,
.detail-hours__note,
.detail-hours__verified {
  margin: 0;
  color: var(--mp-text-2);
}

.detail-hours__verified {
  font-size: var(--mp-fs-label-sm);
}

.detail-hours__notice {
  margin: 0;
  color: var(--mp-ink);
  font-weight: var(--mp-fw-bold);
}

.detail-hours__notice--closed {
  color: var(--mp-text-2);
}

.detail-hours__subtitle {
  margin: 0 0 4px;
  color: var(--mp-ink);
  font-size: var(--mp-fs-body-sm);
  font-weight: var(--mp-fw-bold);
}

.detail-hours__special-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.detail-hours__special-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: var(--mp-fs-body-sm);
}

.detail-hours__special-date {
  color: var(--mp-ink);
}
</style>
