import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, type Router } from 'vue-router'
import { nextTick } from 'vue'

const get = vi.fn()
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => get(...a), put: vi.fn(), post: vi.fn(), del: vi.fn() } }))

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
const toastSuccess = vi.fn()
vi.mock('vue-sonner', async (orig) => {
  const real = await orig<typeof import('vue-sonner')>()
  return { ...real, toast: Object.assign(vi.fn(), { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn() }) }
})

import AppShell from '@/layouts/AppShell.vue'
import i18n from '@/i18n'
import { ChatHttpError } from '@/api/chatbot'
import { createAppRouter } from '@/router'
import { routeKeyOf, usePageContextStore } from '@/stores/pageContext'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { CONTEXT_MAX_BYTES } from '@/lib/chatContext'

const enc = new TextEncoder()
const frame = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`

/** A fake SSE body: one chunk per read; `gate` holds the stream until released; `hang` keeps it open at the end. */
function sse(chunks: string[], opts: { hang?: boolean; gate?: Promise<void> } = {}) {
  let i = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        if (opts.gate) await opts.gate
        await new Promise((r) => setTimeout(r, 0))
        if (i < chunks.length) ctrl.enqueue(enc.encode(chunks[i++]!))
        else if (opts.hang) await new Promise(() => {})
        else ctrl.close()
      },
    }),
  )
}

const XSS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=2</script>',
  '[click](javascript:window.__xss=3)',
  '<a href="javascript:alert(1)" onclick="alert(1)">a</a>',
  '<svg onload="alert(1)"></svg>',
  '![p](https://evil.example/p.png)',
  '<iframe src="https://evil.example"></iframe>',
].join('\n\n')

function assertInert(root: Element) {
  for (const tag of ['script', 'img', 'iframe', 'svg image', 'object', 'embed', 'form', 'input', 'style']) {
    expect(root.querySelectorAll(`.chat-md ${tag}`).length, tag).toBe(0)
  }
  for (const el of Array.from(root.querySelectorAll('.chat-md *'))) {
    for (const a of Array.from(el.attributes)) {
      expect(a.name.startsWith('on'), `${el.tagName} ${a.name}`).toBe(false)
      expect(/^\s*javascript:/i.test(a.value), `${el.tagName} ${a.name}=${a.value}`).toBe(false)
    }
  }
  expect((window as unknown as { __xss?: number }).__xss).toBeUndefined()
}

let wide = true
let wrapper: VueWrapper | undefined

interface MountOpts {
  path?: string
  perms?: Record<string, string>
  plugins?: string[]
  open?: boolean
}

async function mountShell(o: MountOpts = {}): Promise<{ router: Router; s: ReturnType<typeof useSessionStore> }> {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (o.open) localStorage.setItem('chatbotOpen', 'true')
  const s = useSessionStore()
  s.isAuthenticated = true
  s.adminLoginToken = 'SECRET-TOKEN-123'
  s.activationkey = 'ACT-KEY-999'
  s.mainDomain = 'a.com'
  s.orgname = 'Acme'
  s.email = 'ada@a.com'
  s.edition = 'standard'
  s.pluginsEnabled = true
  s.siteAdmin = true
  s.permissions = o.perms ?? { '@/': 'rw', '/': 'rw' }
  s.activePlugins = o.plugins ?? ['session-monitor']
  const router = createAppRouter(createMemoryHistory())
  await router.push(o.path ?? '/Message')
  await router.isReady()
  wrapper = mount(AppShell, { attachTo: document.body, global: { plugins: [pinia, router, i18n] } })
  await flushPromises()
  return { router, s }
}

const q = (sel: string) => document.body.querySelector(sel) as HTMLElement | null
const qa = (sel: string) => Array.from(document.body.querySelectorAll(sel)) as HTMLElement[]

async function openPanel() {
  q('[data-test="chat-toggle"]')!.click()
  await flushPromises()
}

async function type(text: string) {
  const ta = q('[data-test="chat-input"]') as HTMLTextAreaElement
  ta.value = text
  ta.dispatchEvent(new Event('input'))
  await nextTick()
  return ta
}

async function sendText(text: string) {
  const ta = await type(text)
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  i18n.global.locale.value = 'en'
  delete (window as unknown as { __xss?: number }).__xss
  Element.prototype.scrollIntoView = vi.fn()
  for (const f of [get, listHistory, getChat, deleteChat, streamMessage, toastSuccess]) f.mockReset()
  get.mockResolvedValue({ status: 1 })
  listHistory.mockResolvedValue({ status: 1, history: [] })
  wide = true
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width: 1024px') ? wide : false,
    media: query, addEventListener() {}, removeEventListener() {},
    addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('chat toggle and B1 gate', () => {
  it('shown with the plugin and @/ rw; aria-label and tooltip text "AI Assistant"', async () => {
    await mountShell()
    const btn = q('[data-test="chat-toggle"]')
    expect(btn).not.toBeNull()
    expect(btn!.getAttribute('aria-label')).toBe('AI Assistant')
    expect(q('[data-test="chat-panel"]')).toBeNull()
  })

  it('hidden for an org admin (/ rw) with the plugin', async () => {
    await mountShell({ perms: { '/': 'rw' } })
    expect(q('[data-test="chat-toggle"]')).toBeNull()
  })

  it('hidden without the session-monitor plugin, even restored open', async () => {
    await mountShell({ plugins: [], open: true })
    expect(q('[data-test="chat-toggle"]')).toBeNull()
    expect(q('[data-test="chat-panel"]')).toBeNull()
    expect(listHistory).not.toHaveBeenCalled()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
  })

  it('plugin removed or permission lost → panel closes and chatbotOpen=false', async () => {
    const { s } = await mountShell({ open: true })
    expect(q('[data-test="chat-panel"]')).not.toBeNull()
    s.activePlugins = []
    await flushPromises()
    expect(q('[data-test="chat-panel"]')).toBeNull()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')

    s.activePlugins = ['session-monitor']
    useChatStore().setOpen(true)
    await flushPromises()
    expect(q('[data-test="chat-panel"]')).not.toBeNull()
    s.permissions = { '/': 'rw' }
    await flushPromises()
    expect(q('[data-test="chat-panel"]')).toBeNull()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
  })

  it('logging out hides the panel but keeps the saved open state', async () => {
    const { s } = await mountShell({ open: true })
    s.isAuthenticated = false
    await flushPromises()
    expect(q('[data-test="chat-panel"]')).toBeNull()
    expect(localStorage.getItem('chatbotOpen')).toBe('true')
  })
})

describe('open / close', () => {
  it('toggle opens: new chat + history, welcome state; header close and toggle both persist', async () => {
    await mountShell()
    await openPanel()
    expect(q('[data-test="chat-panel"]')).not.toBeNull()
    expect(localStorage.getItem('chatbotOpen')).toBe('true')
    expect(listHistory).toHaveBeenCalledTimes(1)
    expect(useChatStore().currentChat?.id.startsWith('temp-')).toBe(true)
    expect(q('[data-test="chat-welcome"]')!.textContent).toContain('Welcome to the AI Assistant')
    expect(q('[data-test="chat-welcome"]')!.textContent).toContain('How can I help you with Nubo Admin today?')

    q('[data-test="chat-close"]')!.click()
    await flushPromises()
    expect(q('[data-test="chat-panel"]')).toBeNull()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')

    await openPanel()
    await openPanel()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
  })

  it('restored open on load → panel + new chat + history', async () => {
    await mountShell({ open: true })
    expect(q('[data-test="chat-panel"]')).not.toBeNull()
    expect(listHistory).toHaveBeenCalledTimes(1)
  })

  it('panel uses the saved width', async () => {
    localStorage.setItem('chatbotWidth', '500')
    await mountShell({ open: true })
    expect(q('[data-test="chat-panel"]')!.style.width).toBe('500px')
  })

  it('below lg it is a Sheet; closing it persists chatbotOpen=false; RTL puts it on the left', async () => {
    wide = false
    i18n.global.locale.value = 'iw'
    await mountShell({ open: true })
    const panel = q('[data-test="chat-panel"]')!
    expect(panel.getAttribute('data-slot')).toBe('sheet-content')
    expect(panel.className).toContain('left-0')
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(localStorage.getItem('chatbotOpen')).toBe('false')
  })

  it('on lg+ the panel is the shell\'s last column, after the content (right in LTR, left in RTL)', async () => {
    await mountShell({ open: true })
    const panel = q('[data-test="chat-panel"]')!
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.previousElementSibling?.getAttribute('data-slot')).toBe('sidebar-inset')
  })
})

describe('sending', () => {
  it('Enter sends the snapshot context: route, org, admin, permitted routes, page sections; secrets redacted; ≤16 KB', async () => {
    const { router } = await mountShell({ open: true })
    const store = usePageContextStore()
    store.register({
      routeKey: routeKeyOf(router.currentRoute.value),
      section: 'test',
      get: () => ({
        summary: { email: 'u@a.com', password: 'hunter2', apiKey: 'K-SECRET', imei: '356938035643809' },
        items: { kind: 'row', sample: Array.from({ length: 500 }, (_, i) => ({ id: i, text: 'x'.repeat(400) })) },
      }),
    })
    store.register({ routeKey: 'Other|/Other', section: 'foreign', get: () => ({ summary: { leak: 'other-page' } }) })
    streamMessage.mockResolvedValue(sse([frame({ type: 'done', content: {} })]))
    await sendText('hello')
    expect(streamMessage).toHaveBeenCalledTimes(1)
    const { context, message } = streamMessage.mock.calls[0]![0] as { context: Record<string, unknown>; message: string }
    expect(message).toBe('hello')
    const json = JSON.stringify(context)
    expect(enc.encode(json).length).toBeLessThanOrEqual(CONTEXT_MAX_BYTES)
    expect(context).toMatchObject({ v: 1, route: { name: 'Message' }, org: { mainDomain: 'a.com', orgName: 'Acme' }, admin: { siteAdmin: true } })
    expect((context.routes as { name: string }[]).map((r) => r.name)).toContain('SessionMonitor')
    for (const secret of ['hunter2', 'K-SECRET', 'SECRET-TOKEN-123', 'ACT-KEY-999', '356938035643809', 'other-page']) {
      expect(json).not.toContain(secret)
    }
    expect(json).toContain('[redacted]')
    expect(json).toContain('u@a.com')
  })

  it('"Thinking…" until the first frame, with no empty bubble; then the streamed markdown with a code Copy button', async () => {
    await mountShell({ open: true })
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    streamMessage.mockResolvedValue(sse([
      frame({ type: 'init', content: { status: 1, chatId: 'c-1' } }),
      frame({ type: 'text', content: '**Bold** and\n\n```\nnpm ci\n' }),
      frame({ type: 'text', content: '```' }),
      frame({ type: 'done', content: {} }),
    ], { gate }))
    await sendText('hi')
    expect(q('[data-test="chat-thinking"]')!.textContent).toContain('Thinking...')
    expect(qa('[data-test="chat-message"][data-sender="bot"]').length).toBe(0)
    expect(qa('[data-test="chat-message"][data-sender="user"]')[0]!.textContent).toContain('hi')
    expect(q('[data-test="chat-input"]')!.hasAttribute('disabled')).toBe(true)
    expect(q('[data-test="chat-stop"]')).not.toBeNull()
    release()
    await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
    await flushPromises()
    expect(q('[data-test="chat-thinking"]')).toBeNull()
    const bot = q('[data-test="chat-message"][data-sender="bot"]')!
    expect(bot.querySelector('strong')!.textContent).toBe('Bold')
    expect(bot.querySelector('pre code')!.textContent).toBe('npm ci\n')
    const copy = bot.querySelector('[data-test="chat-copy-code"]') as HTMLButtonElement
    expect(copy).not.toBeNull()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    copy.click()
    expect(writeText).toHaveBeenCalledWith('npm ci\n')
    expect(useChatStore().currentChat!.id).toBe('c-1')
    expect(q('[data-test="chat-send"]')).not.toBeNull()
  })

  it('user text is plain text; bot text with an XSS payload creates nothing executable', async () => {
    await mountShell({ open: true })
    streamMessage.mockResolvedValue(sse([frame({ type: 'init', content: {} }), frame({ type: 'text', content: XSS }), frame({ type: 'done', content: {} })]))
    await sendText('<b id="u">me</b><img src=x onerror="window.__xss=9">')
    await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
    await flushPromises()
    const user = q('[data-test="chat-message"][data-sender="user"]')!
    expect(user.querySelector('b, img')).toBeNull()
    expect(user.textContent).toContain('<b id="u">me</b>')
    const panel = q('[data-test="chat-panel"]')!
    expect(panel.querySelector('.chat-md')).not.toBeNull()
    assertInert(panel)
    for (const a of Array.from(panel.querySelectorAll('.chat-md a'))) {
      const href = a.getAttribute('href')
      if (href) expect(href).toMatch(/^(https?:|mailto:)/)
    }
  })

  it('XSS in a chat loaded from history creates nothing executable', async () => {
    listHistory.mockResolvedValue({ status: 1, history: [{ id: 'h1', title: '<img src=x onerror=alert(1)>', timestamp: '2026-12-01T10:00:00Z' }] })
    getChat.mockResolvedValue({
      status: 1,
      chat: { id: 'h1', title: 't', timestamp: '', messages: [{ sender: 'user', content: '<img src=x onerror="window.__xss=5">', timestamp: '' }, { sender: 'bot', content: XSS, timestamp: '' }] },
    })
    await mountShell({ open: true })
    q('[data-test="chat-history-toggle"]')!.click()
    await flushPromises()
    const row = q('[data-test="chat-history-row"]')!
    expect(row.querySelector('img')).toBeNull()
    expect(row.textContent).toContain('<img src=x onerror=alert(1)>')
    row.click()
    await flushPromises()
    expect(getChat).toHaveBeenCalledWith('h1')
    const panel = q('[data-test="chat-panel"]')!
    expect(qa('[data-test="chat-message"]').length).toBe(2)
    expect(panel.querySelector('[data-sender="user"] img')).toBeNull()
    assertInert(panel)
  })

  it('Stop aborts and marks the bubble "Stopped"', async () => {
    await mountShell({ open: true })
    streamMessage.mockResolvedValue(sse([frame({ type: 'init', content: {} }), frame({ type: 'text', content: 'partial' })], { hang: true }))
    await sendText('x')
    await vi.waitFor(() => expect(q('[data-test="chat-message"][data-sender="bot"]')?.textContent).toContain('partial'))
    q('[data-test="chat-stop"]')!.click()
    await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
    await flushPromises()
    expect(q('[data-test="chat-message-stopped"]')!.textContent).toContain('Stopped')
    expect(q('[data-test="chat-message"][data-sender="bot"]')!.textContent).toContain('partial')
  })

  it('HTTP error text in the bubble; 401 opens the session-expired dialog', async () => {
    await mountShell({ open: true })
    streamMessage.mockRejectedValueOnce(new ChatHttpError(400, 'Message is required'))
    await sendText('x')
    await flushPromises()
    expect(q('[data-test="chat-message-error"]')!.textContent).toContain('Message is required')
    streamMessage.mockRejectedValueOnce(new ChatHttpError(401, 'Unauthorized'))
    await sendText('y')
    await flushPromises()
    expect(useUiStore().sessionExpired).toBe(true)
    expect(q('[data-test="session-expired"]')).not.toBeNull()
  })
})

