/* eslint-disable vue/one-component-per-file -- test hosts */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h as vh } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
// jsdom has no SVG layout (getBBox / text metrics), so the unovis components are stubbed.
vi.mock('@unovis/vue', async () => {
  const { defineComponent: dc, h: hh } = await import('vue')
  const stub = dc({ inheritAttrs: false, setup: (_, { slots }) => () => hh('div', slots.default?.()) })
  return { VisXYContainer: stub, VisGroupedBar: stub, VisAxis: stub, VisTooltip: stub }
})

import i18n from '@/i18n'
import MultiSelect from '@/components/app/MultiSelect.vue'
import TreeSelect from '@/components/app/TreeSelect.vue'
import SecretField from '@/components/app/SecretField.vue'
import CopyField from '@/components/app/CopyField.vue'
import BarChart from '@/components/app/BarChart.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import { logsPresets } from '@/lib/dateRanges'
import { useSessionStore } from '@/stores/session'

enableAutoUnmount(afterEach)
const g = { global: { plugins: [i18n] } }
beforeEach(() => {
  document.body.innerHTML = ''
  h.success.mockReset()
  h.error.mockReset()
})

// ---------------------------------------------------------------- MultiSelect
describe('MultiSelect', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
    { value: 'c', label: 'Gamma' },
  ]
  const mountMs = (props: Record<string, unknown> = {}) => {
    const w = mount(MultiSelect, {
      props: {
        options,
        dataTest: 'ms',
        modelValue: [] as (string | number)[],
        'onUpdate:modelValue': (v: (string | number)[]) => w.setProps({ modelValue: v }),
        ...props,
      },
      attachTo: document.body,
      ...g,
    })
    return w
  }
  const last = (w: ReturnType<typeof mountMs>) => w.emitted('update:modelValue')!.at(-1)![0]
  const chips = (w: ReturnType<typeof mountMs>) => w.findAll('[data-test="ms-chip"]').map((c) => c.find('[data-test="ms-chip-label"]').text())

  it('shows the placeholder when empty', () => {
    const w = mountMs({ placeholder: 'Pick groups' })
    expect(w.find('[data-test="ms-input"]').attributes('placeholder')).toBe('Pick groups')
    expect(w.find('[data-test="ms-clear"]').exists()).toBe(false)
  })
  it('the toggle opens the list; clicking options toggles them in the model', async () => {
    const w = mountMs()
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    const opts = w.findAll('[data-test="ms-option"]')
    expect(opts.map((o) => o.text())).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(w.find('[data-test="ms-list"]').attributes('role')).toBe('listbox')
    expect(w.find('[data-test="ms-list"]').attributes('aria-multiselectable')).toBe('true')
    await opts[1]!.trigger('click')
    expect(last(w)).toEqual(['b'])
    await w.findAll('[data-test="ms-option"]')[0]!.trigger('click')
    expect(last(w)).toEqual(['b', 'a'])
    expect(w.findAll('[data-test="ms-option"]')[0]!.attributes('aria-selected')).toBe('true')
    await w.findAll('[data-test="ms-option"]')[1]!.trigger('click')
    expect(last(w)).toEqual(['a'])
  })
  it('collapsed: first chip + "+N more"; open: every chip', async () => {
    const w = mountMs({ modelValue: ['a', 'b', 'c'] })
    expect(chips(w)).toEqual(['Alpha'])
    expect(w.find('[data-test="ms-more"]').text()).toBe('+2 more')
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    expect(chips(w)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(w.find('[data-test="ms-more"]').exists()).toBe(false)
  })
  it('chip remove and clear', async () => {
    const w = mountMs({ modelValue: ['a', 'b'] })
    await w.find('[data-test="ms-chip-remove"]').trigger('click')
    expect(last(w)).toEqual(['b'])
    expect(w.find('[data-test="ms-chip-remove"]').attributes('aria-label')).toBe('Remove Beta')
    await w.find('[data-test="ms-clear"]').trigger('click')
    expect(last(w)).toEqual([])
  })
  it('clearable=false hides clear', () => {
    expect(mountMs({ modelValue: ['a'], clearable: false }).find('[data-test="ms-clear"]').exists()).toBe(false)
  })
  it('values not in options show as raw chips', () => {
    expect(chips(mountMs({ modelValue: ['zz-id'] }))).toEqual(['zz-id'])
  })
  it('number values work', async () => {
    const w = mountMs({ options: [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }], modelValue: [2] })
    expect(chips(w)).toEqual(['Two'])
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    await w.findAll('[data-test="ms-option"]')[0]!.trigger('click')
    expect(last(w)).toEqual([2, 1])
  })
  it('typing filters; arrows + Enter toggle the active option', async () => {
    const w = mountMs()
    const input = w.find('[data-test="ms-input"]')
    await input.setValue('a')
    expect(w.findAll('[data-test="ms-option"]').map((o) => o.text())).toEqual(['Alpha', 'Beta', 'Gamma'])
    await input.setValue('gam')
    expect(w.findAll('[data-test="ms-option"]').map((o) => o.text())).toEqual(['Gamma'])
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(w.find('[data-test="ms-option"]').attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })
    expect(last(w)).toEqual(['c'])
  })
  it('free text: Enter adds a valid value, rejects an invalid one with an error, skips duplicates', async () => {
    const w = mountMs({ options: [], freeText: true, validate: (v: string) => /^[a-z]+\.com$/.test(v), invalidText: 'Bad domain' })
    const input = w.find('[data-test="ms-input"]')
    await input.setValue(' x.com ')
    await input.trigger('keydown', { key: 'Enter' })
    expect(last(w)).toEqual(['x.com'])
    expect((input.element as HTMLInputElement).value).toBe('')
    await input.setValue('nope')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.find('[data-test="ms-error"]').text()).toBe('Bad domain')
    expect(w.emitted('update:modelValue')!.length).toBe(1)
    await input.setValue('x.com')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')!.length).toBe(1)
  })
  it('without freeText, Enter on unmatched text adds nothing', async () => {
    const w = mountMs()
    const input = w.find('[data-test="ms-input"]')
    await input.setValue('zzz')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
  it('Backspace in an empty input removes the last value', async () => {
    const w = mountMs({ modelValue: ['a', 'b'] })
    await w.find('[data-test="ms-input"]').trigger('keydown', { key: 'Backspace' })
    expect(last(w)).toEqual(['a'])
  })
  it('Escape closes only the list (stops propagation while open)', async () => {
    const outer = vi.fn()
    const w = mountMs()
    w.element.addEventListener('keydown', outer)
    document.body.addEventListener('keydown', outer)
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    await w.find('[data-test="ms-input"]').trigger('keydown', { key: 'Escape' })
    expect(w.find('[data-test="ms-list"]').exists()).toBe(false)
    expect(outer).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------- TreeSelect
describe('TreeSelect', () => {
  const nodes = [
    { id: 'root', label: 'Root', children: [{ id: 'c1', label: 'Child 1', children: [{ id: 'g1', label: 'Grandchild' }] }, { id: 'c2', label: 'Child 2' }] },
    { id: 'other', label: 'Other' },
  ]
  const mountTree = (props: Record<string, unknown> = {}) => {
    const w = mount(TreeSelect, {
      props: { nodes, dataTest: 'tree', modelValue: [] as (string | number)[], 'onUpdate:modelValue': (v: (string | number)[]) => w.setProps({ modelValue: v }), ...props },
      attachTo: document.body,
      ...g,
    })
    return w
  }
  const item = (w: ReturnType<typeof mountTree>, id: string) => w.find(`[data-test="tree-node"][data-id="${id}"]`)
  const visible = (w: ReturnType<typeof mountTree>) => w.findAll('[data-test="tree-node"]').map((n) => n.attributes('data-id'))
  const last = (w: ReturnType<typeof mountTree>) => w.emitted('update:modelValue')!.at(-1)![0]

  it('renders a tree, every node expanded by default', () => {
    const w = mountTree()
    expect(w.find('[role="tree"]').exists()).toBe(true)
    expect(visible(w)).toEqual(['root', 'c1', 'g1', 'c2', 'other'])
    expect(item(w, 'root').attributes('aria-expanded')).toBe('true')
    expect(item(w, 'c2').attributes('aria-expanded')).toBeUndefined()
    expect(item(w, 'g1').attributes('aria-level')).toBe('3')
  })
  it('checking a parent selects only the parent (independent selection)', async () => {
    const w = mountTree()
    await item(w, 'root').find('[data-test="tree-check"]').trigger('click')
    expect(last(w)).toEqual(['root'])
    expect(item(w, 'root').attributes('aria-checked')).toBe('true')
    expect(item(w, 'c1').attributes('aria-checked')).toBe('false')
    await item(w, 'g1').find('[data-test="tree-check"]').trigger('click')
    expect(last(w)).toEqual(['root', 'g1'])
    await item(w, 'root').find('[data-test="tree-check"]').trigger('click')
    expect(last(w)).toEqual(['g1'])
  })
  it('collapse / expand a node, collapse all, expand all', async () => {
    const w = mountTree()
    await item(w, 'c1').find('[data-test="tree-expander"]').trigger('click')
    expect(visible(w)).toEqual(['root', 'c1', 'c2', 'other'])
    await w.find('[data-test="tree-collapse-all"]').trigger('click')
    expect(visible(w)).toEqual(['root', 'other'])
    await w.find('[data-test="tree-expand-all"]').trigger('click')
    expect(visible(w)).toEqual(['root', 'c1', 'g1', 'c2', 'other'])
  })
  it('defaultExpanded=false starts collapsed', () => {
    expect(visible(mountTree({ defaultExpanded: false }))).toEqual(['root', 'other'])
  })
  it('keyboard: roving focus, arrows move/expand/collapse, Space toggles', async () => {
    const w = mountTree()
    expect(item(w, 'root').attributes('tabindex')).toBe('0')
    expect(item(w, 'c1').attributes('tabindex')).toBe('-1')
    const root = item(w, 'root')
    await root.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(item(w, 'c1').element)
    expect(item(w, 'c1').attributes('tabindex')).toBe('0')
    await item(w, 'c1').trigger('keydown', { key: 'ArrowLeft' })
    expect(visible(w)).toEqual(['root', 'c1', 'c2', 'other'])
    await item(w, 'c1').trigger('keydown', { key: 'ArrowRight' })
    expect(visible(w)).toContain('g1')
    await item(w, 'c1').trigger('keydown', { key: ' ' })
    expect(last(w)).toEqual(['c1'])
    await item(w, 'c1').trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(item(w, 'other').element)
    await item(w, 'other').trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(item(w, 'root').element)
    await item(w, 'root').trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item(w, 'root').element)
    // ArrowLeft on a child (leaf or collapsed) goes to its parent
    await item(w, 'g1').trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(item(w, 'c1').element)
  })
})

// ---------------------------------------------------------------- SecretField
describe('SecretField', () => {
  it('is a password input with new-password autocomplete and placeholder; v-model', async () => {
    const w = mount(SecretField, { props: { dataTest: 'sec', placeholder: 'Saved - leave empty to keep', modelValue: '' }, ...g })
    const input = w.find('[data-test="sec"]')
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('autocomplete')).toBe('new-password')
    expect(input.attributes('placeholder')).toBe('Saved - leave empty to keep')
    expect((input.element as HTMLInputElement).value).toBe('')
    await input.setValue('s3cret')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['s3cret'])
  })
  it('the reveal toggle switches type and aria-label', async () => {
    const w = mount(SecretField, { props: { dataTest: 'sec', modelValue: 'x' }, ...g })
    const tg = w.find('[data-test="sec-toggle"]')
    expect(tg.attributes('aria-label')).toBe('Show password')
    expect(tg.attributes('type')).toBe('button')
    await tg.trigger('click')
    expect(w.find('[data-test="sec"]').attributes('type')).toBe('text')
    expect(tg.attributes('aria-label')).toBe('Hide password')
    expect(tg.attributes('aria-pressed')).toBe('true')
  })
  it('label, required and error pass through', () => {
    const w = mount(SecretField, { props: { dataTest: 'sec', label: 'Password', required: true, error: 'Required', modelValue: '' }, ...g })
    const input = w.find('[data-test="sec"]')
    expect(input.attributes('required')).toBeDefined()
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(w.find('label').text()).toContain('Password')
    expect(w.find('label').attributes('for')).toBe(input.attributes('id'))
    expect(w.find('[data-test="sec-error"]').text()).toBe('Required')
    expect(input.attributes('aria-describedby')).toBe(w.find('[data-test="sec-error"]').attributes('id'))
  })
  it('extra attrs (vee componentField: name, onBlur) go to the input', async () => {
    const onBlur = vi.fn()
    const w = mount(SecretField, { props: { dataTest: 'sec', modelValue: '' }, attrs: { name: 'password', onBlur }, ...g })
    expect(w.find('[data-test="sec"]').attributes('name')).toBe('password')
    await w.find('[data-test="sec"]').trigger('blur')
    expect(onBlur).toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------- CopyField
describe('CopyField', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('read-only value, copy with the clipboard API toasts "Copied"', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const w = mount(CopyField, { props: { value: 'https://crl.example/x.crl', dataTest: 'entra-sso-crl', copyDataTest: 'entra-sso-crl-copy' }, ...g })
    const input = w.find('[data-test="entra-sso-crl"]')
    expect(input.attributes('readonly')).toBeDefined()
    expect((input.element as HTMLInputElement).value).toBe('https://crl.example/x.crl')
    const btn = w.find('[data-test="entra-sso-crl-copy"]')
    expect(btn.attributes('aria-label')).toBe('Copy')
    await btn.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('https://crl.example/x.crl')
    expect(h.success).toHaveBeenCalledWith('Copied', { duration: 2000 })
  })
  it('falls back to execCommand without the clipboard API', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    const exec = vi.fn(() => true)
    document.execCommand = exec
    const w = mount(CopyField, { props: { value: 'abc' }, attachTo: document.body, ...g })
    await w.find('[data-test="copy-field-copy"]').trigger('click')
    await flushPromises()
    expect(exec).toHaveBeenCalledWith('copy')
    expect(h.success).toHaveBeenCalledWith('Copied', { duration: 2000 })
    expect(document.querySelectorAll('textarea').length).toBe(0)
  })
  it('a failing copy (clipboard and execCommand both fail) toasts "Error"', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    document.execCommand = vi.fn(() => false)
    const w = mount(CopyField, { props: { value: 'abc' }, ...g })
    await w.find('[data-test="copy-field-copy"]').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', { duration: 2000 })
  })
  it('empty value disables the button', () => {
    const w = mount(CopyField, { props: { value: '' }, ...g })
    expect(w.find('[data-test="copy-field-copy"]').attributes('disabled')).toBeDefined()
  })
})

// ---------------------------------------------------------------- BarChart
describe('BarChart', () => {
  it('maps labels/values to a series with the theme colour', () => {
    const w = mount(BarChart, { props: { labels: ['2026-12-01', '2026-12-02'], values: [3, 5], seriesLabel: 'Sessions', dataTest: 'rep-chart' }, ...g })
    const el = w.find('[data-test="rep-chart"]')
    expect(JSON.parse(el.attributes('data-series')!)).toEqual([
      { i: 0, label: '2026-12-01', value: 3 },
      { i: 1, label: '2026-12-02', value: 5 },
    ])
    // theme token, so dark mode follows --chart-1 under .dark
    expect(el.html()).toContain('var(--chart-1)')
  })
  it('no values -> empty state', () => {
    const w = mount(BarChart, { props: { labels: [], values: [], seriesLabel: 'S' }, ...g })
    expect(w.find('[data-test="bar-chart-empty"]').exists()).toBe(true)
  })
})

// ---------------------------------------------------------------- EnterpriseGate
describe('EnterpriseGate', () => {
  const httpErr = (status: number) =>
    new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data: {}, headers: {}, config: { headers: new AxiosHeaders() } })
  const child = vi.fn()
  const Child = defineComponent({ setup: () => { child(); return () => vh('p', { 'data-test': 'child' }, 'page') } })
  const mountGate = (props: Record<string, unknown>) => mount(EnterpriseGate, { props, slots: { default: () => vh(Child) }, ...g })
  beforeEach(() => { setActivePinia(createPinia()); child.mockReset() })

  it('enterprise required, not enterprise: edition empty state, the slot is never created', () => {
    const w = mountGate({ requireEnterprise: true })
    expect(w.find('[data-test="enterprise-gate-edition"]').text()).toContain('Available in the Enterprise edition')
    expect(w.find('[data-test="child"]').exists()).toBe(false)
    expect(child).not.toHaveBeenCalled()
  })
  it('enterprise required and enterprise: renders the slot', () => {
    useSessionStore().edition = 'enterprise'
    expect(mountGate({ requireEnterprise: true }).find('[data-test="child"]').exists()).toBe(true)
  })
  it('not required: renders the slot on any edition', () => {
    expect(mountGate({}).find('[data-test="child"]').exists()).toBe(true)
  })
  it('404 -> module not available', () => {
    useSessionStore().edition = 'enterprise'
    const w = mountGate({ requireEnterprise: true, error: httpErr(404) })
    expect(w.find('[data-test="enterprise-gate-missing"]').text()).toContain('The enterprise module is not available on this server')
    expect(w.find('[data-test="child"]').exists()).toBe(false)
  })
  it('403 -> no permission', () => {
    const w = mountGate({ error: httpErr(403), dataTest: 'ldap-gate' })
    expect(w.find('[data-test="ldap-gate-forbidden"]').text()).toContain("You don't have permission to view this page")
  })
  it('other errors render the slot (the page shows them)', () => {
    expect(mountGate({ error: httpErr(500) }).find('[data-test="child"]').exists()).toBe(true)
    expect(mountGate({ error: new Error('x') }).find('[data-test="child"]').exists()).toBe(true)
  })
  it('edition beats the error', () => {
    const w = mountGate({ requireEnterprise: true, error: httpErr(404) })
    expect(w.find('[data-test="enterprise-gate-edition"]').exists()).toBe(true)
  })
})

