<script setup lang="ts">
import type { OpeningSlot } from '@mundopekes/core'

const props = withDefaults(
  defineProps<{
    idPrefix: string
    dayLabel: string
    errors?: Record<string, string>
  }>(),
  { errors: () => ({}) }
)

const slots = defineModel<readonly OpeningSlot[]>({ required: true })

const { t } = useI18n()

const DEFAULT_SLOT: OpeningSlot = { open: '09:00', close: '17:00', audience: 'public' }

const fieldName = (index: number, field: string) => `${props.idPrefix}-${index}-${field}`
const errorOf = (index: number, field: string) => props.errors[`${index}.${field}`]

const replaceSlot = (index: number, next: OpeningSlot) => {
  slots.value = slots.value.map((slot, slotIndex) => (slotIndex === index ? next : slot))
}

const handleClockChange = (index: number, field: 'open' | 'close', value: string) => {
  const slot = slots.value[index]
  if (slot) replaceSlot(index, { ...slot, [field]: value })
}

const handleLastEntryChange = (index: number, value: string) => {
  const slot = slots.value[index]
  if (!slot) return
  const { lastEntry: _previous, ...rest } = slot
  replaceSlot(index, value ? { ...rest, lastEntry: value } : rest)
}

const handleAudienceChange = (index: number, isGroupsOnly: boolean) => {
  const slot = slots.value[index]
  if (slot) replaceSlot(index, { ...slot, audience: isGroupsOnly ? 'groups_only' : 'public' })
}

const handleAddSlot = () => {
  slots.value = [...slots.value, { ...DEFAULT_SLOT }]
}

const handleRemoveSlot = (index: number) => {
  slots.value = slots.value.filter((_, slotIndex) => slotIndex !== index)
}
</script>

<template>
  <div class="slot-list">
    <p v-if="slots.length === 0" class="slot-list__closed">
      {{ t('openingHoursEditor.closedDay') }}
    </p>

    <div v-for="(slot, index) in slots" :key="index" class="slot-list__slot" data-testid="slot">
      <UiFormField
        :label="t('openingHoursEditor.slotOpen')"
        :name="fieldName(index, 'open')"
        :error="errorOf(index, 'open')"
      >
        <UiInput
          type="time"
          size="sm"
          :model-value="slot.open"
          @update:model-value="handleClockChange(index, 'open', $event)"
        />
      </UiFormField>
      <UiFormField
        :label="t('openingHoursEditor.slotClose')"
        :name="fieldName(index, 'close')"
        :error="errorOf(index, 'close')"
      >
        <UiInput
          type="time"
          size="sm"
          :model-value="slot.close"
          @update:model-value="handleClockChange(index, 'close', $event)"
        />
      </UiFormField>
      <UiFormField
        :label="t('openingHoursEditor.slotLastEntry')"
        :name="fieldName(index, 'lastEntry')"
        :error="errorOf(index, 'lastEntry')"
      >
        <UiInput
          type="time"
          size="sm"
          :model-value="slot.lastEntry ?? ''"
          @update:model-value="handleLastEntryChange(index, $event)"
        />
      </UiFormField>
      <UiCheckbox
        :model-value="slot.audience === 'groups_only'"
        :label="t('openingHoursEditor.slotGroupsOnly')"
        @update:model-value="handleAudienceChange(index, $event)"
      />
      <UiButton
        variant="ghost"
        size="sm"
        icon="i-lucide-x"
        :aria-label="t('openingHoursEditor.removeSlot', { number: index + 1, day: dayLabel })"
        @click="handleRemoveSlot(index)"
      />
    </div>

    <p v-if="errors.list" class="slot-list__error" role="alert">{{ errors.list }}</p>

    <UiButton variant="ghost" size="sm" icon="i-lucide-plus" @click="handleAddSlot">
      {{ t('openingHoursEditor.addSlot', { day: dayLabel }) }}
    </UiButton>
  </div>
</template>

<style scoped>
.slot-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.slot-list__slot {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
}

.slot-list__closed {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
}

.slot-list__error {
  margin: 0;
  color: var(--ui-error);
  font-size: 0.8125rem;
}
</style>
