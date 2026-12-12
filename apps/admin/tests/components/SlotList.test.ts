import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import type { OpeningSlot } from '@mundopekes/core'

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

const SlotList = (await import('~/components/opening-hours/SlotList.vue')).default

const mountList = (modelValue: OpeningSlot[], errors: Record<string, string> = {}) => {
  const wrapper = mount(SlotList, {
    props: {
      modelValue,
      idPrefix: 'sun',
      dayLabel: 'Domingo',
      errors,
      'onUpdate:modelValue': (value: OpeningSlot[]) => wrapper.setProps({ modelValue: value }),
    },
    global: { stubs: STUBS },
  })
  return wrapper
}

const lastSlots = (wrapper: ReturnType<typeof mountList>) =>
  wrapper.emitted('update:modelValue')?.at(-1)?.[0] as OpeningSlot[]

const SLOT: OpeningSlot = { open: '09:00', close: '17:00', audience: 'public' }

describe('SlotList', () => {
  it('shows the closed message without slots', () => {
    const wrapper = mountList([])
    expect(wrapper.text()).toContain('openingHoursEditor.closedDay')
  })

  it('adds and removes slots', async () => {
    const wrapper = mountList([SLOT])
    await wrapper.findAll('button').at(-1)!.trigger('click')
    expect(lastSlots(wrapper)).toHaveLength(2)
    const removeButton = wrapper
      .findAll('button')
      .find((button) =>
        button.attributes('aria-label')?.startsWith('openingHoursEditor.removeSlot')
      )
    await removeButton!.trigger('click')
    expect(lastSlots(wrapper)).toHaveLength(1)
  })

  it('sets and clears the last entry time', async () => {
    const wrapper = mountList([SLOT])
    const lastEntry = wrapper.get('[data-field="sun-0-lastEntry"] input')
    await lastEntry.setValue('16:00')
    expect(lastSlots(wrapper)[0]).toEqual({ ...SLOT, lastEntry: '16:00' })
    await lastEntry.setValue('')
    expect(lastSlots(wrapper)[0]).toEqual(SLOT)
  })

  it('marks a slot as groups only', async () => {
    const wrapper = mountList([SLOT])
    await wrapper.get('input[type="checkbox"]').setValue(true)
    expect(lastSlots(wrapper)[0]?.audience).toBe('groups_only')
  })

  it('renders field and list errors', () => {
    const wrapper = mountList([SLOT], { '0.close': 'bad close', list: 'overlap' })
    expect(wrapper.get('[data-error="sun-0-close"]').text()).toBe('bad close')
    expect(wrapper.get('[role="alert"]').text()).toBe('overlap')
  })
})