// ---------------------------------------------------------------- DateRangeSelect presets
describe('DateRangeSelect with presets', () => {
  const now = new Date(2026, 11, 10, 15, 30)
  it('picking a preset from the given list emits its bounds', async () => {
    const { Select } = await import('@/components/ui/select')
    const w = mount(DateRangeSelect, { props: { modelValue: { preset: 'last24hours' }, presets: logsPresets, now }, ...g })
    w.findComponent(Select).vm.$emit('update:modelValue', 'lastMonth')
    expect(w.emitted('update:modelValue')![0]).toEqual([{ preset: 'lastMonth', from: '2026-11-01', to: '2026-11-30' }])
  })
  it('default presets are unchanged (Recordings)', async () => {
    const { Select } = await import('@/components/ui/select')
    const w = mount(DateRangeSelect, { props: { modelValue: { preset: 'today' }, now }, ...g })
    w.findComponent(Select).vm.$emit('update:modelValue', 'last7')
    expect(w.emitted('update:modelValue')![0]).toEqual([{ preset: 'last7', from: '2026-12-03', to: '2026-12-10' }])
  })
  it('custom: from after to shows an error and does not emit; fixing it emits', async () => {
    const w = mount(DateRangeSelect, { props: { modelValue: { preset: 'custom', from: '2026-01-01', to: '2026-01-31' } }, ...g })
    await w.find('[data-test="daterange-from"]').setValue('2026-02-05')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.find('[data-test="daterange-error"]').text()).toBe('The start date must be on or before the end date')
    expect((w.find('[data-test="daterange-from"]').element as HTMLInputElement).value).toBe('2026-02-05')
    await w.find('[data-test="daterange-to"]').setValue('2026-02-10')
    expect(w.emitted('update:modelValue')![0]).toEqual([{ preset: 'custom', from: '2026-02-05', to: '2026-02-10' }])
    expect(w.find('[data-test="daterange-error"]').exists()).toBe(false)
  })
})

