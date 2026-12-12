import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { UNKNOWN_OPENING_HOURS, type OpeningHours } from '@mundopekes/core'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    locale: { value: 'es' },
  }),
}))

const FormFieldStub = defineComponent({
  name: 'UiFormField',
  props: {
    label: { type: String, default: '' },
    name: { type: String, default: '' },
    error: { type: String, default: undefined },
  },
  setup(props, { slots }) {
    return () =>
      h('div', { 'data-field': props.name }, [
        h('label', props.label),
        slots.default?.(),
        props.error ? h('p', { 'data-error': props.name }, props.error) : null,
      ])
  },
})

const InputStub = defineComponent({
  name: 'UiInput',
  props: { modelValue: { type: String, default: '' }, type: { type: String, default: 'text' } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('input', {
        type: props.type,
        value: props.modelValue,
        onInput: (event: Event) =>
          emit('update:modelValue', (event.target as HTMLInputElement).value),
      })
  },
})

const CheckboxStub = defineComponent({
  name: 'UiCheckbox',
  props: { modelValue: Boolean, label: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('input', {
        type: 'checkbox',
        'aria-label': props.label,
        checked: props.modelValue,
        onChange: (event: Event) =>
          emit('update:modelValue', (event.target as HTMLInputElement).checked),
      })
  },
})

const RadioGroupStub = defineComponent({
  name: 'UiRadioGroup',
  props: { modelValue: { type: String, default: null }, items: { type: Array, default: () => [] } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h(
        'div',
        { 'data-stub': 'mode' },
        (props.items as { value: string; label: string }[]).map((item) =>
          h(
            'button',
            { 'data-mode': item.value, onClick: () => emit('update:modelValue', item.value) },
            item.label
          )
        )
      )
  },
})

const SelectStub = defineComponent({
  name: 'UiSelect',
  props: {
    modelValue: { type: [String, Number], default: undefined },
    options: { type: Array, default: () => [] },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h(
        'select',
        {
          value: props.modelValue,
          onChange: (event: Event) =>
            emit('update:modelValue', (event.target as HTMLSelectElement).value),
        },
        (props.options as { value: string; label: string }[]).map((option) =>
          h('option', { value: option.value }, option.label)
        )
      )
  },
})

const TextareaStub = defineComponent({
  name: 'UiTextarea',
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('textarea', {
        value: props.modelValue,
        onInput: (event: Event) =>
          emit('update:modelValue', (event.target as HTMLTextAreaElement).value),
      })
  },
})

const ButtonStub = defineComponent({
  name: 'UiButton',
  props: { icon: { type: String, default: undefined } },
  emits: ['click'],
  setup(_, { slots, emit, attrs }) {
    return () =>
      h('button', { ...attrs, type: 'button', onClick: () => emit('click') }, slots.default?.())
  },
})

const STUBS = {
  UiFormField: FormFieldStub,
  UiInput: InputStub,
  UiCheckbox: CheckboxStub,
  UiRadioGroup: RadioGroupStub,
  UiSelect: SelectStub,
  UiTextarea: TextareaStub,
  UiButton: ButtonStub,
}

const Editor = (await import('~/components/opening-hours/OpeningHoursEditor.vue')).default

const REGULAR: OpeningHours = {
  ...UNKNOWN_OPENING_HOURS,
  mode: 'regular',
  seasons: [
    {
      from: '01-01',
      to: '12-31',
      weekly: { sun: [{ open: '09:00', close: '17:00', audience: 'public' }] },
    },
  ],
}

const mountEditor = (modelValue: OpeningHours, googleHoursText = '') => {
  const wrapper = mount(Editor, {
    props: {
      modelValue,
      googleHoursText,
      'onUpdate:modelValue': (value: OpeningHours) => wrapper.setProps({ modelValue: value }),
      isValid: true,
      'onUpdate:isValid': (value: boolean) => wrapper.setProps({ isValid: value }),
    },
    global: { stubs: STUBS },
  })
  return wrapper
}

const lastModel = (wrapper: ReturnType<typeof mountEditor>) =>
  wrapper.emitted('update:modelValue')?.at(-1)?.[0] as OpeningHours

