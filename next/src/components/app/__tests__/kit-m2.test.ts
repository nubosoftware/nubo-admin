import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h as vh, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({ post: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('@/api/client', () => ({ api: { get: vi.fn(), post: h.post, put: vi.fn(), del: vi.fn() } }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))

import i18n from '@/i18n'
import UploadProgress from '@/components/app/UploadProgress.vue'
import FileUploadField from '@/components/app/FileUploadField.vue'
import DescriptionList from '@/components/app/DescriptionList.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import Combobox from '@/components/app/Combobox.vue'
import AsyncAutocomplete from '@/components/app/AsyncAutocomplete.vue'
import ActionDialog from '@/components/app/ActionDialog.vue'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import { stickyToast } from '@/components/app/stickyToast'
import { useActions } from '@/composables/useActions'
import { computeRange } from '@/lib/dateRanges'

enableAutoUnmount(afterEach)
const g = { global: { plugins: [i18n] } }
const body = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const bodyAll = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${sel}"]`)]
beforeEach(() => { document.body.innerHTML = ''; h.post.mockReset(); h.success.mockReset(); h.error.mockReset() })

describe('UploadProgress', () => {
  const bar = (w: ReturnType<typeof mount>) => w.find('[data-test="upload-progress-bar"]').attributes('style')
  it('maps phases: upload 0-50, server 50-100, done 100', () => {
    expect(bar(mount(UploadProgress, { props: { phase: 'upload', pct: 100 }, ...g }))).toContain('width: 50%')
    expect(bar(mount(UploadProgress, { props: { phase: 'upload', pct: 40 }, ...g }))).toContain('width: 20%')
    expect(bar(mount(UploadProgress, { props: { phase: 'server', pct: 0 }, ...g }))).toContain('width: 50%')
    expect(bar(mount(UploadProgress, { props: { phase: 'server', pct: 100 }, ...g }))).toContain('width: 100%')
    expect(bar(mount(UploadProgress, { props: { phase: 'done', pct: 0 }, ...g }))).toContain('width: 100%')
  })
  it('shows the message and the error tone', () => {
    const w = mount(UploadProgress, { props: { phase: 'error', pct: 10, message: 'Bad apk' }, ...g })
    expect(w.text()).toContain('Bad apk')
    expect(w.find('[data-test="upload-progress-bar"]').classes()).toContain('bg-destructive')
  })
})

describe('FileUploadField', () => {
  function pickFile(w: ReturnType<typeof mount>, f: File) {
    const input = w.find('[data-test="f-input"]')
    Object.defineProperty(input.element, 'files', { value: [f], configurable: true })
    return input.trigger('change')
  }
  it('sets the model and shows name + size', async () => {
    const w = mount(FileUploadField, { props: { accept: '.apk', dataTest: 'f' }, ...g })
    expect(w.find('[data-test="f-input"]').attributes('accept')).toBe('.apk')
    await pickFile(w, new File([new Uint8Array(2048)], 'app.apk'))
    expect((w.emitted('update:modelValue')![0]![0] as File).name).toBe('app.apk')
    await w.setProps({ modelValue: new File([new Uint8Array(2048)], 'app.apk') })
    expect(w.find('[data-test="f-name"]').text()).toContain('app.apk')
    expect(w.find('[data-test="f-name"]').text()).toContain('2.0 kb')
  })
  it('rejects files over maxBytes', async () => {
    const w = mount(FileUploadField, { props: { accept: '.apk', maxBytes: 10, dataTest: 'f' }, ...g })
    await pickFile(w, new File([new Uint8Array(100)], 'big.apk'))
    expect(w.emitted('update:modelValue')?.some(([v]) => v !== null) ?? false).toBe(false)
    expect(w.find('[data-test="f-error"]').exists()).toBe(true)
  })
  it('clear resets', async () => {
    const w = mount(FileUploadField, { props: { accept: '.apk', modelValue: new File(['a'], 'a.apk'), dataTest: 'f' }, ...g })
    await w.find('[data-test="f-clear"]').trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual([null])
  })
})

describe('stickyToast', () => {
  it('never auto-dismisses and has a close button', () => {
    stickyToast({ title: 'Done', description: 'd', tone: 'success' })
    expect(h.success).toHaveBeenCalledWith('Done', { description: 'd', duration: Infinity, closeButton: true })
    stickyToast({ title: 'Bad', tone: 'error' })
    expect(h.error).toHaveBeenCalledWith('Bad', expect.objectContaining({ duration: Infinity, closeButton: true }))
  })
})

describe('DescriptionList', () => {
  it('renders items, mono, and dash for empty', () => {
    const w = mount(DescriptionList, { props: { items: [{ label: 'IP', value: '1.2.3.4', mono: true }, { label: 'X', value: '' }] } })
    expect(w.findAll('[data-test="description-item"]')).toHaveLength(2)
    expect(w.find('dd').classes()).toContain('font-mono')
    expect(w.findAll('dd')[1]!.text()).toBe('—')
  })
})

describe('computeRange (inv 4.3, fixed now)', () => {
  const now = new Date(2026, 11, 10, 15, 30) // 10 Dec 2026 local
  it.each([
    ['today', '2026-12-10', '2026-12-10'],
    ['last7', '2026-12-03', '2026-12-10'],
    ['thisMonth', '2026-12-01', '2026-12-10'],
    ['lastMonth', '2026-11-10', '2026-12-10'],
    ['thisYear', '2026-01-01', '2026-12-10'],
    ['last12', '2025-12-10', '2026-12-10'],
  ] as const)('%s', (p, from, to) => expect(computeRange(p, now)).toEqual({ preset: p, from, to }))
  it('custom keeps bounds', () => {
    expect(computeRange('custom', now, { from: '2026-01-02', to: '2026-01-05' })).toEqual({ preset: 'custom', from: '2026-01-02', to: '2026-01-05' })
  })
  it('month-end clamps like moment (31 Mar -> 28 Feb)', () => {
    expect(computeRange('lastMonth', new Date(2026, 2, 31)).from).toBe('2026-02-28')
  })
})

describe('DateRangeSelect', () => {
  it('shows two date pickers only for custom', async () => {
    const w = mount(DateRangeSelect, { props: { modelValue: { preset: 'lastMonth', from: '2026-11-10', to: '2026-12-10' } }, ...g })
    expect(w.find('[data-test="daterange-from"]').exists()).toBe(false)
    await w.setProps({ modelValue: { preset: 'custom', from: '2026-01-01', to: '2026-01-31' } })
    expect((w.find('[data-test="daterange-from"]').element as HTMLInputElement).value).toBe('2026-01-01')
    expect(w.find('[data-test="daterange-to"]').exists()).toBe(true)
  })
  it('editing a custom bound emits the range', async () => {
    const w = mount(DateRangeSelect, { props: { modelValue: { preset: 'custom', from: '2026-01-01', to: '2026-01-31' } }, ...g })
    await w.find('[data-test="daterange-to"]').setValue('2026-02-01')
    expect(w.emitted('update:modelValue')![0]).toEqual([{ preset: 'custom', from: '2026-01-01', to: '2026-02-01' }])
  })
})

describe('Combobox', () => {
  const normalize = (v: string) => (/^\s*\d+\s*\(/.test(v) ? v.split('(')[0]!.trim() : v.trim())
  const validate = (v: string) => (v === 'All' || /^\d+$/.test(v) ? null : 'Port number is not valid')
  const items = ['All', '22 (SSH)', '80 (HTTP)', '443 (HTTPS)', '8080 (HTTP-alt)']
  const opts = () => bodyAll('cb-option').map((e) => e.textContent!.trim())
  const mountCb = (props: Record<string, unknown> = {}) =>
    mount(Combobox, {
      props: { items, normalize, dataTest: 'cb', modelValue: '', ...props, 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }) },
      attachTo: document.body,
      ...g,
    })
  let w: ReturnType<typeof mountCb>
  it('focus does not open the list; the chevron toggles it', async () => {
    w = mountCb()
    const input = w.find('[data-test="cb"]')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('focus')
    expect(body('cb-list')).toBeNull()
    await w.find('[data-test="cb-toggle"]').trigger('mousedown')
    expect(body('cb-list')!.getAttribute('role')).toBe('listbox')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(input.attributes('aria-controls')).toBe(body('cb-list')!.id)
    expect(bodyAll('cb-option').every((o) => o.getAttribute('role') === 'option')).toBe(true)
    expect(opts()).toEqual(items)
    await w.find('[data-test="cb-toggle"]').trigger('mousedown')
    expect(body('cb-list')).toBeNull()
  })
  it('picking a preset (click, not mousedown) normalises "80 (HTTP)" to "80"', async () => {
    w = mountCb()
    await w.find('[data-test="cb-toggle"]').trigger('mousedown')
    const opt = w.findAll('[data-test="cb-option"]')[2]!
    await opt.trigger('mousedown')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await opt.trigger('click')
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['80'])
    expect(body('cb-list')).toBeNull()
  })
  it('ArrowDown opens the list; arrows + Enter pick', async () => {
    w = mountCb()
    const input = w.find('[data-test="cb"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(opts()).toEqual(items)
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(input.attributes('aria-activedescendant')).toBe(bodyAll('cb-option')[0]!.id)
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['22'])
    expect(body('cb-list')).toBeNull()
  })
  it('typing opens and filters by prefix; no match shows no list', async () => {
    w = mountCb()
    const input = w.find('[data-test="cb"]')
    await input.setValue('8')
    expect(opts()).toEqual(['80 (HTTP)', '8080 (HTTP-alt)'])
    await input.setValue('808')
    expect(opts()).toEqual(['8080 (HTTP-alt)'])
    await input.setValue('70000')
    expect(body('cb-list')).toBeNull()
  })
  it('typed free text is normalised on Enter and validated', async () => {
    w = mountCb({ items: [], validate })
    const input = w.find('[data-test="cb"]')
    await input.setValue('abc')
    await input.trigger('keydown.enter')
    expect(w.find('[data-test="cb-error"]').text()).toBe('Port number is not valid')
    await w.setProps({ modelValue: '443' })
    expect(w.find('[data-test="cb-error"]').exists()).toBe(false)
  })
  it('Escape closes only the list; the dialog stays open, a second Escape closes it', async () => {
    const { Dialog, DialogContent, DialogDescription, DialogTitle } = await import('@/components/ui/dialog')
    const open = ref(true)
    const port = ref('')
    const Host = {
      setup: () => () =>
        vh(Dialog, { open: open.value, 'onUpdate:open': (v: boolean) => (open.value = v) }, () =>
          vh(DialogContent, { 'data-test': 'dlg' }, () => [
            vh(DialogTitle, () => 'T'),
            vh(DialogDescription, () => 'D'),
            vh(Combobox, { items, dataTest: 'cb', modelValue: port.value, 'onUpdate:modelValue': (v: string) => (port.value = v) }),
          ]),
        ),
    }
    mount(Host, { attachTo: document.body, ...g })
    await flushPromises()
    const input = body('cb')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(body('cb-list')).not.toBeNull()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(body('cb-list')).toBeNull()
    expect(open.value).toBe(true)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(open.value).toBe(false)
  })
})

