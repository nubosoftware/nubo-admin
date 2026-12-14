import { http } from '@/api/client'

export interface UploadOptions {
  fields?: Record<string, string>
  /** Upload progress 0-100. */
  onProgress?: (pct: number) => void
  signal?: AbortSignal
  timeoutMs?: number
  /** HTTP method (default POST; `PUT api/plugins` uploads with PUT). */
  method?: 'post' | 'put' | 'POST' | 'PUT'
  /** Extra request headers (the auth header is added by the client). */
  headers?: Record<string, string>
  /** Form field name of the file (default `file`). */
  fileField?: string
}

/** Multipart upload (POST by default) of `file` (+ extra fields); resolves with the response body. */
export async function uploadFile<T = Record<string, unknown>>(url: string, file: File, opts: UploadOptions = {}): Promise<T> {
  const body = new FormData()
  for (const [k, v] of Object.entries(opts.fields ?? {})) body.append(k, v)
  body.append(opts.fileField ?? 'file', file)
  const cfg = {
    headers: opts.headers,
    timeout: opts.timeoutMs ?? 600000,
    signal: opts.signal,
    onUploadProgress: (e: { loaded: number; total?: number }) => {
      if (e.total) opts.onProgress?.(Math.round((e.loaded / e.total) * 100))
    },
  }
  const res = opts.method?.toLowerCase() === 'put' ? await http.put<T>(url, body, cfg) : await http.post<T>(url, body, cfg)
  return res.data
}
