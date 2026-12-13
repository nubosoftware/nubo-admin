import { defineStore } from 'pinia'
import {
  buildChatContext,
  type ChatPageContext,
  type ContextExtras,
  type ContextRoute,
  type PageContextSection,
  type PiiKind,
  type SectionInput,
} from '@/lib/chatContext'

export type { PageContextSection } from '@/lib/chatContext'

/**
 * Page context for the chat (inv §4.8-A), pull-based: pages register getters through `usePageContext`; the chat panel
 * calls `snapshot(route, extras)` when a message is sent. Only entries of the current route are evaluated, at that
 * moment. The entries live in a plain Map on purpose (not reactive): registering is O(1) and never triggers watchers,
 * and a getter never runs outside `snapshot`.
 */
export interface PageContextEntry {
  /** `routeKeyOf(route)` of the page that registered. */
  routeKey: string
  section: string
  priority?: number
  allowPii?: PiiKind[]
  get: () => PageContextSection | undefined
}

/** `name|fullPath`: same record with other params/query = another key (pages re-key when the route changes). */
export function routeKeyOf(route: { name?: unknown; fullPath: string }): string {
  return `${String(route.name ?? '')}|${route.fullPath}`
}

export const usePageContextStore = defineStore('pageContext', () => {
  const entries = new Map<number, PageContextEntry>()
  let nextId = 1

  function register(entry: PageContextEntry): number {
    const id = nextId++
    entries.set(id, entry)
    return id
  }
  function unregister(id: number): void {
    entries.delete(id)
  }
  function rekey(id: number, routeKey: string): void {
    const e = entries.get(id)
    if (e) e.routeKey = routeKey
  }
  function size(): number {
    return entries.size
  }

  /** The versioned snapshot for `route`: its registered sections (getters run now) + the given org/admin/routes. */
  function snapshot(route: ContextRoute & { fullPath: string }, extras: ContextExtras): ChatPageContext {
    const key = routeKeyOf(route)
    const sections: SectionInput[] = []
    for (const e of entries.values()) {
      if (e.routeKey !== key) continue
      let value: unknown
      try {
        value = e.get()
      } catch {
        value = { error: 'context unavailable' }
      }
      sections.push({ section: e.section, value, priority: e.priority ?? 0, allowPii: e.allowPii })
    }
    return buildChatContext({ ...extras, route, sections })
  }

  return { register, unregister, rekey, size, snapshot }
})
