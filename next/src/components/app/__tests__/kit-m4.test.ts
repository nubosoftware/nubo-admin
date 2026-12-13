import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { Bot } from 'lucide-vue-next'
import i18n from '@/i18n'
import ToneBadge from '@/components/app/ToneBadge.vue'
import TruncateCell from '@/components/app/TruncateCell.vue'
import Meter from '@/components/app/Meter.vue'
import RangeSlider from '@/components/app/RangeSlider.vue'
import { meterTone } from '@/lib/tones'
import { registryCategoryTones, severityTones } from '@/lib/tones'

enableAutoUnmount(afterEach)
const g = { global: { plugins: [i18n] } }
beforeAll(() => {
  // reka-ui measures thumbs; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => {
  document.body.innerHTML = ''
  i18n.global.locale.value = 'en'
})

// ---------------------------------------------------------------- ToneBadge
describe('ToneBadge', () => {
  it('shows a tone dot and the label (StatusBadge look) when no icon is given', () => {
    const w = mount(ToneBadge, { props: { tone: 'ok', label: 'Fine', dataTest: 'tb' }, ...g })
    expect(w.attributes('data-tone')).toBe('ok')
    expect(w.attributes('data-test')).toBe('tb')
    expect(w.text()).toBe('Fine')
    expect(w.find('[data-test="tb-dot"]').classes()).toContain('bg-success')
    expect(w.find('svg').exists()).toBe(false)
  })
  it('shows a coloured icon instead of the dot when one is given', () => {
    const w = mount(ToneBadge, { props: { tone: 'bad', label: 'Bot', icon: Bot }, ...g })
    expect(w.find('svg').exists()).toBe(true)
    expect(w.find('svg').classes()).toContain('text-destructive')
    expect(w.find('[data-test$="-dot"]').exists()).toBe(false)
  })
  it('derives tone, icon and translated label from an enum map and value', async () => {
    const w = mount(ToneBadge, { props: { map: severityTones, value: 'HIGH' }, ...g })
    expect(w.attributes('data-tone')).toBe('alert')
    expect(w.attributes('data-value')).toBe('high')
    expect(w.text()).toBe('High')
    expect(w.find('svg').exists()).toBe(true)
    i18n.global.locale.value = 'iw'
    await flushPromises()
    expect(w.text()).toBe('גבוהה')
  })
  it('unknown severity → neutral "Unknown"; unknown category → the raw value', () => {
    expect(mount(ToneBadge, { props: { map: severityTones, value: 'weird' }, ...g }).text()).toBe('Unknown')
    const w = mount(ToneBadge, { props: { map: registryCategoryTones, value: 'quantum_ai' }, ...g })
    expect(w.text()).toBe('quantum_ai')
    expect(w.attributes('data-tone')).toBe('neutral')
  })
  it('an explicit label wins over the map label; hideIcon falls back to the dot', () => {
    const w = mount(ToneBadge, { props: { map: severityTones, value: 'low', label: 'LOW RISK', hideIcon: true }, ...g })
    expect(w.text()).toBe('LOW RISK')
    expect(w.find('svg').exists()).toBe(false)
  })
  it('chip variant renders a pill', () => {
    const w = mount(ToneBadge, { props: { tone: 'info', label: 'x', variant: 'chip' }, ...g })
    expect(w.classes()).toContain('rounded-full')
  })
})

// ---------------------------------------------------------------- TruncateCell
describe('TruncateCell', () => {
  it('truncates with CSS and keeps the full text in the DOM', () => {
    const long = 'a'.repeat(500)
    const w = mount(TruncateCell, { props: { text: long, dataTest: 'tc' }, attachTo: document.body, ...g })
    const el = w.find('[data-test="tc"]')
    expect(el.classes()).toContain('truncate')
    expect(el.text()).toBe(long)
  })
  it('shows the full text in a tooltip on focus', async () => {
    const w = mount(TruncateCell, { props: { text: 'Full policy details here', dataTest: 'tc' }, attachTo: document.body, ...g })
    await w.find('[data-test="tc"]').trigger('focus')
    await new Promise((r) => setTimeout(r, 20))
    const tip = document.body.querySelector('[data-test="tc-tooltip"]')
    expect(tip?.textContent).toContain('Full policy details here')
  })
  it('shows the empty text, muted, without a tooltip trigger, when text is blank', () => {
    const w = mount(TruncateCell, { props: { text: '  ', empty: 'No details available', dataTest: 'tc' }, ...g })
    expect(w.text()).toBe('No details available')
    expect(w.find('[data-test="tc-empty"]').classes()).toContain('text-muted-foreground')
    expect(w.find('[data-test="tc"]').exists()).toBe(false)
  })
  it('applies a max width', () => {
    const w = mount(TruncateCell, { props: { text: 'x', maxWidth: '12rem', dataTest: 'tc' }, ...g })
    expect(w.find('[data-test="tc"]').attributes('style')).toContain('max-width: 12rem')
  })
})

