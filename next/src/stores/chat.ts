import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { ChatHttpError, deleteChat, getChat, listHistory, streamMessage, type ChatSummary } from '@/api/chatbot'
import { SseIdleTimeout, readSse, type SseFrame } from '@/lib/sse'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

/**
 * The AI chat panel (inv §4, plan Task 6). Open state and width persist in the old app's localStorage keys
 * (`chatbotOpen`, `chatbotWidth`); every open/close path goes through `setOpen` so the key is always written
 * (ruling 4.7-14). Shown only per ruling B1: the `session-monitor` plugin is active AND the admin has `@/ rw`.
 */

export const CHAT_WIDTH_MIN = 280
export const CHAT_WIDTH_MAX = 800
export const CHAT_WIDTH_DEFAULT = 380
const OPEN_KEY = 'chatbotOpen'
const WIDTH_KEY = 'chatbotWidth'

export interface UiChatMessage {
  id: number
  sender: 'user' | 'bot'
  content: string
  /** Bot bubble: the first frame of the answer arrived (until then the panel shows "Thinking…" instead). */
  started?: boolean
  /** A client-side line (e.g. "I can't open X"), shown as plain text. */
  notice?: boolean
  status?: 'stopped' | 'error'
  /** Locale key of the error text (client errors). */
  errorKey?: string
  /** Server error text (ChatHttpError). */
  errorText?: string
}

export interface UiChat {
  /** `temp-<n>` until the server's `init` frame gives the real id. */
  id: string
  title: string
  messages: UiChatMessage[]
}

export interface SendDeps {
  /** The page-context snapshot, built at send time. */
  context: () => unknown
  /** Handle a `navigate` event; return an error line to show in the chat, or null when it navigated. */
  navigate: (pageName: string) => string | null
  idleTimeoutMs?: number
}

const clampWidth = (n: number) => Math.round(Math.min(CHAT_WIDTH_MAX, Math.max(CHAT_WIDTH_MIN, n)))