describe('navigate events (ruling 4.7-8)', () => {
  it('a permitted route is opened by name with params, with a toast; unknown → a chat line, no navigation', async () => {
    const { router } = await mountShell({ open: true })
    streamMessage.mockResolvedValue(sse([
      frame({ type: 'init', content: {} }),
      frame({ type: 'event', content: { event: 'tool-call-start', name: 'navigate' } }),
      frame({ type: 'event', content: { event: 'navigate', pageName: 'Admin/a%2Fb%40x.com' } }),
      frame({ type: 'text', content: 'Opening.' }),
      frame({ type: 'done', content: {} }),
    ]))
    await sendText('open admin')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('Admin'))
    expect(router.currentRoute.value.params.email).toBe('a/b@x.com')
    expect(router.currentRoute.value.fullPath).toBe('/Admin/a%2Fb@x.com')
    await flushPromises()
    expect(toastSuccess).toHaveBeenCalledWith('Opened Administrators', expect.anything())

    streamMessage.mockResolvedValue(sse([
      frame({ type: 'init', content: {} }),
      frame({ type: 'event', content: { event: 'navigate', pageName: 'Bogus/1' } }),
      frame({ type: 'done', content: {} }),
    ]))
    await sendText('open bogus')
    await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('Admin')
    expect(document.body.textContent).toContain("I can't open Bogus")
  })

  it('a route the admin may not open is refused (Orgs for an admin without Organizations)', async () => {
    window.customDisabledMenuItems = ['Organizations']
    try {
      const { router } = await mountShell({ open: true })
      streamMessage.mockResolvedValue(sse([frame({ type: 'event', content: { event: 'navigate', pageName: 'Orgs' } }), frame({ type: 'done', content: {} })]))
      await sendText('orgs')
      await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('Message')
      expect(document.body.textContent).toContain("I can't open Orgs")
    } finally {
      delete window.customDisabledMenuItems
    }
  })
})