// ---------------------------------------------------------------- M3 prep review fixes
describe('MultiSelect (review fixes)', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ]
  const mountMs = (props: Record<string, unknown> = {}, attrs: Record<string, unknown> = {}) => {
    const w = mount(MultiSelect, {
      props: {
        options,
        dataTest: 'ms',
        modelValue: [] as (string | number)[],
        'onUpdate:modelValue': (v: (string | number)[]) => w.setProps({ modelValue: v }),
        ...props,
      },
      attrs,
      attachTo: document.body,
      ...g,
    })
    return w
  }
  const last = (w: ReturnType<typeof mountMs>) => w.emitted('update:modelValue')!.at(-1)![0]

  it('class/style stay on the root; id, name and aria-* go to the combobox input', () => {
    const w = mountMs({}, { id: 'groups', name: 'groups', 'aria-labelledby': 'lbl', class: 'w-80', style: 'color: red' })
    const root = w.find('[data-test="ms-root"]')
    const input = w.find('[data-test="ms-input"]')
    expect(root.classes()).toContain('w-80')
    expect(root.attributes('style')).toContain('color: red')
    expect(root.attributes('id')).toBeUndefined()
    expect(input.attributes('id')).toBe('groups')
    expect(input.attributes('name')).toBe('groups')
    expect(input.attributes('aria-labelledby')).toBe('lbl')
    expect(input.classes()).not.toContain('w-80')
  })
  it('ariaLabel names the input', () => {
    expect(mountMs({ ariaLabel: 'Groups' }).find('[data-test="ms-input"]').attributes('aria-label')).toBe('Groups')
  })
  it('the error is linked with aria-describedby (merged with the caller one)', async () => {
    const w = mountMs({ options: [], freeText: true, validate: () => false }, { 'aria-describedby': 'hint' })
    const input = w.find('[data-test="ms-input"]')
    expect(input.attributes('aria-describedby')).toBe('hint')
    await input.setValue('x')
    await input.trigger('keydown', { key: 'Enter' })
    const errId = w.find('[data-test="ms-error"]').attributes('id')
    expect(errId).toBeTruthy()
    expect(input.attributes('aria-describedby')).toBe(`hint ${errId}`)
  })
  it('aria-controls only while the list is rendered', async () => {
    const w = mountMs()
    const input = w.find('[data-test="ms-input"]')
    expect(input.attributes('aria-controls')).toBeUndefined()
    expect(w.find('[data-test="ms-toggle"]').attributes('aria-controls')).toBeUndefined()
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    expect(input.attributes('aria-controls')).toBe(w.find('[data-test="ms-list"]').attributes('id'))
    expect(w.find('[data-test="ms-toggle"]').attributes('aria-controls')).toBe(w.find('[data-test="ms-list"]').attributes('id'))
  })
  it('free text with number values adds Number(v) and rejects NaN', async () => {
    const w = mountMs({ options: [{ value: 1, label: 'One' }], freeText: true })
    const input = w.find('[data-test="ms-input"]')
    await input.setValue('42')
    await input.trigger('keydown', { key: 'Enter' })
    expect(last(w)).toEqual([42])
    await input.setValue('4x')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.find('[data-test="ms-error"]').exists()).toBe(true)
    expect(w.emitted('update:modelValue')!.length).toBe(1)
  })
  it('numeric prop forces number free text without options', async () => {
    const w = mountMs({ options: [], freeText: true, numeric: true })
    const input = w.find('[data-test="ms-input"]')
    await input.setValue('7')
    await input.trigger('keydown', { key: 'Enter' })
    expect(last(w)).toEqual([7])
  })
  it('Enter on text that matches an option label (case-insensitive) adds its value', async () => {
    const w = mountMs()
    const input = w.find('[data-test="ms-input"]')
    await input.setValue('beta')
    await input.trigger('keydown', { key: 'Enter' })
    expect(last(w)).toEqual(['b'])
    expect((input.element as HTMLInputElement).value).toBe('')
    await input.setValue('BETA')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')!.length).toBe(1)
  })
  it('focus leaving the component closes the list; focus moving inside keeps it', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const w = mountMs({ modelValue: ['a'] })
    await w.find('[data-test="ms-toggle"]').trigger('mousedown')
    expect(w.find('[data-test="ms-list"]').exists()).toBe(true)
    await w.find('[data-test="ms-input"]').trigger('focusout', { relatedTarget: w.find('[data-test="ms-chip-remove"]').element })
    expect(w.find('[data-test="ms-list"]').exists()).toBe(true)
    await w.find('[data-test="ms-input"]').trigger('focusout', { relatedTarget: outside })
    expect(w.find('[data-test="ms-list"]').exists()).toBe(false)
  })
})

