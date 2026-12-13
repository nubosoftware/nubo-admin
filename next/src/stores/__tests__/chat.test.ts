import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const listHistory = vi.fn()
const getChat = vi.fn()
const deleteChat = vi.fn()
const streamMessage = vi.fn()
vi.mock('@/api/chatbot', async (orig) => {
  const real = await orig<typeof import('@/api/chatbot')>()
  return {
    ...real,
    listHistory: (...a: unknown[]) => listHistory(...a),
    getChat: (...a: unknown[]) => getChat(...a),
    deleteChat: (...a: unknown[]) => deleteChat(...a),
    streamMessage: (...a: unknown[]) => streamMessage(...a),
  }
})

import { ChatHttpError } from '@/api/chatbot'
import { CHAT_WIDTH_DEFAULT, CHAT_WIDTH_MAX, CHAT_WIDTH_MIN, useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

const enc = new TextEncoder()

/** A Response whose body yields the chunks one per read; `hang` keeps it open after the last chunk. */
function sseResponse(chunks: string[], opts: { hang?: boolean } = {}) {
  let i = 0
  const body = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      await Promise.resolve()
      if (i < chunks.length) ctrl.enqueue(enc.encode(chunks[i++]!))
      else if (opts.hang) await new Promise(() => {})
      else ctrl.close()
    },
  })
  return new Response(body)
}
const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`

function deps(over: Partial<Parameters<ReturnType<typeof useChatStore>['send']>[1]> = {}) {
  return { context: () => ({ v: 1 }), navigate: vi.fn(() => null as string | null), ...over }
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  for (const f of [listHistory, getChat, deleteChat, streamMessage]) f.mockReset()
  listHistory.mockResolvedValue({ status: 1, history: [] })
})

describe('chat store: open and width persistence', () => {
  it('restores open/width from localStorage and clamps the width', () => {
    localStorage.setItem('chatbotOpen', 'true')
    localStorage.setItem('chatbotWidth', '5000')
    const c = useChatStore()
    expect(c.open).toBe(true)
    expect(c.width).toBe(CHAT_WIDTH_MAX)
  })

  it('defaults to closed and 380 px; a bad width falls back to the default', () => {
    localStorage.setItem('chatbotWidth', 'abc')
    const c = useChatStore()
    expect(c.open).toBe(false)
    expect(c.width).toBe(CHAT_WIDTH_DEFAULT)
    expect(CHAT_WIDTH_DEFAULT).toBe(380)
  })

  it('every open/close path writes chatbotOpen', () => {
    const c = useChatStore()
    c.toggle()
    expect(localStorage.getItem('chatbotOpen')).toBe('true')
    c.close()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
    c.setOpen(true)
    expect(localStorage.getItem('chatbotOpen')).toBe('true')
    c.toggle()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
  })

  it('setWidth clamps to 280–800 without saving; commitWidth saves', () => {
    const c = useChatStore()
    c.setWidth(100)
    expect(c.width).toBe(CHAT_WIDTH_MIN)
    expect(localStorage.getItem('chatbotWidth')).toBeNull()
    c.setWidth(500.6)
    c.commitWidth()
    expect(localStorage.getItem('chatbotWidth')).toBe('501')
  })
})

describe('chat store: B1 gate', () => {
  const setup = (perms: Record<string, string>, plugins: string[], auth = true) => {
    const s = useSessionStore()
    s.isAuthenticated = auth
    s.permissions = perms
    s.activePlugins = plugins
    return useChatStore()
  }
  it('enabled only with the session-monitor plugin AND @/ rw', () => {
    expect(setup({ '@/': 'rw' }, ['session-monitor']).enabled).toBe(true)
  })
  it('not for an org admin (/ rw) even with the plugin', () => {
    expect(setup({ '/': 'rw' }, ['session-monitor']).enabled).toBe(false)
  })
  it('not without the plugin', () => {
    expect(setup({ '@/': 'rw' }, ['other']).enabled).toBe(false)
  })
  it('not when logged out', () => {
    expect(setup({ '@/': 'rw' }, ['session-monitor'], false).enabled).toBe(false)
  })
})

describe('chat store: history', () => {
  it('loadHistory fills the list and tracks loading', async () => {
    listHistory.mockResolvedValue({ status: 1, history: [{ id: 'c1', title: 'One', timestamp: '2026-01-01T10:00:00Z' }] })
    const c = useChatStore()
    const p = c.loadHistory()
    expect(c.historyLoading).toBe(true)
    await p
    expect(c.historyLoading).toBe(false)
    expect(c.history.map((h) => h.id)).toEqual(['c1'])
    expect(c.historyError).toBe(false)
  })

  it('loadHistory failure sets historyError', async () => {
    listHistory.mockRejectedValue(new Error('x'))
    const c = useChatStore()
    await c.loadHistory()
    expect(c.historyError).toBe(true)
  })

  it('openChat loads the messages; non-user senders are bot', async () => {
    getChat.mockResolvedValue({
      status: 1,
      chat: { id: 'c1', title: 'T', timestamp: '', messages: [{ sender: 'user', content: 'hi', timestamp: '' }, { sender: 'assistant', content: 'yo', timestamp: '' }] },
    })
    const c = useChatStore()
    expect(await c.openChat('c1')).toBe(true)
    expect(getChat).toHaveBeenCalledWith('c1')
    expect(c.currentChat?.id).toBe('c1')
    expect(c.currentChat?.messages.map((m) => [m.sender, m.content])).toEqual([['user', 'hi'], ['bot', 'yo']])
  })

  it('removeChat deletes, drops the row, and starts a new chat when it was open', async () => {
    listHistory.mockResolvedValue({ status: 1, history: [{ id: 'c1', title: 'A', timestamp: '' }, { id: 'c2', title: 'B', timestamp: '' }] })
    getChat.mockResolvedValue({ status: 1, chat: { id: 'c1', title: 'A', timestamp: '', messages: [] } })
    deleteChat.mockResolvedValue({ status: 1 })
    const c = useChatStore()
    await c.loadHistory()
    await c.openChat('c1')
    await c.removeChat('c1')
    expect(deleteChat).toHaveBeenCalledWith('c1')
    expect(c.history.map((h) => h.id)).toEqual(['c2'])
    expect(c.currentChat?.id.startsWith('temp-')).toBe(true)
  })
})

describe('chat store: send', () => {
  it('streams init/text/done (split frames), replaces the temp id, refreshes history', async () => {
    const whole = frame({ type: 'init', content: { status: 1, chatId: 'srv-1' } }) + frame({ type: 'text', content: 'Hel' }) + frame({ type: 'text', content: 'lo ✓' }) + frame({ type: 'done', content: { chatId: 'srv-1' } })
    // split mid-JSON and mid-multibyte boundaries do not matter at string level here; split at odd offsets
    const parts = [whole.slice(0, 7), whole.slice(7, 50), whole.slice(50, 51), whole.slice(51)]
    streamMessage.mockResolvedValue(sseResponse(parts))
    const c = useChatStore()
    c.newChat()
    listHistory.mockClear()
    const d = deps()
    await c.send('  hi  ', d)
    expect(streamMessage).toHaveBeenCalledTimes(1)
    const arg = streamMessage.mock.calls[0]![0] as { chatId: string; message: string; context: unknown; signal: AbortSignal }
    expect(arg.chatId.startsWith('temp-')).toBe(true)
    expect(arg.message).toBe('hi')
    expect(arg.context).toEqual({ v: 1 })
    expect(arg.signal).toBeInstanceOf(AbortSignal)
    expect(c.currentChat!.id).toBe('srv-1')
    const [u, b] = c.currentChat!.messages
    expect(u).toMatchObject({ sender: 'user', content: 'hi' })
    expect(b).toMatchObject({ sender: 'bot', content: 'Hello ✓', started: true })
    expect(b!.status).toBeUndefined()
    expect(c.generating).toBe(false)
    expect(listHistory).toHaveBeenCalled()
  })

  it('second message goes to the real chat id', async () => {
    streamMessage.mockResolvedValueOnce(sseResponse([frame({ type: 'init', content: { chatId: 'srv-9' } }), frame({ type: 'done', content: {} })]))
    streamMessage.mockResolvedValueOnce(sseResponse([frame({ type: 'done', content: {} })]))
    const c = useChatStore()
    c.newChat()
    await c.send('a', deps())
    await c.send('b', deps())
    expect((streamMessage.mock.calls[1]![0] as { chatId: string }).chatId).toBe('srv-9')
  })

  it('navigate events call deps.navigate; an error result becomes a notice line; other events are ignored', async () => {
    streamMessage.mockResolvedValue(sseResponse([
      frame({ type: 'init', content: {} }),
      frame({ type: 'event', content: { event: 'tool-heartbeat', name: 'x' } }),
      frame({ type: 'event', content: { event: 'navigate', pageName: 'Profiles' } }),
      frame({ type: 'event', content: { event: 'navigate', pageName: 'Nope/1' } }),
      frame({ type: 'text', content: 'ok' }),
      frame({ type: 'done', content: {} }),
    ]))
    const navigate = vi.fn((p: string) => (p === 'Nope/1' ? "I can't open Nope" : null))
    const c = useChatStore()
    c.newChat()
    await c.send('go', deps({ navigate }))
    expect(navigate.mock.calls.map((x) => x[0])).toEqual(['Profiles', 'Nope/1'])
    const msgs = c.currentChat!.messages
    expect(msgs.find((m) => m.notice)?.content).toBe("I can't open Nope")
    expect(msgs.find((m) => m.sender === 'bot' && !m.notice)?.content).toBe('ok')
  })

  it('ChatHttpError → its text in the bubble', async () => {
    streamMessage.mockRejectedValue(new ChatHttpError(500, 'Internal server error'))
    const c = useChatStore()
    c.newChat()
    await c.send('x', deps())
    const b = c.currentChat!.messages[1]!
    expect(b.status).toBe('error')
    expect(b.errorText).toBe('Internal server error')
    expect(useUiStore().sessionExpired).toBe(false)
  })

  it('401 → session-expired flow', async () => {
    streamMessage.mockRejectedValue(new ChatHttpError(401, 'Unauthorized'))
    const c = useChatStore()
    c.newChat()
    await c.send('x', deps())
    expect(useUiStore().sessionExpired).toBe(true)
    expect(c.currentChat!.messages[1]!.errorKey).toBe('Your session has expired. Please log in again.')
  })

  it('network failure → "Couldn\'t reach the server"', async () => {
    streamMessage.mockRejectedValue(new TypeError('Failed to fetch'))
    const c = useChatStore()
    c.newChat()
    await c.send('x', deps())
    expect(c.currentChat!.messages[1]!.errorKey).toBe("Couldn't reach the server")
    expect(c.generating).toBe(false)
  })

  it('idle timeout → "No answer from the assistant for 60 seconds", partial text kept', async () => {
    streamMessage.mockResolvedValue(sseResponse([frame({ type: 'init', content: {} }), frame({ type: 'text', content: 'part' })], { hang: true }))
    const c = useChatStore()
    c.newChat()
    await c.send('x', deps({ idleTimeoutMs: 30 }))
    const b = c.currentChat!.messages[1]!
    expect(b.content).toBe('part')
    expect(b.errorKey).toBe('No answer from the assistant for 60 seconds')
  })

  it('stop aborts and marks the bubble Stopped', async () => {
    streamMessage.mockImplementation(async ({ signal }: { signal: AbortSignal }) => {
      expect(signal.aborted).toBe(false)
      return sseResponse([frame({ type: 'init', content: {} }), frame({ type: 'text', content: 'abc' })], { hang: true })
    })
    const c = useChatStore()
    c.newChat()
    const p = c.send('x', deps())
    await vi.waitFor(() => expect(c.currentChat!.messages[1]!.content).toBe('abc'))
    expect(c.generating).toBe(true)
    c.stop()
    await p
    const b = c.currentChat!.messages[1]!
    expect(b.status).toBe('stopped')
    expect(b.content).toBe('abc')
    expect(c.generating).toBe(false)
  })

  it('ignores blank text and a send while generating', async () => {
    streamMessage.mockResolvedValue(sseResponse([], { hang: true }))
    const c = useChatStore()
    c.newChat()
    await c.send('   ', deps())
    expect(streamMessage).not.toHaveBeenCalled()
    const p = c.send('a', deps())
    await c.send('b', deps())
    expect(streamMessage).toHaveBeenCalledTimes(1)
    c.stop()
    await p
  })

  it('a throwing context builder does not send', async () => {
    const c = useChatStore()
    c.newChat()
    await c.send('a', deps({ context: () => { throw new Error('boom') } }))
    expect(streamMessage).not.toHaveBeenCalled()
    expect(c.currentChat!.messages[1]!.status).toBe('error')
  })
})