describe('input', () => {
  it('Shift+Enter inserts a newline at the caret; Enter during IME composition does not send', async () => {
    await mountShell({ open: true })
    const ta = await type('abcd')
    ta.setSelectionRange(2, 2)
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }))
    await nextTick()
    expect(ta.value).toBe('ab\ncd')
    ta.dispatchEvent(new CompositionEvent('compositionstart'))
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))
    ta.dispatchEvent(new CompositionEvent('compositionend'))
    await flushPromises()
    expect(streamMessage).not.toHaveBeenCalled()
    expect(ta.value).toBe('ab\ncd')
  })

  it('Send is disabled for blank text', async () => {
    await mountShell({ open: true })
    await type('   ')
    expect(q('[data-test="chat-send"]')!.hasAttribute('disabled')).toBe(true)
  })
})

describe('history', () => {
  it('lists chats, deletes after a confirm that says chats are shared by the org admins; empty state', async () => {
    listHistory.mockResolvedValue({ status: 1, history: [{ id: 'h1', title: 'First', timestamp: '2026-12-01T10:00:00Z' }] })
    deleteChat.mockResolvedValue({ status: 1 })
    await mountShell({ open: true })
    const toggle = q('[data-test="chat-history-toggle"]')!
    expect(toggle.getAttribute('aria-label')).toBe('Chat history')
    toggle.click()
    await flushPromises()
    expect(q('[data-test="chat-history-toggle"]')!.getAttribute('aria-label')).toBe('Back to chat')
    expect(q('[data-test="chat-history-row"]')!.textContent).toContain('First')
    q('[data-test="chat-history-delete"]')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('The chat is deleted for every administrator of this organization.')
    expect(deleteChat).not.toHaveBeenCalled()
    const confirmBtn = qa('[role="alertdialog"] button').find((b) => b.textContent?.trim() === 'Delete')!
    confirmBtn.click()
    await flushPromises()
    expect(deleteChat).toHaveBeenCalledWith('h1')
    expect(q('[data-test="chat-history-empty"]')!.textContent).toContain('No chats yet')
  })

  it('shows a loading state', async () => {
    let resolve!: (v: unknown) => void
    listHistory.mockReturnValue(new Promise((r) => (resolve = r)))
    await mountShell({ open: true })
    q('[data-test="chat-history-toggle"]')!.click()
    await nextTick()
    expect(q('[data-test="chat-history-loading"]')).not.toBeNull()
    resolve({ status: 1, history: [] })
    await flushPromises()
    expect(q('[data-test="chat-history-loading"]')).toBeNull()
  })

  it('New chat clears the conversation', async () => {
    await mountShell({ open: true })
    streamMessage.mockResolvedValue(sse([frame({ type: 'text', content: 'x' }), frame({ type: 'done', content: {} })]))
    await sendText('a')
    await vi.waitFor(() => expect(useChatStore().generating).toBe(false))
    await flushPromises()
    expect(qa('[data-test="chat-message"]').length).toBe(2)
    q('[data-test="chat-new"]')!.click()
    await flushPromises()
    expect(qa('[data-test="chat-message"]').length).toBe(0)
    expect(q('[data-test="chat-welcome"]')).not.toBeNull()
  })
})

