<script setup lang="ts">
import {
  DAY_KEYS,
  DAY_RULE_PRESETS,
  DAY_TYPE_KEYS,
  ISRAEL_TIME_ZONE,
  OPENING_HOURS_MODES,
  parseOpeningHoursText,
  todayIn,
  weeklyHoursToOpeningHours,
  type DayKey,
  type DayRule,
  type DayTypeKey,
  type OpeningHours,
  type OpeningHoursMode,
  type OpeningSlot,
} from '@mundopekes/core'
import { CONTENT_LOCALES } from '@mundopekes/i18n'
import { openingHoursSchema } from '@mundopekes/schemas'
import SlotList from './SlotList.vue'

type RuleKind = 'inherit' | (typeof DAY_RULE_PRESETS)[number] | 'custom'

const RULE_KINDS: readonly RuleKind[] = ['inherit', ...DAY_RULE_PRESETS, 'custom']
const WEEKDAYS_AFTER_SUNDAY: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu']
const ALL_YEAR = { from: '01-01', to: '12-31' } as const
const VALIDATION_PREFIX = 'validation.'
const EDITOR_ERROR_KEYS: ReadonlySet<string> = new Set([
  'invalidTime',
  'invalidMonthDay',
  'invalidDate',
  'invalidDateRange',
  'lastEntryOutsideSlot',
  'overlappingSlots',
  'overlappingSeasons',
  'missingSeasons',
  'invalidOption',
  'invalidUrl',
  'tooLong',
])
const DAY_LABEL_KEYS: Record<DayKey, string> = {
  sun: 'sunday',
  mon: 'monday',
  tue: 'tuesday',
  wed: 'wednesday',
  thu: 'thursday',
  fri: 'friday',
  sat: 'saturday',
}

const props = withDefaults(defineProps<{ googleHoursText?: string; idPrefix?: string }>(), {
  googleHoursText: '',
  idPrefix: 'opening-hours',
})

const openingHours = defineModel<OpeningHours>({ required: true })
const isValid = defineModel<boolean>('isValid', { default: true })

const { t } = useI18n()

const clone = (value: OpeningHours): OpeningHours =>
  JSON.parse(JSON.stringify(value)) as OpeningHours

const update = (mutate: (draft: OpeningHours) => void) => {
  const draft = clone(openingHours.value)
  mutate(draft)
  openingHours.value = draft
}

const validation = computed(() => openingHoursSchema.safeParse(openingHours.value))

watch(
  () => validation.value.success,
  (success) => {
    isValid.value = success
  },
  { immediate: true }
)

const translateIssue = (message: string) => {
  const key = message.startsWith(VALIDATION_PREFIX) ? message.slice(VALIDATION_PREFIX.length) : ''
  return t(`openingHoursEditor.errors.${EDITOR_ERROR_KEYS.has(key) ? key : 'invalid'}`)
}

const errors = computed<Record<string, string>>(() =>
  validation.value.success
    ? {}
    : Object.fromEntries(
        [...validation.value.error.issues]
          .reverse()
          .map((issue) => [issue.path.join('.'), translateIssue(issue.message)])
      )
)

const errorAt = (path: string) => errors.value[path]

const errorsUnder = (path: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(errors.value).flatMap(([key, message]) => {
      if (key === path) return [['list', message]]
      return key.startsWith(`${path}.`) ? [[key.slice(path.length + 1), message]] : []
    })
  )

const dayLabel = (day: DayKey) => t(`entityForm.scheduleEditor.days.${DAY_LABEL_KEYS[day]}`)

const modeItems = computed(() =>
  OPENING_HOURS_MODES.map((mode) => ({ label: t(`openingHoursEditor.modes.${mode}`), value: mode }))
)

const ruleOptions = computed(() =>
  RULE_KINDS.map((kind) => ({ label: t(`openingHoursEditor.rules.${kind}`), value: kind }))
)

const isRegular = computed(() => openingHours.value.mode === 'regular')

