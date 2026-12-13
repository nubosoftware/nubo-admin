import { api } from './client'
import { enc, type StatusReply } from './util'
import { useSessionStore } from '@/stores/session'

// Chat endpoints of the session-monitor plugin (chatbot.ts, server 0.3.19), inv §4.2. History is axios; sending is a
// streamed `fetch` (SSE, parsed by lib/sse.ts). Plugin errors: HTTP 4xx/5xx `{error}` (some also `status: 0`).

export interface ChatSummary {
  id: string
  title: string
  timestamp: string
}

export type ChatSender = 'user' | 'bot'

export interface ChatMessage {
  sender: ChatSender | string
  content: string
  timestamp: string
}

export interface ChatDetail extends ChatSummary {
  messages: ChatMessage[]
}

/** Newest first (server orders by updated_at DESC). History is shared by the org's admins (server follow-up). */
export const listHistory = () => api.get<StatusReply & { history: ChatSummary[] }>('api/chatbot/history')

/** 404 `{status:0, error:'Chat not found'}`. */
export const getChat = (id: string) => api.get<StatusReply & { chat: ChatDetail }>(`api/chatbot/history/${enc(id)}`)

export const deleteChat = (id: string) => api.del<StatusReply>(`api/chatbot/history/${enc(id)}`)

function isJson(body: string): boolean {
  try {
    JSON.parse(body)
    return true
  } catch {
    return false
  }
}

/**
 * A failed send (non-2xx). `sessionExpired` → the app's session-expired flow: HTTP 401, or a 403 whose body is not
 * JSON (core's no-login reply is a text/plain 403, restGet.js; the plugin's own 403s are JSON `{error}`). `body` is the
 * raw response text; without it a 403 is not treated as expired.
 */
export class ChatHttpError extends Error {
  readonly status: number
  readonly sessionExpired: boolean
  constructor(status: number, message: string, body?: string) {
    super(message)
    this.name = 'ChatHttpError'
    this.status = status
    this.sessionExpired = status === 401 || (status === 403 && body !== undefined && !isJson(body))
  }
}

export interface StreamMessageArgs {
  /** Omit (or a client-side temp id) for the first message of a new chat. */
  chatId?: string | null
  message: string
  /** The page-context snapshot (lib/chatContext). */
  context: unknown
  signal?: AbortSignal
}

/** Same base as the axios client: the origin root, or the dev-only VITE_API_BASE. */
export function apiUrl(path: string): string {
  const base = import.meta.env.VITE_API_BASE || '/'
  return `${base.endsWith('/') ? base : `${base}/`}${path}`
}

export const chatSendPath = (chatId?: string | null): string =>
  chatId ? `api/chatbot/chat/${enc(chatId)}/message` : 'api/chatbot/chat/new'

async function readBody(res: Response): Promise<string> {
  try {
    return await res.text()
  } catch {
    return '' // no body
  }
}

function errorText(res: Response, body: string): string {
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown }
    for (const v of [j?.error, j?.message]) if (typeof v === 'string' && v.trim()) return v.trim()
  } catch {
    // core's 403/404 are text/plain
  }
  return `${res.status}${res.statusText ? ` ${res.statusText}` : ''}`.trim()
}

/**
 * POST the message and return the streaming `Response` (SSE frames `data: {type, content}`: init, text, event, done).
 * Headers: `Authorization: OAuth <token>` (read at send time), `Accept: text/event-stream`. Non-2xx → `ChatHttpError`
 * with the server's `error`/`message` text. A network failure or abort rejects as `fetch` does.
 */
export async function streamMessage({ chatId, message, context, signal }: StreamMessageArgs): Promise<Response> {
  const token = useSessionStore().adminLoginToken
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    'Content-Type': 'application/json',
  }
  if (token) headers.Authorization = `OAuth ${token}`
  const id = chatId && !chatId.startsWith('temp-') ? chatId : null
  const res = await fetch(apiUrl(chatSendPath(id)), {
    method: 'POST',
    headers,
    body: JSON.stringify({ stream: true, message, context }),
    signal,
  })
  if (!res.ok) {
    const body = await readBody(res)
    throw new ChatHttpError(res.status, errorText(res, body), body)
  }
  return res
}
