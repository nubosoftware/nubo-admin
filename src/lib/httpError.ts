import axios from 'axios'

/**
 * True when a request failed with an HTTP error status (403, 500, ...). The shared client raises the network dialog only
 * for requests that got no response, so pages show "Error" for these themselves.
 */
export function isHttpError(e: unknown): boolean {
  return axios.isAxiosError(e) && !!e.response
}

/** A server `message`: a string, or the LDAP-style `{name, message}` object. */
export type ServerMessage = string | { name?: unknown; message?: unknown } | null | undefined

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * Toast text for a failed status reply: `{name, message}` → "Error: name - message"; `{message}` or a string →
 * "Error: message"; anything else (empty, non-string) → "Error".
 */
export function replyError(reply: { message?: unknown } | null | undefined, t: (k: string) => string): string {
  const m = reply?.message
  if (m && typeof m === 'object') {
    const name = str((m as { name?: unknown }).name)
    const msg = str((m as { message?: unknown }).message)
    if (name && msg) return `${t('Error')}: ${name} - ${msg}`
    return msg ? `${t('Error')}: ${msg}` : t('Error')
  }
  const s = str(m)
  return s ? `${t('Error')}: ${s}` : t('Error')
}

/** `"<prefix> - <message>"` when `message` is a non-empty string, else just `prefix` (never "Error - " or an object). */
export function withMessage(prefix: string, message: unknown): string {
  const s = str(message)
  return s ? `${prefix} - ${s}` : prefix
}

/** The HTTP status of a failed axios request (undefined for network errors and non-axios errors). */
export function httpStatus(e: unknown): number | undefined {
  return axios.isAxiosError(e) ? e.response?.status : undefined
}

/**
 * Text for a caught request error, always a string: an HTTP error → the reply's `message` string, else its `error`
 * string (plugin replies are `{error}`), else `fallback` (axios's own English text is never shown); another Error (e.g.
 * a JSON error reply in a download blob) → its message; anything else → `fallback`.
 */
export function errText(e: unknown, fallback: string): string {
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as { message?: unknown; error?: unknown } | undefined
    return (data && typeof data === 'object' && (str(data.message) || str(data.error))) || fallback
  }
  return (e instanceof Error && str(e.message)) || fallback
}

/** A reply's `message` when it is a non-empty string, else `fallback` (an object message never reaches a toast). */
export function messageOr(message: unknown, fallback: string): string {
  return str(message) || fallback
}