const googleWeekly = computed(() =>
  parseOpeningHoursText(props.googleHoursText.split('\n').filter(Boolean))
)

const handleModeChange = (value: string | null) => {
  const mode = (value ?? 'unknown') as OpeningHoursMode
  update((draft) => {
    draft.mode = mode
    if (mode === 'regular' && draft.seasons.length === 0) {
      draft.seasons = [{ ...ALL_YEAR, weekly: {} }]
    }
  })
}

const handleUseGoogleHours = () => {
  const weekly = googleWeekly.value
  if (!weekly) return
  const imported = weeklyHoursToOpeningHours(weekly)
  update((draft) => {
    draft.mode = 'regular'
    draft.seasons = imported.seasons
  })
}

const handleAddSeason = () => {
  update((draft) => {
    draft.seasons = [...draft.seasons, { ...ALL_YEAR, weekly: {} }]
  })
}

const handleRemoveSeason = (seasonIndex: number) => {
  update((draft) => {
    draft.seasons = draft.seasons.filter((_, index) => index !== seasonIndex)
  })
}

const handleSeasonBoundary = (seasonIndex: number, field: 'from' | 'to', value: string) => {
  update((draft) => {
    draft.seasons = draft.seasons.map((season, index) =>
      index === seasonIndex ? { ...season, [field]: value.trim() } : season
    )
  })
}

const handleWeeklyUpdate = (seasonIndex: number, day: DayKey, slots: readonly OpeningSlot[]) => {
  update((draft) => {
    draft.seasons = draft.seasons.map((season, index) =>
      index === seasonIndex ? { ...season, weekly: { ...season.weekly, [day]: slots } } : season
    )
  })
}

const handleCopySundayToWeekdays = (seasonIndex: number) => {
  update((draft) => {
    draft.seasons = draft.seasons.map((season, index) => {
      if (index !== seasonIndex) return season
      const sunday = season.weekly.sun ?? []
      return {
        ...season,
        weekly: {
          ...season.weekly,
          ...Object.fromEntries(
            WEEKDAYS_AFTER_SUNDAY.map((day) => [day, sunday.map((slot) => ({ ...slot }))])
          ),
        },
      }
    })
  })
}

const ruleKindOf = (key: DayTypeKey): RuleKind => {
  const rule = openingHours.value.dayTypes[key]
  if (rule === undefined) return 'inherit'
  return typeof rule === 'string' ? rule : 'custom'
}

const customSlotsOf = (key: DayTypeKey): readonly OpeningSlot[] => {
  const rule = openingHours.value.dayTypes[key]
  return Array.isArray(rule) ? rule : []
}

const handleRuleChange = (key: DayTypeKey, value: string | number | undefined) => {
  const kind = (value ?? 'inherit') as RuleKind
  update((draft) => {
    const { [key]: _previous, ...others } = draft.dayTypes
    draft.dayTypes =
      kind === 'inherit' ? others : { ...others, [key]: (kind === 'custom' ? [] : kind) as DayRule }
  })
}

const handleCustomRuleUpdate = (key: DayTypeKey, slots: readonly OpeningSlot[]) => {
  update((draft) => {
    draft.dayTypes = { ...draft.dayTypes, [key]: slots }
  })
}

const today = () => todayIn(ISRAEL_TIME_ZONE)

const handleAddException = () => {
  update((draft) => {
    draft.exceptions = [...draft.exceptions, { from: today(), to: today(), slots: 'closed' }]
  })
}

const handleRemoveException = (exceptionIndex: number) => {
  update((draft) => {
    draft.exceptions = draft.exceptions.filter((_, index) => index !== exceptionIndex)
  })
}

const handleExceptionDate = (exceptionIndex: number, field: 'from' | 'to', value: string) => {
  update((draft) => {
    draft.exceptions = draft.exceptions.map((exception, index) =>
      index === exceptionIndex ? { ...exception, [field]: value } : exception
    )
  })
}

