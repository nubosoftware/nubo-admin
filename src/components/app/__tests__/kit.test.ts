import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import PageHeader from '@/components/app/PageHeader.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import { useConfirm } from '@/composables/useConfirm'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import i18n from '@/i18n'

describe('PageHeader', () => {
  it('renders title, subtitle and actions slot', () => {
    const w = mount(PageHeader, {
      props: { title: 'Users', subtitle: 'All users' },
      slots: { actions: '<button id="a">Add</button>' },
    })
    expect(w.text()).toContain('Users')
    expect(w.text()).toContain('All users')
    expect(w.find('#a').exists()).toBe(true)
  })
})

describe('StatusBadge', () => {
  it.each([
    ['ok', 'bg-success'],
    ['warn', 'bg-warning'],
    ['bad', 'bg-destructive'],
    ['neutral', 'bg-muted-foreground'],
  ] as const)('tone %s applies %s', (tone, cls) => {
    const w = mount(StatusBadge, { props: { tone, label: 'Up' } })
    expect(w.text()).toContain('Up')
    expect(w.html()).toContain(cls)
  })
})

describe('EmptyState', () => {
  it('renders title, description and action slot', () => {
    const w = mount(EmptyState, {
      props: { title: 'Nothing', description: 'Add one' },
      slots: { action: '<button id="x">Go</button>' },
    })
    expect(w.text()).toContain('Nothing')
    expect(w.text()).toContain('Add one')
    expect(w.find('#x').exists()).toBe(true)
  })
})

describe('useConfirm', () => {
  const mountDialog = () => {
    const Host = defineComponent({ render: () => h(ConfirmDialog) })
    return mount(Host, { attachTo: document.body })
  }
  const q = (sel: string) => document.body.querySelector(sel) as HTMLElement | null
  const byText = (t: string) =>
    [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) as HTMLElement

  it('resolves true on confirm', async () => {
    const w = mountDialog()
    const p = useConfirm()({ title: 'Delete?', confirmText: 'Yes', destructive: true })
    await nextTick()
    expect(document.body.textContent).toContain('Delete?')
    byText('Yes').click()
    await expect(p).resolves.toBe(true)
    w.unmount()
  })

  it('resolves false on cancel', async () => {
    const w = mountDialog()
    const p = useConfirm()({ title: 'Delete?' })
    await nextTick()
    byText('Cancel').click()
    await expect(p).resolves.toBe(false)
    w.unmount()
  })

  it('has the confirm-dialog / confirm-ok / confirm-cancel hooks (GAP-A18/B5)', async () => {
    const w = mountDialog()
    const p = useConfirm()({ title: 'Delete?', confirmText: 'Yes' })
    await nextTick()
    expect(q('[data-test="confirm-dialog"]')?.textContent).toContain('Delete?')
    expect(q('[data-test="confirm-cancel"]')?.textContent?.trim()).toBe('Cancel')
    expect(q('[data-test="confirm-ok"]')?.textContent?.trim()).toBe('Yes')
    q('[data-test="confirm-ok"]')!.click()
    await expect(p).resolves.toBe(true)
    w.unmount()
  })

  it('resolves false on Escape', async () => {
    const w = mountDialog()
    const p = useConfirm()({ title: 'Delete?' })
    await nextTick()
    const el = q('[role="alertdialog"]')!
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await expect(p).resolves.toBe(false)
    w.unmount()
  })
})

describe('DataTableToolbar search (GAP-A20)', () => {
  const type = async (w: ReturnType<typeof mount>, v: string) => {
    await w.find('input[data-test="t-search"]').setValue(v)
    vi.advanceTimersByTime(300)
  }
  const emitted = (w: ReturnType<typeof mount>) => (w.emitted('update:modelValue') ?? []).map((e) => e[0])

  it('client tables (default): filters from 1 character and re-filters when the query shrinks or clears', async () => {
    vi.useFakeTimers()
    const w = mount(DataTableToolbar, { props: { modelValue: '', dataTest: 't' }, global: { plugins: [i18n] } })
    for (const v of ['a', 'ab', 'a', '']) await type(w, v)
    expect(emitted(w)).toEqual(['a', 'ab', 'a', ''])
    vi.useRealTimers()
  })
  it('minLength 2 (server search): 1 character is not sent, "ab" -> "a" clears', async () => {
    vi.useFakeTimers()
    const w = mount(DataTableToolbar, { props: { modelValue: '', dataTest: 't', minLength: 2 }, global: { plugins: [i18n] } })
    for (const v of ['a', 'ab', 'a']) await type(w, v)
    expect(emitted(w)).toEqual(['ab', ''])
    vi.useRealTimers()
  })
  it('the parent handing the emitted value back keeps the typed text ("ab" -> Backspace -> "a" stays in the box)', async () => {
    vi.useFakeTimers()
    const w = mount(DataTableToolbar, { props: { modelValue: '', dataTest: 't', minLength: 2 }, global: { plugins: [i18n] } })
    const input = w.find('input[data-test="t-search"]')
    await type(w, 'ab')
    await w.setProps({ modelValue: 'ab' })
    await type(w, 'a')
    expect(emitted(w)).toEqual(['ab', ''])
    await w.setProps({ modelValue: '' })
    expect((input.element as HTMLInputElement).value).toBe('a')
    // a value from outside (e.g. restored page state) still replaces the text
    await w.setProps({ modelValue: 'zz' })
    expect((input.element as HTMLInputElement).value).toBe('zz')
    vi.useRealTimers()
  })
})