describe('TreeSelect (review fixes)', () => {
  const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]
  const mountTree = (props: Record<string, unknown> = {}) =>
    mount(TreeSelect, { props: { nodes, dataTest: 'tree', modelValue: [], ...props }, attachTo: document.body, ...g })
  const item = (w: ReturnType<typeof mountTree>, id: string) => w.find(`[data-test="tree-node"][data-id="${id}"]`)

  it('tree is multiselectable and takes ariaLabel', () => {
    const tree = mountTree({ ariaLabel: 'Groups' }).find('[role="tree"]')
    expect(tree.attributes('aria-multiselectable')).toBe('true')
    expect(tree.attributes('aria-label')).toBe('Groups')
  })
  it('a click on a checkbox moves the tab stop to its row', async () => {
    const w = mountTree()
    expect(item(w, 'a').attributes('tabindex')).toBe('0')
    await item(w, 'c').find('[data-test="tree-check"]').trigger('click')
    expect(item(w, 'c').attributes('tabindex')).toBe('0')
    expect(item(w, 'a').attributes('tabindex')).toBe('-1')
  })
  it('focus landing on a checkbox moves the tab stop to its row', async () => {
    const w = mountTree()
    await item(w, 'b').find('[data-test="tree-check"]').trigger('focusin')
    expect(item(w, 'b').attributes('tabindex')).toBe('0')
  })
})