// ---------------------------------------------------------------- Meter
describe('Meter', () => {
  it.each([
    [95, 'ok'], [80, 'ok'], [79.9, 'warn'], [60, 'warn'], [59, 'bad'], [0, 'bad'],
  ])('%s%% → %s', (v, tone) => {
    expect(meterTone(v)).toBe(tone)
    const w = mount(Meter, { props: { value: v, dataTest: 'm' }, ...g })
    expect(w.attributes('data-tone')).toBe(tone)
  })
  it('draws the bar width and the rounded % label, with progressbar semantics', () => {
    const w = mount(Meter, { props: { value: 72.4, dataTest: 'm' }, ...g })
    expect(w.find('[data-test="m-bar"]').attributes('style')).toContain('width: 72.4%')
    expect(w.find('[data-test="m-label"]').text()).toBe('72%')
    const bar = w.find('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('72')
    expect(bar.attributes('aria-valuemin')).toBe('0')
    expect(bar.attributes('aria-valuemax')).toBe('100')
  })
  it('clamps out-of-range values', () => {
    expect(mount(Meter, { props: { value: 150, dataTest: 'm' }, ...g }).find('[data-test="m-label"]').text()).toBe('100%')
    expect(mount(Meter, { props: { value: -5, dataTest: 'm' }, ...g }).find('[data-test="m-bar"]').attributes('style')).toContain('width: 0%')
  })
  it('missing value → "N/A", no bar', () => {
    const w = mount(Meter, { props: { value: null, dataTest: 'm' }, ...g })
    expect(w.text()).toBe('N/A')
    expect(w.find('[data-test="m-bar"]').exists()).toBe(false)
  })
  it('accepts numeric strings; non-numeric strings → N/A', () => {
    expect(mount(Meter, { props: { value: '85', dataTest: 'm' }, ...g }).find('[data-test="m-label"]').text()).toBe('85%')
    expect(mount(Meter, { props: { value: ' 72.5 ', dataTest: 'm' }, ...g }).find('[data-test="m-bar"]').attributes('style')).toContain('width: 72.5%')
    for (const v of ['abc', '', ' ']) expect(mount(Meter, { props: { value: v, dataTest: 'm' }, ...g }).text()).toBe('N/A')
  })
  it('can hide the label', () => {
    expect(mount(Meter, { props: { value: 50, showLabel: false, dataTest: 'm' }, ...g }).find('[data-test="m-label"]').exists()).toBe(false)
  })
})

// ---------------------------------------------------------------- RangeSlider
describe('RangeSlider', () => {
  const mountRs = (props: Record<string, unknown> = {}) =>
    mount(RangeSlider, { props: { modelValue: [20, 80], dataTest: 'rs', ...props }, attachTo: document.body, ...g })

  it('renders two thumbs with labels and shows both values', async () => {
    const w = mountRs()
    await flushPromises()
    const thumbs = w.findAll('[role="slider"]')
    expect(thumbs).toHaveLength(2)
    expect(thumbs[0]!.attributes('aria-valuenow')).toBe('20')
    expect(thumbs[1]!.attributes('aria-valuenow')).toBe('80')
    expect(thumbs[0]!.attributes('aria-label')).toBe('Minimum')
    expect(thumbs[1]!.attributes('aria-label')).toBe('Maximum')
    expect(w.find('[data-test="rs-value"]').text()).toBe('20 – 80')
  })
  it('emits update:modelValue on commit (keyboard step)', async () => {
    const w = mountRs()
    await w.findAll('[role="slider"]')[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([21, 80])
    await w.findAll('[role="slider"]')[1]!.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([21, 100])
  })
  it('follows modelValue changes from the parent', async () => {
    const w = mountRs()
    await w.setProps({ modelValue: [5, 10] })
    expect(w.find('[data-test="rs-value"]').text()).toBe('5 – 10')
  })
  it('respects min/max/step and disabled', async () => {
    const w = mountRs({ modelValue: [0, 50], step: 10, disabled: true })
    await w.findAll('[role="slider"]')[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})
