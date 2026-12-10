import { http } from '@/api/client'

export interface UploadOptions {
  fields?: Record<string, string>
  /** Upload progress 0-100. */
  onProgress: (pct: number) => void
  signal: AbortSignal
  timeoutMs?: number
}

/** Multipart POST of `file` (+ extra fields); resolves with the response body. */
export async function uploadFile<T = Record<string, unknown>>(url: string, file: File, opts: UploadOptions): Promise<T> {
  const body = new FormData()
  for (const [k, v] of Object.entries(opts.fields ?? {})) body.append(k, v)
  body.append('file', file)
  const res = await http.post<T>(url, body, {
    timeout: opts.timeoutMs ?? 600000,
    signal: opts.signal,
    onUploadProgress: (e) => {
      if (e.total) opts.onProgress(Math.round((e.loaded / e.total) * 100))
    },
  })
  return res.data
}