describe('SecretField (review fixes)', () => {
  it('merges the caller aria-describedby with the error id', () => {
    const w = mount(SecretField, { props: { dataTest: 'sec', id: 'pw', error: 'Required', modelValue: '' }, attrs: { 'aria-describedby': 'pw-desc' }, ...g })
    expect(w.find('[data-test="sec"]').attributes('aria-describedby')).toBe('pw-desc pw-error')
  })
  it('keeps the caller aria-invalid / aria-describedby when there is no error prop', () => {
    const w = mount(SecretField, { props: { dataTest: 'sec', modelValue: '' }, attrs: { 'aria-invalid': 'true', 'aria-describedby': 'msg' }, ...g })
    const input = w.find('[data-test="sec"]')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toBe('msg')
  })
  it('inside FormControl: the form ids and invalid state reach the input', async () => {
    const { Form, FormField, FormItem, FormControl } = await import('@/components/ui/form')
    const Host = defineComponent({
      setup: () => () =>
        vh(Form, { initialErrors: { pw: 'Too short' } }, () =>
          vh(FormField, { name: 'pw' }, () => vh(FormItem, () => vh(FormControl, () => vh(SecretField, { dataTest: 'sec', modelValue: '' })))),
        ),
    })
    const w = mount(Host, g)
    await flushPromises()
    const input = w.find('[data-test="sec"]')
    expect(input.attributes('id')).toMatch(/-form-item$/)
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toMatch(/-form-item-description .*-form-item-message$/)
  })
})