describe('AsyncAutocomplete', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  it('debounces, shows loading, lists results, picks, clears', async () => {
    let resolve!: (v: string[]) => void
    const load = vi.fn(() => new Promise<string[]>((r) => { resolve = r }))
    const w = mount(AsyncAutocomplete, { props: { load, debounceMs: 100, modelValue: '', dataTest: 'ac', 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }) }, ...g })
    await w.find('[data-test="ac"]').setValue('gi')
    await w.find('[data-test="ac"]').setValue('gim')
    expect(load).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('gim')
    expect(w.find('[data-test="ac-loading"]').exists()).toBe(true)
    resolve(['gimp', 'gimp-data'])
    await flushPromises()
    expect(w.find('[data-test="ac-loading"]').exists()).toBe(false)
    expect(w.findAll('[data-test="ac-option"]')).toHaveLength(2)
    await w.findAll('[data-test="ac-option"]')[0]!.trigger('mousedown')
    expect((w.find('[data-test="ac"]').element as HTMLInputElement).value).toBe('gimp')
    await w.find('[data-test="ac-clear"]').trigger('mousedown')
    expect((w.find('[data-test="ac"]').element as HTMLInputElement).value).toBe('')
  })
  it('drops stale responses', async () => {
    const resolvers: ((v: string[]) => void)[] = []
    const load = vi.fn(() => new Promise<string[]>((r) => { resolvers.push(r) }))
    const w = mount(AsyncAutocomplete, { props: { load, debounceMs: 10, modelValue: '', dataTest: 'ac' }, ...g })
    await w.find('[data-test="ac"]').setValue('a')
    await vi.advanceTimersByTimeAsync(10)
    await w.find('[data-test="ac"]').setValue('ab')
    await vi.advanceTimersByTimeAsync(10)
    resolvers[1]!(['new'])
    await flushPromises()
    resolvers[0]!(['old'])
    await flushPromises()
    expect(w.findAll('[data-test="ac-option"]').map((o) => o.text())).toEqual(['new'])
  })
})