const handleExceptionClosedChange = (exceptionIndex: number, isClosed: boolean) => {
  update((draft) => {
    draft.exceptions = draft.exceptions.map((exception, index) =>
      index === exceptionIndex ? { ...exception, slots: isClosed ? 'closed' : [] } : exception
    )
  })
}

const exceptionSlotsOf = (exceptionIndex: number): readonly OpeningSlot[] => {
  const slots = openingHours.value.exceptions[exceptionIndex]?.slots
  return Array.isArray(slots) ? slots : []
}

const handleExceptionSlotsUpdate = (exceptionIndex: number, slots: readonly OpeningSlot[]) => {
  update((draft) => {
    draft.exceptions = draft.exceptions.map((exception, index) =>
      index === exceptionIndex ? { ...exception, slots } : exception
    )
  })
}

const handleNoteChange = (locale: string, value: string) => {
  update((draft) => {
    const { [locale]: _previous, ...others } = draft.notesI18n
    draft.notesI18n = value.trim() ? { ...others, [locale]: value } : others
  })
}

const handleSourceUrlChange = (value: string) => {
  update((draft) => {
    draft.sourceUrl = value.trim() || null
  })
}

const handleVerifiedAtChange = (value: string) => {
  update((draft) => {
    draft.verifiedAt = value || null
  })
}

const handleMarkVerifiedToday = () => {
  update((draft) => {
    draft.verifiedAt = today()
  })
}

const fieldName = (...parts: Array<string | number>) => [props.idPrefix, ...parts].join('-')
</script>

