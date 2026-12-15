import { onScopeDispose, watch, type Ref } from 'vue'

/**
 * Calls onChange(q) `ms` after the last change of `source`.
 *
 * `minLength` (default 2) is the shortest non-empty query that is sent: server searches (Syslog, Events, Session
 * Monitor) keep 2 like the old admin; client-side tables use 1 (DataTableToolbar's `minLength` prop, default 1), so
 * every keystroke filters. A query shorter than `minLength` never leaves an older filter in place: when the last value
 * sent was a longer query ("ab" → "a"), onChange('') clears it (SysAid 13821 GAP-A20).
 */
export function useDebouncedSearch(
  source: Ref<string>,
  onChange: (q: string) => void,
  { ms = 300, minLength = 2 }: { ms?: number; minLength?: number } = {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let sent = source.value
  const send = (q: string) => {
    sent = q
    onChange(q)
  }
  watch(source, (q) => {
    clearTimeout(timer)
    const next = q.length !== 0 && q.length < minLength ? '' : q
    if (next === '' && sent === '' && q.length !== 0) return
    timer = setTimeout(() => send(next), ms)
  })
  onScopeDispose(() => clearTimeout(timer))
}
