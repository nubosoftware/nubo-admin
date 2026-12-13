import { api } from './client'
import type { StatusReply } from './util'

// Core `eventLog.js` (`/ r`, selected org), inv §7A. JSON POST body; `s`/`e` are ISO strings (epoch seconds would read as
// 1970).

export type EventLevel = 'info' | 'warn' | 'err'

export interface EventsQuery {
  offset: number
  limit: number
  /** One column (whitelist `ID,eventtype,email,actor,time,level`). */
  sortBy: string
  sortDirection: 'ASC' | 'DESC'
  s: string | Date
  e: string | Date
  eventtype?: number[]
  level?: EventLevel[]
  /** Category keys (`EV_CATEGORY_NAMES`). */
  category?: string[]
  /** Subject emails (exact). */
  email?: string[]
  /** `extrainfo LIKE %text%`. */
  text?: string
}

export interface EventRow {
  eventtype: number
  eventTypeStr: string
  category: string
  categoryStr: string
  email: string
  actor: string
  extrainfo: string
  time: string
  level: EventLevel | string
}

export interface EventTypeInfo {
  eventtype: number
  eventTypeStr: string
  category: string
  categoryStr: string
}

export interface EventsReply extends StatusReply {
  events?: EventRow[]
  total?: number
  eventTypes?: EventTypeInfo[]
  /** All categories (`EV_CATEGORY_NAMES`), whether or not any event type is listed. */
  categories?: { category: string; categoryStr: string }[]
}

const iso = (d: string | Date): string => (d instanceof Date ? d.toISOString() : d)

/** Filters are sent only when non-empty; `text` trimmed. */
export function queryEvents(q: EventsQuery) {
  const body: Record<string, unknown> = {
    offset: q.offset,
    limit: q.limit,
    sortBy: q.sortBy,
    sortDirection: q.sortDirection,
    s: iso(q.s),
    e: iso(q.e),
  }
  if (q.eventtype?.length) body.eventtype = q.eventtype
  if (q.level?.length) body.level = q.level
  if (q.category?.length) body.category = q.category
  if (q.email?.length) body.email = q.email
  const text = q.text?.trim()
  if (text) body.text = text
  return api.post<EventsReply>('api/events', body)
}
