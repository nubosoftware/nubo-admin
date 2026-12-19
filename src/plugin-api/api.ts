import type { AxiosRequestConfig } from 'axios'
import { http } from '@/api/client'
import { uploadFile } from '@/api/upload'
import { apiUrl } from '@/api/chatbot'
import { useSessionStore } from '@/stores/session'

/** Per-call options of `useApi()` requests. */
export interface ApiCallOptions {
  /** Extra headers (the `Authorization` header is added for you). */
  headers?: Record<string, string>
  /** Timeout in ms (default: none). A timeout rejects with code `ECONNABORTED`; the page reports it. */
  timeout?: number
  /** Aborts the request (rejects with a cancel error, never the network dialog). */
  signal?: AbortSignal
  /** Query string parameters. */
  params?: Record<string, unknown>
  /** `'blob'`: the reply body is a Blob (an image or a file), still sent with the admin's auth header. */
  responseType?: 'blob'
}

/** Options of `useApi().upload`. */
export interface UploadCallOptions extends ApiCallOptions {
  /** HTTP method (default `POST`). */
  method?: 'POST' | 'PUT'
  /** Extra form fields sent with the file. */
  fields?: Record<string, string>
  /** Form field name of the file (default `file`). */
  fileField?: string
  /** Upload progress 0-100. */
  onProgress?: (pct: number) => void
}

/** The console's HTTP client for plugin pages: same auth, base URL and network-error handling as core pages. */
export interface PluginApi {
  get<T = unknown>(url: string, opts?: ApiCallOptions): Promise<T>
  post<T = unknown>(url: string, body?: unknown, opts?: ApiCallOptions): Promise<T>
  put<T = unknown>(url: string, body?: unknown, opts?: ApiCallOptions): Promise<T>
  del<T = unknown>(url: string, opts?: ApiCallOptions): Promise<T>
  /** Multipart upload of `file` (default timeout 10 min). */
  upload<T = unknown>(url: string, file: File, opts?: UploadCallOptions): Promise<T>
}

const cfg = (o: ApiCallOptions = {}): AxiosRequestConfig => ({
  headers: o.headers,
  timeout: o.timeout,
  signal: o.signal,
  params: o.params,
  responseType: o.responseType,
})

const pluginApi: PluginApi = {
  get: async (url, o) => (await http.get(url, cfg(o))).data,
  post: async (url, body, o) => (await http.post(url, body, cfg(o))).data,
  put: async (url, body, o) => (await http.put(url, body, cfg(o))).data,
  del: async (url, o) => (await http.delete(url, cfg(o))).data,
  upload: (url, file, o = {}) =>
    uploadFile(url, file, {
      method: o.method ?? 'POST',
      headers: o.headers,
      timeoutMs: o.timeout,
      signal: o.signal,
      fields: o.fields,
      fileField: o.fileField,
      onProgress: o.onProgress,
    }),
}

/** Requests relative to the origin root (`api/x`), with the admin's auth header. */
export function useApi(): PluginApi {
  return pluginApi
}

/** Options of `openSse`. */
export interface OpenSseOptions {
  /** Default `GET`. */
  method?: string
  /** A string / FormData / Blob is sent as is; anything else as JSON. */
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** A non-2xx reply to `openSse`: `status`, the server's `error`/`message` text, the raw `body`. */
export class SseHttpError extends Error {
  readonly status: number
  readonly body: string
  constructor(status: number, message: string, body: string) {
    super(message)
    this.name = 'SseHttpError'
    this.status = status
    this.body = body
  }
}

function errorMessage(res: Response, body: string): string {
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown }
    for (const v of [j?.message, j?.error]) if (typeof v === 'string' && v.trim()) return v.trim()
  } catch {
    // not JSON
  }
  return `${res.status}${res.statusText ? ` ${res.statusText}` : ''}`
}

/**
 * Opens a Server-Sent-Events stream with `fetch` (`path` relative to the origin root, e.g. `api/x/stream`): the auth
 * header is sent as a header (never in the URL). Resolves with the `Response` to pass to `readSse`; a non-2xx reply
 * rejects with `SseHttpError`; abort / network failure reject as `fetch` does.
 */
export async function openSse(path: string, opts: OpenSseOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'text/event-stream', ...opts.headers }
  const token = useSessionStore().adminLoginToken
  if (token) headers.Authorization = `OAuth ${token}`
  let body: BodyInit | undefined
  if (opts.body !== undefined) {
    if (typeof opts.body === 'string' || opts.body instanceof FormData || opts.body instanceof Blob) {
      body = opts.body
    } else {
      body = JSON.stringify(opts.body)
      if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json'
    }
  }
  const res = await fetch(apiUrl(path.replace(/^\/+/, '')), {
    method: opts.method ?? (body === undefined ? 'GET' : 'POST'),
    headers,
    body,
    signal: opts.signal,
  })
  if (!res.ok) {
    let text = ''
    try {
      text = await res.text()
    } catch {
      // no body
    }
    throw new SseHttpError(res.status, errorMessage(res, text), text)
  }
  return res
}