describe('OpeningHoursEditor', () => {
  it('hides the weekly editor while hours are unknown', () => {
    const wrapper = mountEditor(UNKNOWN_OPENING_HOURS)
    expect(wrapper.findAll('[data-testid="season"]')).toHaveLength(0)
    expect(wrapper.get('[data-testid="validity"]').text()).toBe('openingHoursEditor.valid')
  })

  it('creates an all-year season when switching to regular', async () => {
    const wrapper = mountEditor(UNKNOWN_OPENING_HOURS)
    await wrapper.get('[data-mode="regular"]').trigger('click')
    expect(lastModel(wrapper)).toMatchObject({
      mode: 'regular',
      seasons: [{ from: '01-01', to: '12-31', weekly: {} }],
    })
    expect(wrapper.findAll('[data-testid="season"]')).toHaveLength(1)
  })

  it('adds a slot to a day', async () => {
    const wrapper = mountEditor(REGULAR)
    const addSlotButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().startsWith('openingHoursEditor.addSlot'))
    await addSlotButtons[1]!.trigger('click')
    expect(lastModel(wrapper).seasons[0]?.weekly.mon).toEqual([
      { open: '09:00', close: '17:00', audience: 'public' },
    ])
  })

  it('copies Sunday to Monday–Thursday', async () => {
    const wrapper = mountEditor(REGULAR)
    const copyButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'openingHoursEditor.copyToWeekdays')
    await copyButton!.trigger('click')
    const weekly = lastModel(wrapper).seasons[0]!.weekly
    expect(weekly.thu).toEqual(weekly.sun)
    expect(weekly.fri).toBeUndefined()
  })

  it('shows live validation errors and reports invalid state', async () => {
    const wrapper = mountEditor(REGULAR)
    const closeInput = wrapper.get('[data-field="opening-hours-season-0-sun-0-close"] input')
    await closeInput.setValue('25:00')
    await nextTick()
    expect(wrapper.get('[data-testid="validity"]').text()).toBe('openingHoursEditor.invalid')
    expect(wrapper.get('[data-error="opening-hours-season-0-sun-0-close"]').text()).toBe(
      'openingHoursEditor.errors.invalidTime'
    )
    expect(wrapper.emitted('update:isValid')?.at(-1)).toEqual([false])
  })

  it('imports Google hours into a regular season', async () => {
    const wrapper = mountEditor(
      UNKNOWN_OPENING_HOURS,
      'Sunday: 9:00 AM – 5:00 PM\nSaturday: Closed'
    )
    const importButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'openingHoursEditor.useGoogleHours')
    await importButton!.trigger('click')
    const result = lastModel(wrapper)
    expect(result.mode).toBe('regular')
    expect(result.seasons[0]?.weekly.sun).toEqual([
      { open: '09:00', close: '17:00', audience: 'public' },
    ])
  })

  it('sets a holiday rule from the day type select', async () => {
    const wrapper = mountEditor(REGULAR)
    await wrapper.get('[data-field="opening-hours-day-type-chag"] select').setValue('as_sat')
    expect(lastModel(wrapper).dayTypes).toEqual({ chag: 'as_sat' })
  })

  it('adds a closed exception', async () => {
    const wrapper = mountEditor(REGULAR)
    const addButton = wrapper
      .findAll('button')
      .find((button) => button.text() === 'openingHoursEditor.addException')
    await addButton!.trigger('click')
    expect(lastModel(wrapper).exceptions).toHaveLength(1)
    expect(lastModel(wrapper).exceptions[0]?.slots).toBe('closed')
    expect(wrapper.findAll('[data-testid="exception"]')).toHaveLength(1)
  })

  it('drops empty notes instead of storing blank strings', async () => {
    const wrapper = mountEditor({ ...REGULAR, notesI18n: { es: 'Cerrado en lluvia' } })
    await wrapper.get('[data-field="opening-hours-note-es"] textarea').setValue('  ')
    expect(lastModel(wrapper).notesI18n).toEqual({})
  })
})
