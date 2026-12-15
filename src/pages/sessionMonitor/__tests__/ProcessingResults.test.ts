import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ProcessingResults from '../ProcessingResults.vue'
import i18n from '@/i18n'
import type { ProcessingItem } from '../sessionView'

const items: ProcessingItem[] = Array.from({ length: 30 }, (_, i) => ({ action: `Step ${i}`, intent: '', ts: i * 10_000 }))

describe('ProcessingResults', () => {
  const restore: (() => void)[] = []
  afterEach(() => restore.splice(0).forEach((f) => f()))

  function fakeLayout() {
    // jsdom has no layout: each item is 50 px tall, stacked; the list shows 200 px.
    const scroll = new WeakMap<Element, number>()
    const define = (proto: object, key: string, desc: PropertyDescriptor) => {
      const prev = Object.getOwnPropertyDescriptor(proto, key)
      Object.defineProperty(proto, key, { configurable: true, ...desc })
      restore.push(() => (prev ? Object.defineProperty(proto, key, prev) : delete (proto as Record<string, unknown>)[key]))
    }
    define(HTMLElement.prototype, 'offsetTop', {
      get(this: HTMLElement) {
        const li = this.closest('li')
        return li ? [...li.parentElement!.children].indexOf(li) * 50 : 0
      },
    })
    define(HTMLElement.prototype, 'offsetHeight', { get: () => 50 })
    define(Element.prototype, 'clientHeight', { get: () => 200 })
    define(Element.prototype, 'scrollTop', {
      get(this: Element) {
        return scroll.get(this) ?? 0
      },
      set(this: Element, v: number) {
        scroll.set(this, v)
      },
    })
  }

  it('scrolls the list (not the page) so the active item is visible', async () => {
    fakeLayout()
    const intoView = vi.fn()
    Element.prototype.scrollIntoView = intoView
    // newest first: the active item is at the top of the visible part
    const w = mount(ProcessingResults, { props: { items, currentTs: 290_000 }, global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    const list = w.find('[data-test="sv-processing-list"]').element
    expect(list.scrollTop).toBe(0)
    // the admin scrolled the list down; the next frame brings the active item back into view inside the list
    list.scrollTop = 600
    await w.setProps({ currentTs: 200_001 })
    await flushPromises()
    expect(w.findAll('[data-active="true"]')[0]!.text()).toContain('Step 20')
    expect(list.scrollTop).toBe(0)
    expect(intoView).not.toHaveBeenCalled()
    w.unmount()
  })

  it('empty state before the first result', async () => {
    const w = mount(ProcessingResults, { props: { items, currentTs: -1 }, global: { plugins: [i18n] } })
    expect(w.find('[data-test="sv-processing-empty"]').text()).toContain('No processing results up to this frame')
  })
})
