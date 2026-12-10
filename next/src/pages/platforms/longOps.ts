import { effectScope, reactive, watch, type WatchHandle } from 'vue'
import { stickyToast } from '@/components/app/stickyToast'
import { usePolling } from '@/composables/usePolling'
import { getLongOperation } from '@/api/longOperations'
import type { PlatId } from '@/api/platforms'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'

/**
 * App-level tracker of long operations (start/stop). It outlives the Platforms page, so a stop-then-disable still
 * completes (and its sticky toast shows) after the admin navigates away. One loop (usePolling in a detached scope).
 */
const INTERVAL_MS = 5000
export const MAX_FAILURES = 120 // failed/thrown polls per token (in-progress polls do not count)
export const MAX_TOTAL_MS = 30 * 60_000 // overall limit per token

interface Pending {
  title: string
  failures: number
  startedAt: number
  resolve: (ok: boolean) => void
}
const pending = new Map<string, Pending>()
const scope = effectScope(true)

async function tick() {
  for (const [token, p] of [...pending]) {
    if (pending.get(token) !== p) continue // stopped by a reset (or replaced) since the snapshot
    try {
      const r = await getLongOperation(token)
      if (pending.get(token) !== p) continue // reset while the call was in flight: no toast, no resolve
      if (Number(r.status) !== 50) {
        const good = Number(r.status) === 1
        pending.delete(token)
        stickyToast({ title: p.title, description: r.message, tone: good ? 'success' : 'error' })
        p.resolve(good)
        continue
      }
    } catch {
      if (pending.get(token) !== p) continue
      p.failures++ // transient: retried next round, other tokens are unaffected
    }
    if ((p.failures >= MAX_FAILURES || Date.now() - p.startedAt >= MAX_TOTAL_MS) && pending.delete(token)) {
      stickyToast({ title: p.title, tone: 'error' })
      p.resolve(false)
    }
  }
  if (pending.size === 0) poll.stop()
}

const poll = scope.run(() => usePolling(tick, { intervalMs: INTERVAL_MS, immediate: false }))!

// Tracking ends with the admin session: logout or an organization switch drops everything pending.
let watched: ReturnType<typeof useSessionStore> | undefined
let handle: WatchHandle | undefined
function watchSession() {
  const store = useSessionStore()
  if (store === watched) return
  handle?.stop()
  watched = store
  handle = scope.run(() =>
    watch(
      () => [store.isAuthenticated, store.mainDomain] as const,
      (now, old) => {
        if (now[0] !== old[0] || now[1] !== old[1]) resetLongOps(true)
      },
    ),
  )
}

/** Resolves true when the operation finished with status 1; false on failure, timeout or session end. */
export function waitOperation(token: string, title: string): Promise<boolean> {
  watchSession()
  return new Promise((resolve) => {
    pending.set(token, { title, failures: 0, startedAt: Date.now(), resolve })
    if (!poll.running.value) poll.start()
  })
}

/** Stop polling and resolve everything pending as failed; one sticky notice when `notify` and something was pending. */
export function resetLongOps(notify = false) {
  poll.stop()
  const had = pending.size > 0
  for (const p of pending.values()) p.resolve(false)
  pending.clear()
  busy.clear()
  if (notify && had) stickyToast({ title: i18n.global.t('Operation tracking stopped'), tone: 'error' })
}

// Platforms with an action in flight (its request and, for start/stop, its tracked long operation). Module-level so
// the guard also holds after leaving the Platforms page and coming back while the operation still runs.
const busy = reactive(new Map<string, symbol>())

/** True while an action on this platform is in flight: its row actions are off and bulk actions skip it. */
export const isPlatformBusy = (id: PlatId) => busy.has(String(id))

/** Runs `fn` with the platform marked busy; a platform that is already busy is skipped (resolves false). */
export async function withPlatformBusy(id: PlatId, fn: () => Promise<boolean>): Promise<boolean> {
  const key = String(id)
  if (busy.has(key)) return false
  const mine = Symbol(key)
  busy.set(key, mine)
  try {
    return await fn()
  } finally {
    if (busy.get(key) === mine) busy.delete(key)
  }
}