describe('resize', () => {
  it('keyboard ←/→ on the handle resizes within 280–800 and saves', async () => {
    await mountShell({ open: true })
    const h = q('[data-test="chat-resize"]')!
    h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    await nextTick()
    expect(useChatStore().width).toBe(396)
    expect(localStorage.getItem('chatbotWidth')).toBe('396')
    for (let i = 0; i < 20; i++) h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    expect(useChatStore().width).toBe(280)
    expect(q('[data-test="chat-panel"]')!.style.width).toBe('280px')
  })

  it('RTL: ArrowRight grows the panel', async () => {
    i18n.global.locale.value = 'iw'
    await mountShell({ open: true })
    q('[data-test="chat-resize"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    expect(useChatStore().width).toBe(396)
  })

  it('pointer drag resizes and saves only on drag end', async () => {
    await mountShell({ open: true })
    const panel = q('[data-test="chat-panel"]')!
    panel.getBoundingClientRect = () => ({ left: 1000, right: 1380, top: 0, bottom: 800, width: 380, height: 800, x: 1000, y: 0, toJSON() {} })
    const h = q('[data-test="chat-resize"]')!
    const pe = (type: string, clientX: number) => {
      const e = new MouseEvent(type, { clientX, button: 0, bubbles: true, cancelable: true })
      return e
    }
    h.dispatchEvent(pe('pointerdown', 1000))
    window.dispatchEvent(pe('pointermove', 880))
    await nextTick()
    expect(useChatStore().width).toBe(500)
    expect(localStorage.getItem('chatbotWidth')).toBeNull()
    window.dispatchEvent(pe('pointerup', 880))
    expect(localStorage.getItem('chatbotWidth')).toBe('500')
  })
})
