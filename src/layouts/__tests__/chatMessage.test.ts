import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const md = vi.hoisted(() => ({ calls: 0 }))
vi.mock('@/lib/markdown', async (orig) => {
  const real = await orig<typeof import('@/lib/markdown')>()
  return {
    ...real,
    renderMarkdown: (s: string) => {
      md.calls++
      return real.renderMarkdown(s)
    },
  }
})

import ChatMessage from '@/layouts/chat/ChatMessage.vue'
import i18n from '@/i18n'
import type { UiChatMessage } from '@/stores/chat'

let w: VueWrapper | undefined
const bot = (content: string): UiChatMessage => ({ id: 1, sender: 'bot', content, started: true })
function mountMsg(content: string, streaming: boolean) {
  w = mount(ChatMessage, { attachTo: document.body, props: { message: bot(content), streaming }, global: { plugins: [i18n] } })
  return w
}
const text = () => w!.find('.chat-md').text()

beforeEach(() => {
  vi.useFakeTimers()
  md.calls = 0
})
afterEach(() => {
  w?.unmount()
  w = undefined
  vi.useRealTimers()
})

describe('ChatMessage: markdown while streaming (M8)', () => {
  it('renders at most once per ~100 ms while streaming, the latest text each time', async () => {
    mountMsg('a', true)
    expect(text()).toBe('a')
    const base = md.calls
    for (const c of ['ab', 'abc', 'abcd', 'abcde']) {
      await w!.setProps({ message: bot(c) })
      vi.advanceTimersByTime(10)
    }
    await flushPromises()
    expect(md.calls).toBe(base)
    expect(text()).toBe('a')
    vi.advanceTimersByTime(100)
    await flushPromises()
    expect(text()).toBe('abcde')
    expect(md.calls).toBe(base + 1)
  })

  it('renders the final text at once when streaming ends (done / stop)', async () => {
    mountMsg('a', true)
    await w!.setProps({ message: bot('a **b**') })
    await w!.setProps({ message: bot('a **b** c'), streaming: false })
    await flushPromises()
    expect(text()).toBe('a b c')
    expect(w!.find('strong').text()).toBe('b')
    // no late timer render after that
    const n = md.calls
    vi.advanceTimersByTime(500)
    await flushPromises()
    expect(md.calls).toBe(n)
  })

  it('not streaming: every change renders at once', async () => {
    mountMsg('x', false)
    await w!.setProps({ message: bot('y') })
    await flushPromises()
    expect(text()).toBe('y')
  })
})

describe('ChatMessage: code copy button (M8)', () => {
  it('shows "Copied", and the reset timer is cleared on unmount', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mountMsg('```\nnpm ci\n```', false)
    await flushPromises()
    const btn = w!.find('[data-test="chat-copy-code"]')
    await btn.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('npm ci\n')
    expect(btn.text()).toBe('Copied')
    expect(vi.getTimerCount()).toBe(1)
    w!.unmount()
    w = undefined
    expect(vi.getTimerCount()).toBe(0)
  })
})
