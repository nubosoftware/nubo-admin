import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, ref } from 'vue'
import i18n from '@/i18n'
import ActionDialog from '@/components/app/ActionDialog.vue'
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useActions } from '@/composables/useActions'
import { useConfirm } from '@/composables/useConfirm'

// Real dialogs, no mocks: a page dialog is open when a confirm/action dialog opens on top of it.
enableAutoUnmount(afterEach)
beforeEach(() => { document.body.innerHTML = '' })

const pageOpen = ref(true)
function mountAll() {
  const Host = {
    setup: () => () => [
      h(ActionDialog),
      h(ConfirmDialog),
      h(Dialog, { open: pageOpen.value, 'onUpdate:open': (v: boolean) => (pageOpen.value = v) }, () =>
        h(DialogContent, { 'data-test': 'page-dlg' }, () => [h(DialogTitle, () => 'Pick'), h(DialogDescription, () => 'd')]),
      ),
    ],
  }
  return mount(Host, { attachTo: document.body, global: { plugins: [i18n] } })
}
const overlays = () => [...document.querySelectorAll<HTMLElement>('[data-slot$="dialog-overlay"]')]
const dimmed = () => overlays().filter((o) => !o.className.includes('bg-transparent'))
const z = (el: Element | null) => Number(/(?:^|\s)z-\[?(\d+)\]?/.exec(el?.className ?? '')?.[1])

describe('confirm/action dialogs over an open dialog', () => {
  it('an action dialog renders above the open dialog with a single dim layer', async () => {
    pageOpen.value = true
    mountAll()
    await flushPromises()
    expect(dimmed()).toHaveLength(1)
    const p = useActions()({ title: 'Add App', actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'install', label: 'Install' }] })
    await flushPromises()
    const action = document.querySelector('[data-test="action-dialog"]')
    const page = document.querySelector('[data-test="page-dlg"]')
    expect(z(action)).toBeGreaterThan(z(page))
    expect(overlays().length).toBe(2)
    expect(dimmed()).toHaveLength(1)
    document.querySelector<HTMLElement>('[data-test="action-dialog-install"]')!.click()
    await expect(p).resolves.toBe('install')
  })
  it('a confirm dialog renders above the open dialog with a single dim layer', async () => {
    pageOpen.value = true
    mountAll()
    await flushPromises()
    const p = useConfirm()({ title: 'Sure?' })
    await flushPromises()
    const dlg = document.querySelector('[role="alertdialog"]')
    expect(z(dlg)).toBeGreaterThan(z(document.querySelector('[data-test="page-dlg"]')))
    expect(dimmed()).toHaveLength(1)
    dlg!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await expect(p).resolves.toBe(false)
    expect(pageOpen.value).toBe(true) // only the top dialog closed
  })
  it('alone, a confirm dialog still dims the page', async () => {
    pageOpen.value = false
    mountAll()
    await flushPromises()
    void useConfirm()({ title: 'Sure?' })
    await flushPromises()
    expect(dimmed()).toHaveLength(1)
  })
})