describe('CopyField (review fixes)', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('ids come from useId (two fields with the same dataTest do not collide)', () => {
    const Host = defineComponent({ setup: () => () => vh('div', [vh(CopyField, { value: 'x', label: 'L' }), vh(CopyField, { value: 'y', label: 'L' })]) })
    const w = mount(Host, g)
    const ids = w.findAll('[data-test="copy-field"]').map((i) => i.attributes('id'))
    expect(ids[0]).toBeTruthy()
    expect(ids[0]).not.toBe(ids[1])
    expect(w.findAll('label').map((l) => l.attributes('for'))).toEqual(ids)
  })
  it('a rejected clipboard write falls back to execCommand before "Error"', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    const exec = vi.fn(() => true)
    document.execCommand = exec
    const w = mount(CopyField, { props: { value: 'abc' }, attachTo: document.body, ...g })
    await w.find('[data-test="copy-field-copy"]').trigger('click')
    await flushPromises()
    expect(exec).toHaveBeenCalledWith('copy')
    expect(h.success).toHaveBeenCalledWith('Copied', { duration: 2000 })
    expect(h.error).not.toHaveBeenCalled()
  })
})

describe('BarChart (review fixes)', () => {
  it('y domain is [0, max || 1]', async () => {
    const { VisXYContainer } = await import('@unovis/vue')
    const zero = mount(BarChart, { props: { labels: ['a', 'b'], values: [0, 0], seriesLabel: 'S' }, ...g })
    expect(zero.findComponent(VisXYContainer).vm.$attrs['y-domain']).toEqual([0, 1])
    const some = mount(BarChart, { props: { labels: ['a', 'b'], values: [2, 7], seriesLabel: 'S' }, ...g })
    expect(some.findComponent(VisXYContainer).vm.$attrs['y-domain']).toEqual([0, 7])
  })
})

describe('EnterpriseGate (review fixes)', () => {
  const httpErr = (status: number) =>
    new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data: {}, headers: {}, config: { headers: new AxiosHeaders() } })
  beforeEach(() => setActivePinia(createPinia()))
  it('a 404 without requireEnterprise falls through to the slot', () => {
    const w = mount(EnterpriseGate, { props: { error: httpErr(404) }, slots: { default: () => vh('p', { 'data-test': 'child' }, 'page') }, ...g })
    expect(w.find('[data-test="enterprise-gate-missing"]').exists()).toBe(false)
    expect(w.find('[data-test="child"]').exists()).toBe(true)
  })
})
