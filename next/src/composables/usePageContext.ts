import { onScopeDispose, watch } from 'vue'
import { useRoute } from 'vue-router'
import { routeKeyOf, usePageContextStore, type PageContextSection } from '@/stores/pageContext'
import type { PiiKind } from '@/lib/chatContext'

export interface UsePageContextOptions {
  /** Higher = kept longer when the snapshot is over 16 KB (default 0). */
  priority?: number
  /** PII keys this section may send (IMEI / IP address / phone are dropped otherwise). */
  allowPii?: PiiKind[]
}

/**
 * Tells the chat what this page (or tab / dialog) shows. Call it in setup: `get` runs only when a chat message is sent,
 * so it may read refs and computeds freely — keep it cheap and return a summary, not whole tables (lists are capped at
 * 20 rows anyway). Return `undefined` when there is nothing to say yet.
 *
 * Registered under the current route (`name|fullPath`); re-keyed on every route change while the calling scope is
 * alive — new params / query, or a sibling route that reuses the component (Profile → ProfileEdit, Org → OrgDomain
 * after create); unregistered when the calling scope is disposed (component unmount, `effectScope().stop()`).
 */
export function usePageContext(section: string, get: () => PageContextSection | undefined, opts: UsePageContextOptions = {}): void {
  const store = usePageContextStore()
  const route = useRoute()
  const id = store.register({ routeKey: routeKeyOf(route), section, get, priority: opts.priority, allowPii: opts.allowPii })
  // Any route change re-keys; when the route leaves the page, the page unmounts and unregisters.
  const stop = watch(
    () => route.fullPath,
    () => store.rekey(id, routeKeyOf(route)),
  )
  onScopeDispose(() => {
    stop()
    store.unregister(id)
  })
}
