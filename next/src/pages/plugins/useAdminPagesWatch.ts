import { reactive } from 'vue'
import { getPlugin, type AdminPagesStatus, type PluginDetails } from '@/api/plugins'
import { usePolling } from '@/composables/usePolling'
import { adminPagesBadge, adminPagesSettled } from './status'

export type WatchKind = 'activate' | 'deactivate' | 'upload' | 'building'

export interface WatchOptions {
  /** Poll interval (default 2 s). */
  intervalMs?: number
  /** Give up after this long (default 5 min; the page then says "Still building — check again later"). */
  maxMs?: number
  /** Every poll's plugin (fresh `active`, `status`, `adminPages`). */
  onUpdate?: (p: PluginDetails) => void
  /** The build settled (or the watch timed out: `timedOut`). */
  onSettled?: (id: string, status: AdminPagesStatus, kind: WatchKind, timedOut: boolean) => void
}

/**
 * Watches the admin-pages build of one or more plugins after an activate / deactivate / upload (ruling C14): polls
 * `GET api/plugins/<id>` while `adminPages.status` is `pending` or
 * `building`, then calls `onSettled`. One polling loop for all watched plugins; it stops when nothing is left to watch (and with the owning scope).
 */
export function useAdminPagesWatch(opts: WatchOptions = {}) {
  const maxMs = opts.maxMs ?? 5 * 60_000
  /** Watched plugin ids → start time and why. */
  const watching = reactive(new Map<string, { since: number; kind: WatchKind }>())

  async function tick() {
    for (const [id, w] of [...watching]) {
      let p: PluginDetails | undefined
      try {
        const r = await getPlugin(id)
        p = Number(r.status) === 1 ? r.plugin : undefined
      } catch {
        p = undefined // a failed poll is retried next tick (until maxMs)
      }
      if (watching.get(id) !== w) continue // replaced or stopped meanwhile
      const elapsed = Date.now() - w.since
      if (p) {
        opts.onUpdate?.(p)
        const status = adminPagesBadge(p.adminPages).status
        if (adminPagesSettled(status)) {
          watching.delete(id)
          opts.onSettled?.(id, status, w.kind, false)
          continue
        }
      }
      if (elapsed >= maxMs) {
        watching.delete(id)
        opts.onSettled?.(id, adminPagesBadge(p?.adminPages).status, w.kind, true)
      }
    }
    if (!watching.size) poll.stop()
  }

  const poll = usePolling(tick, { intervalMs: opts.intervalMs ?? 2000, immediate: false })

  function watch(id: string, kind: WatchKind) {
    watching.set(id, { since: Date.now(), kind })
    if (!poll.running.value) poll.start()
  }
  function unwatch(id: string) {
    watching.delete(id)
    if (!watching.size) poll.stop()
  }
  const isWatching = (id: string) => watching.has(id)

  return { watch, unwatch, isWatching, watching }
}