<template>
  <section class="opening-hours-editor" :aria-label="t('openingHoursEditor.title')">
    <UiRadioGroup
      :model-value="openingHours.mode"
      :legend="t('openingHoursEditor.modeLegend')"
      :name="fieldName('mode')"
      :items="modeItems"
      @update:model-value="handleModeChange"
    />

    <div v-if="googleWeekly" class="opening-hours-editor__google">
      <p class="opening-hours-editor__label">{{ t('openingHoursEditor.googleHours') }}</p>
      <pre class="opening-hours-editor__google-text">{{ googleHoursText }}</pre>
      <UiButton
        variant="secondary"
        size="sm"
        icon="i-lucide-download"
        @click="handleUseGoogleHours"
      >
        {{ t('openingHoursEditor.useGoogleHours') }}
      </UiButton>
    </div>

    <template v-if="isRegular">
      <fieldset class="opening-hours-editor__group">
        <legend class="opening-hours-editor__legend">
          {{ t('openingHoursEditor.seasonsLegend') }}
        </legend>

        <fieldset
          v-for="(season, seasonIndex) in openingHours.seasons"
          :key="seasonIndex"
          class="opening-hours-editor__season"
          data-testid="season"
        >
          <legend class="opening-hours-editor__legend">
            {{ t('openingHoursEditor.seasonLegend', { number: seasonIndex + 1 }) }}
          </legend>
          <div class="opening-hours-editor__row">
            <UiFormField
              :label="t('openingHoursEditor.seasonFrom')"
              :name="fieldName('season', seasonIndex, 'from')"
              :error="errorAt(`seasons.${seasonIndex}.from`)"
            >
              <UiInput
                size="sm"
                placeholder="MM-DD"
                :model-value="season.from"
                @update:model-value="handleSeasonBoundary(seasonIndex, 'from', $event)"
              />
            </UiFormField>
            <UiFormField
              :label="t('openingHoursEditor.seasonTo')"
              :name="fieldName('season', seasonIndex, 'to')"
              :error="errorAt(`seasons.${seasonIndex}.to`)"
            >
              <UiInput
                size="sm"
                placeholder="MM-DD"
                :model-value="season.to"
                @update:model-value="handleSeasonBoundary(seasonIndex, 'to', $event)"
              />
            </UiFormField>
            <UiButton variant="ghost" size="sm" @click="handleCopySundayToWeekdays(seasonIndex)">
              {{ t('openingHoursEditor.copyToWeekdays') }}
            </UiButton>
            <UiButton
              variant="ghost"
              size="sm"
              icon="i-lucide-trash-2"
              :aria-label="t('openingHoursEditor.removeSeason', { number: seasonIndex + 1 })"
              @click="handleRemoveSeason(seasonIndex)"
            />
          </div>

          <fieldset v-for="day in DAY_KEYS" :key="day" class="opening-hours-editor__day">
            <legend class="opening-hours-editor__day-name">{{ dayLabel(day) }}</legend>
            <SlotList
              :id-prefix="fieldName('season', seasonIndex, day)"
              :day-label="dayLabel(day)"
              :model-value="season.weekly[day] ?? []"
              :errors="errorsUnder(`seasons.${seasonIndex}.weekly.${day}`)"
              @update:model-value="handleWeeklyUpdate(seasonIndex, day, $event)"
            />
          </fieldset>
        </fieldset>

        <p v-if="errorAt('seasons')" class="opening-hours-editor__error" role="alert">
          {{ errorAt('seasons') }}
        </p>
        <UiButton variant="ghost" size="sm" icon="i-lucide-plus" @click="handleAddSeason">
          {{ t('openingHoursEditor.addSeason') }}
        </UiButton>
      </fieldset>

      <fieldset class="opening-hours-editor__group">
        <legend class="opening-hours-editor__legend">
          {{ t('openingHoursEditor.dayTypesLegend') }}
        </legend>
        <div v-for="key in DAY_TYPE_KEYS" :key="key" class="opening-hours-editor__day-type">
          <UiFormField
            :label="t(`openingHoursEditor.dayTypes.${key}`)"
            :name="fieldName('day-type', key)"
          >
            <UiSelect
              :model-value="ruleKindOf(key)"
              :options="ruleOptions"
              size="sm"
              @update:model-value="handleRuleChange(key, $event)"
            />
          </UiFormField>
          <SlotList
            v-if="ruleKindOf(key) === 'custom'"
            :id-prefix="fieldName('day-type', key)"
            :day-label="t(`openingHoursEditor.dayTypes.${key}`)"
            :model-value="customSlotsOf(key)"
            :errors="errorsUnder(`dayTypes.${key}`)"
            @update:model-value="handleCustomRuleUpdate(key, $event)"
          />
        </div>
      </fieldset>

      <fieldset class="opening-hours-editor__group">
        <legend class="opening-hours-editor__legend">
          {{ t('openingHoursEditor.exceptionsLegend') }}
        </legend>
        <div
          v-for="(exception, exceptionIndex) in openingHours.exceptions"
          :key="exceptionIndex"
          class="opening-hours-editor__exception"
          data-testid="exception"
        >
          <div class="opening-hours-editor__row">
            <UiFormField
              :label="t('openingHoursEditor.exceptionFrom')"
              :name="fieldName('exception', exceptionIndex, 'from')"
              :error="errorAt(`exceptions.${exceptionIndex}.from`)"
            >
              <UiInput
                type="date"
                size="sm"
                :model-value="exception.from"
                @update:model-value="handleExceptionDate(exceptionIndex, 'from', $event)"
              />
            </UiFormField>
            <UiFormField
              :label="t('openingHoursEditor.exceptionTo')"
              :name="fieldName('exception', exceptionIndex, 'to')"
              :error="errorAt(`exceptions.${exceptionIndex}.to`)"
            >
              <UiInput
                type="date"
                size="sm"
                :model-value="exception.to"
                @update:model-value="handleExceptionDate(exceptionIndex, 'to', $event)"
              />
            </UiFormField>
            <UiCheckbox
              :model-value="exception.slots === 'closed'"
              :label="t('openingHoursEditor.exceptionClosed')"
              @update:model-value="handleExceptionClosedChange(exceptionIndex, $event)"
            />
            <UiButton
              variant="ghost"
              size="sm"
              icon="i-lucide-trash-2"
              :aria-label="t('openingHoursEditor.removeException', { number: exceptionIndex + 1 })"
              @click="handleRemoveException(exceptionIndex)"
            />
          </div>
          <SlotList
            v-if="exception.slots !== 'closed'"
            :id-prefix="fieldName('exception', exceptionIndex)"
            :day-label="t('openingHoursEditor.exceptionSlots')"
            :model-value="exceptionSlotsOf(exceptionIndex)"
            :errors="errorsUnder(`exceptions.${exceptionIndex}.slots`)"
            @update:model-value="handleExceptionSlotsUpdate(exceptionIndex, $event)"
          />
        </div>
        <UiButton variant="ghost" size="sm" icon="i-lucide-plus" @click="handleAddException">
          {{ t('openingHoursEditor.addException') }}
        </UiButton>
      </fieldset>
    </template>

    <fieldset class="opening-hours-editor__group">
      <UiFormField
        v-for="locale in CONTENT_LOCALES"
        :key="locale"
        :label="t('openingHoursEditor.notesLabel', { locale: locale.toUpperCase() })"
        :name="fieldName('note', locale)"
        :error="errorAt(`notesI18n.${locale}`)"
      >
        <UiTextarea
          :rows="2"
          :maxlength="500"
          :dir="locale === 'he' ? 'rtl' : 'ltr'"
          :lang="locale"
          :model-value="openingHours.notesI18n[locale] ?? ''"
          @update:model-value="handleNoteChange(locale, $event)"
        />
      </UiFormField>
      <UiFormField
        :label="t('openingHoursEditor.sourceUrl')"
        :name="fieldName('source-url')"
        :error="errorAt('sourceUrl')"
      >
        <UiInput
          type="url"
          size="sm"
          :model-value="openingHours.sourceUrl ?? ''"
          @update:model-value="handleSourceUrlChange"
        />
      </UiFormField>
      <div class="opening-hours-editor__row">
        <UiFormField
          :label="t('openingHoursEditor.verifiedAt')"
          :name="fieldName('verified-at')"
          :error="errorAt('verifiedAt')"
        >
          <UiInput
            type="date"
            size="sm"
            :model-value="openingHours.verifiedAt ?? ''"
            @update:model-value="handleVerifiedAtChange"
          />
        </UiFormField>
        <UiButton
          variant="ghost"
          size="sm"
          icon="i-lucide-badge-check"
          @click="handleMarkVerifiedToday"
        >
          {{ t('openingHoursEditor.markVerifiedToday') }}
        </UiButton>
      </div>
    </fieldset>

    <p
      class="opening-hours-editor__validity"
      :class="{ 'opening-hours-editor__validity--invalid': !validation.success }"
      role="status"
      aria-live="polite"
      data-testid="validity"
    >
      {{ validation.success ? t('openingHoursEditor.valid') : t('openingHoursEditor.invalid') }}
    </p>
  </section>
</template>

<style scoped>
.opening-hours-editor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.opening-hours-editor__group,
.opening-hours-editor__season,
.opening-hours-editor__day {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
}

.opening-hours-editor__day {
  padding: 8px;
  gap: 8px;
}

.opening-hours-editor__legend,
.opening-hours-editor__day-name,
.opening-hours-editor__label {
  padding: 0 4px;
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.opening-hours-editor__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
}

.opening-hours-editor__day-type,
.opening-hours-editor__exception,
.opening-hours-editor__google {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.opening-hours-editor__google-text {
  margin: 0;
  padding: 8px;
  border-radius: var(--ui-radius);
  background: var(--ui-bg-muted);
  font-family: inherit;
  font-size: 0.8125rem;
  white-space: pre-wrap;
}

.opening-hours-editor__error {
  margin: 0;
  color: var(--ui-error);
  font-size: 0.8125rem;
}

.opening-hours-editor__validity {
  margin: 0;
  color: var(--ui-success);
  font-size: 0.875rem;
  font-weight: 600;
}

.opening-hours-editor__validity--invalid {
  color: var(--ui-error);
}
</style>
