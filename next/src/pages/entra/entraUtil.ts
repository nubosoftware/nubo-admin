import axios from 'axios'

/** Old `errText`: the server's `message` from an HTTP error reply, else the request error's own message. */
export function errText(e: unknown, fallback: string): string {
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as { message?: unknown } | undefined
    if (data && typeof data === 'object' && typeof data.message === 'string' && data.message) return data.message
  }
  const m = (e as { message?: unknown } | null)?.message
  return typeof m === 'string' && m ? m : fallback
}

export const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
