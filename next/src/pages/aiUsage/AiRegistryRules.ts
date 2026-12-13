/** A DB boolean as the plugin returns it (`true`/`1`/`'1'`/`'true'`) → boolean. */
export function isTrue(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true'
}

/** `'true'`/`'false'`/`''` from a tri-state filter select → boolean | null. */
export function triState(v: string): boolean | null {
  return v === 'true' ? true : v === 'false' ? false : null
}

/** The plugin's text in a non-1 reply (`{error}` first, then `{message}`), or undefined. */
export function replyText(reply: unknown): string | undefined {
  const r = reply as { error?: unknown; message?: unknown } | null | undefined
  for (const m of [r?.error, r?.message]) if (typeof m === 'string' && m.trim()) return m.trim()
  return undefined
}