describe('ActionDialog / useActions', () => {
  function mountDialog() {
    return mount(defineComponent({ render: () => vh(ActionDialog) }), { attachTo: document.body, ...g })
  }
  const actions = [{ id: 'a', label: 'Do A' }, { id: 'b', label: 'Do B', variant: 'destructive' as const }, { id: 'c', label: 'Not now' }]
  it('resolves the chosen id', async () => {
    mountDialog()
    const p = useActions()({ title: 'Pick', description: 'which?', actions })
    await nextTick(); await flushPromises()
    expect(document.body.textContent).toContain('which?')
    expect(bodyAll('action-dialog-a').length + bodyAll('action-dialog-b').length).toBe(2)
    body('action-dialog-b')!.click()
    await expect(p).resolves.toBe('b')
  })
  it('resolves null when dismissed (Escape)', async () => {
    mountDialog()
    const p = useActions()({ title: 'Pick', actions })
    await nextTick(); await flushPromises()
    document.querySelector('[data-test="action-dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await expect(p).resolves.toBeNull()
  })
  it('a superseded request resolves null and the new one its choice', async () => {
    mountDialog()
    const q = useActions()({ title: 'Second', actions })
    const r = useActions()({ title: 'Third', actions })
    await expect(q).resolves.toBeNull()
    await nextTick(); await flushPromises()
    body('action-dialog-c')!.click()
    await expect(r).resolves.toBe('c')
  })
})

describe('PickProfilesDialog', () => {
  const page = (n: number) => Array.from({ length: 5 }, (_, i) => ({ email: `u${n * 5 + i}@nubo0.com`, firstName: 'F', lastName: `L${n * 5 + i}` }))
  function setup() {
    const pinia = createPinia()
    setActivePinia(pinia)
    h.post.mockImplementation(async (_u: string, q: { offset: number }) => ({ status: '1', profiles: page(q.offset / 5), totalItems: 12 }))
    return pinia
  }
  it('keeps the selection across pages and passes it to assign()', async () => {
    const pinia = setup()
    const assign = vi.fn().mockResolvedValue(undefined)
    const w = mount(PickProfilesDialog, { props: { open: true, title: 'Add', assign }, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    bodyAll('addprofiles-table-select')[1]!.click()
    await flushPromises()
    body('addprofiles-table-next')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('u5@nubo0.com')
    bodyAll('addprofiles-table-select')[0]!.click()
    await flushPromises()
    body('addprofiles-table-prev')!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(assign).toHaveBeenCalledWith(['u1@nubo0.com', 'u5@nubo0.com'])
    expect(w.emitted('update:open')!.at(-1)).toEqual([false])
    expect(w.emitted('confirm')).toBeUndefined()
  })
  it('assign() resolving false keeps the dialog open', async () => {
    const pinia = setup()
    const assign = vi.fn().mockResolvedValue(false)
    const w = mount(PickProfilesDialog, { props: { open: true, title: 'Add', assign }, attachTo: document.body, global: { plugins: [pinia, i18n] } })
    await flushPromises()
    bodyAll('addprofiles-table-select')[0]!.click()
    await flushPromises()
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(assign).toHaveBeenCalled()
    expect(w.emitted('update:open')).toBeUndefined()
  })
})
