import { effectScope } from 'vue'
import { stickyToast } from '@/components/app/stickyToast'
import { usePolling } from '@/composables/usePolling'
import { getLongOperation } from '@/api/longOperations'

/**
 * App-level tracker of long operations (start/stop). It outlives the Platforms page, so a stop-then-disable still
 * completes (and its sticky toast shows) after the admin navigates away. One loop (usePolling in a detached scope).
 */
const INTERVAL_MS = 5000
export const MAX_ATTEMPTS = 120 // 10 minutes per token

interface Pending {
  title: string
  attempts: number
  resolve: (ok: boolean) => void
}
const pending = new Map<string, Pending>()
const scope = effectScope(true)

async function tick() {
  for (const [token, p] of [...pending]) {
    p.attempts++
    try {
      const r = await getLongOperation(token)
      if (Number(r.status) !== 50) {
        const good = Number(r.status) === 1
        pending.delete(token)
        stickyToast({ title: p.title, description: r.message, tone: good ? 'success' : 'error' })
        p.resolve(good)
        continue
      }
    } catch {
      /* transient: retried on the next round, other tokens are unaffected */
    }
    if (p.attempts >= MAX_ATTEMPTS && pending.delete(token)) {
      stickyToast({ title: p.title, tone: 'error' })
      p.resolve(false)
    }
  }
  if (pending.size === 0) poll.stop()
}

const poll = scope.run(() => usePolling(tick, { intervalMs: INTERVAL_MS, immediate: false }))!

/** Resolves true when the operation finished with status 1; false on failure or after MAX_ATTEMPTS. */
export function waitOperation(token: string, title: string): Promise<boolean> {
  return new Promise((resolve) => {
    pending.set(token, { title, attempts: 0, resolve })
    if (!poll.running.value) poll.start()
  })
}

/** Test helper: drop everything pending. */
export function resetLongOps() {
  poll.stop()
  for (const p of pending.values()) p.resolve(false)
  pending.clear()
}