function readWidth(): number {
  const n = Number(localStorage.getItem(WIDTH_KEY))
  return localStorage.getItem(WIDTH_KEY) && Number.isFinite(n) && n > 0 ? clampWidth(n) : CHAT_WIDTH_DEFAULT
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'
const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export const useChatStore = defineStore('chat', () => {
  const session = useSessionStore()

  const open = ref(localStorage.getItem(OPEN_KEY) === 'true')
  const width = ref(readWidth())
  const currentChat = ref<UiChat | null>(null)
  const history = ref<ChatSummary[]>([])
  const historyLoading = ref(false)
  const historyError = ref(false)
  const generating = ref(false)
  const controller = shallowRef<AbortController | null>(null)
  let seq = 0

  const enabled = computed(
    () =>
      session.isAuthenticated &&
      session.activePlugins.includes('session-monitor') &&
      session.checkPermission('@/', 'rw'),
  )

  function setOpen(v: boolean) {
    open.value = v
    localStorage.setItem(OPEN_KEY, String(v))
  }
  const toggle = () => setOpen(!open.value)
  const close = () => setOpen(false)

  function setWidth(px: number) {
    if (Number.isFinite(px)) width.value = clampWidth(px)
  }
  function commitWidth() {
    localStorage.setItem(WIDTH_KEY, String(width.value))
  }

  function stop() {
    controller.value?.abort()
  }

  function newChat() {
    stop()
    currentChat.value = { id: `temp-${Date.now()}`, title: '', messages: [] }
  }

  let historyReq = 0
  async function loadHistory() {
    const req = ++historyReq
    historyLoading.value = true
    historyError.value = false
    try {
      const res = await listHistory()
      if (req !== historyReq) return
      history.value = Array.isArray(res?.history) ? res.history : []
    } catch {
      if (req === historyReq) historyError.value = true
    } finally {
      if (req === historyReq) historyLoading.value = false
    }
  }

  /** Load a stored chat. False when it could not be loaded (the caller shows an error). */
  async function openChat(id: string): Promise<boolean> {
    try {
      const res = await getChat(id)
      const chat = res?.chat
      if (!chat) return false
      stop()
      currentChat.value = {
        id: String(chat.id),
        title: chat.title ?? '',
        messages: (Array.isArray(chat.messages) ? chat.messages : []).map((m) => ({
          id: ++seq,
          sender: m.sender === 'user' ? 'user' : 'bot',
          content: typeof m.content === 'string' ? m.content : String(m.content ?? ''),
          started: true,
        })),
      }
      return true
    } catch {
      return false
    }
  }

  /** Delete a stored chat (the caller confirms first and toasts); throws on failure. */
  async function removeChat(id: string) {
    await deleteChat(id)
    history.value = history.value.filter((h) => h.id !== id)
    if (currentChat.value?.id === id) newChat()
  }

  /** Forget the open chat and the history (org switch, new login). */
  function reset() {
    stop()
    currentChat.value = null
    history.value = []
    historyError.value = false
  }

  async function send(text: string, deps: SendDeps) {
    const message = text.trim()
    if (!message || generating.value) return
    if (!currentChat.value) newChat()
    const chat = currentChat.value!
    if (!chat.title) chat.title = message.slice(0, 50)
    chat.messages.push({ id: ++seq, sender: 'user', content: message })
    chat.messages.push({ id: ++seq, sender: 'bot', content: '' })
    // Mutate through the reactive proxy so the panel re-renders per chunk.
    const bot = chat.messages[chat.messages.length - 1]!
    const ac = new AbortController()
    controller.value = ac
    generating.value = true

    const fail = (patch: Partial<UiChatMessage>) => Object.assign(bot, { started: true, status: 'error' as const }, patch)

    const onFrame = (f: SseFrame) => {
      const d = asRecord(f.data)
      const content = d.content
      bot.started = true
      switch (d.type) {
        case 'init': {
          const id = asRecord(content).chatId
          if (typeof id === 'string' && id && chat.id.startsWith('temp-')) chat.id = id
          break
        }
        case 'text':
          if (typeof content === 'string') bot.content += content
          break
        case 'event': {
          const ev = asRecord(content)
          if (ev.event !== 'navigate') break
          const line = deps.navigate(String(ev.pageName ?? ''))
          if (line) chat.messages.push({ id: ++seq, sender: 'bot', notice: true, content: line, started: true })
          break
        }
        case 'done': {
          const id = asRecord(content).chatId
          if (typeof id === 'string' && id && chat.id.startsWith('temp-')) chat.id = id
          break
        }
        default:
          break
      }
    }

    let ok = false
    try {
      const context = deps.context()
      const res = await streamMessage({ chatId: chat.id, message, context, signal: ac.signal })
      await readSse(res, { onFrame, signal: ac.signal, idleTimeoutMs: deps.idleTimeoutMs ?? 60_000 })
      ok = true
    } catch (e) {
      if (isAbort(e) || ac.signal.aborted) {
        Object.assign(bot, { started: true, status: 'stopped' as const })
      } else if (e instanceof ChatHttpError) {
        if (e.sessionExpired) {
          useUiStore().sessionExpired = true
          fail({ errorKey: 'Your session has expired. Please log in again.' })
        } else fail({ errorText: e.message })
      } else if (e instanceof SseIdleTimeout) {
        fail({ errorKey: 'No answer from the assistant for 60 seconds' })
      } else if (e instanceof TypeError && !bot.started) {
        fail({ errorKey: "Couldn't reach the server" })
      } else {
        fail({ errorKey: 'Sorry, I encountered an error.' })
      }
    } finally {
      if (controller.value === ac) controller.value = null
      generating.value = false
    }
    if (ok || bot.started) void loadHistory()
  }

  return {
    open, width, currentChat, history, historyLoading, historyError, generating, enabled,
    setOpen, toggle, close, setWidth, commitWidth, newChat, loadHistory, openChat, removeChat, send, stop, reset,
  }
})
