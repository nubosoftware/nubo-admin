import { format } from 'date-fns'
import type { MonitorAction, MonitorProcessingResult, MonitorSessionDetail } from '@/api/sessionMonitor'
import { severityRank } from '@/lib/tones'

// Pure helpers for the SessionView page (inv §2.2/§2.3). Everything the server sends here is LLM output or JSON in
// strings: every reader is defensive (bad JSON, missing fields, odd casing never throw).

/** A timestamp as epoch ms: numbers are ms, numeric strings too, other strings go through Date.parse. NaN otherwise. */
export function toMs(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v !== 'string' || !v.trim()) return NaN
  const s = v.trim()
  if (/^\d+$/.test(s)) return Number(s)
  return Date.parse(s)
}

const parse = (s: unknown): unknown => {
  if (typeof s !== 'string') return s
  try {
    return JSON.parse(s)
  } catch {
    return undefined
  }
}

/** Sort ascending by `ts`; invalid times last in their original order. */
function byTime<T extends { ts: number }>(list: T[]): T[] {
  const key = (x: T) => (Number.isNaN(x.ts) ? Infinity : x.ts)
  return list.map((x, i) => ({ x, i })).sort((a, b) => key(a.x) - key(b.x) || a.i - b.i).map((e) => e.x)
}

export interface Frame {
  dataKey: string
  /** Epoch ms (NaN when the event had no valid timestamp). */
  ts: number
}

const FRAME_TYPES = new Set(['screenshot_full', 'screenshot'])

/** Screenshot events (`screenshot_full` | `screenshot` with a `data_key`) of every action, sorted by time. */
export function extractFrames(actions: MonitorAction[] | null | undefined): Frame[] {
  const out: Frame[] = []
  for (const a of actions ?? []) {
    const events = parse(a?.action_data)
    if (!Array.isArray(events)) continue
    for (const ev of events as Record<string, unknown>[]) {
      if (!ev || !FRAME_TYPES.has(ev.type as string)) continue
      if (typeof ev.data_key !== 'string' || !ev.data_key) continue
      out.push({ dataKey: ev.data_key, ts: toMs(ev.timestamp) })
    }
  }
  return byTime(out)
}

export interface ProcessingItem {
  action: string
  intent: string
  ts: number
}

/** Every story's `actions[]`, flattened and sorted ascending. */
export function extractProcessing(results: MonitorProcessingResult[] | null | undefined): ProcessingItem[] {
  const out: ProcessingItem[] = []
  for (const r of results ?? []) {
    const story = parse(r?.story) as { actions?: unknown } | undefined
    if (!story || !Array.isArray(story.actions)) continue
    for (const a of story.actions as Record<string, unknown>[]) {
      if (!a) continue
      out.push({ action: str(a.action), intent: str(a.intent), ts: toMs(a.timestamp) })
    }
  }
  return byTime(out)
}

/** ±2 s of the current frame = active (highlighted, sent to the chat). */
export const ACTIVE_WINDOW_MS = 2000

/**
 * Items at or before the current frame, newest first, with `active` = within ±2 s. No frame time (a session without
 * screenshots): everything, newest first, nothing active.
 */
export function visibleProcessing(items: ProcessingItem[], currentTs: number | null): { item: ProcessingItem; active: boolean }[] {
  const synced = currentTs !== null && !Number.isNaN(currentTs)
  const list = synced ? items.filter((i) => i.ts <= currentTs) : items.slice()
  return list.reverse().map((item) => ({ item, active: synced && Math.abs(item.ts - currentTs) <= ACTIVE_WINDOW_MS }))
}

// ------------------------------------------------------------------------------------------------ analysis

export interface MitrePattern {
  techniqueId?: string
  techniqueName?: string
  tacticNames?: string[]
}

export interface Finding {
  severity?: string
  description?: string
  justification?: string
  supportingActions?: unknown[]
  mitreAttackPatterns?: MitrePattern[]
}

export interface Analysis {
  sessionTitle?: string
  sessionSummary?: string
  potentialSecurityThreats?: Finding[]
  potentialItIssues?: Finding[]
  overallAssessment?: string
}

/** `metadata.analysis` (metadata is a JSON string; an object is accepted too). null when absent or unreadable. */
export function parseAnalysis(metadata: string | null | undefined): Analysis | null {
  const m = parse(metadata) as { analysis?: unknown } | undefined
  const a = m && typeof m === 'object' ? m.analysis : undefined
  return a && typeof a === 'object' ? (a as Analysis) : null
}

export const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v))

export const findings = (v: unknown): Finding[] => (Array.isArray(v) ? v.filter((f) => f && typeof f === 'object') : [])

/** Highest severity first (case-insensitive); unknown/missing last; stable. */
export function sortBySeverity<T extends { severity?: unknown }>(list: T[]): T[] {
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => severityRank(b.x.severity) - severityRank(a.x.severity) || a.i - b.i)
    .map((e) => e.x)
}

/** The highest known severity of the list, lower-case; null when none is known. */
export function highestSeverity(list: { severity?: unknown }[]): string | null {
  const top = sortBySeverity(list)[0]
  return top && severityRank(top.severity) > 0 ? String(top.severity).trim().toLowerCase() : null
}

const TECHNIQUE_ID = /^T\d{4}(\.\d{3})?$/

/** `https://attack.mitre.org/techniques/T1059/001/` for a valid id (`T1234` or `T1234.567`), else null. */
export function mitreUrl(id: unknown): string | null {
  const s = typeof id === 'string' ? id.trim() : ''
  if (!TECHNIQUE_ID.test(s)) return null
  return `https://attack.mitre.org/techniques/${s.split('.').join('/')}/`
}

export function uniqueTactics(f: Finding): string[] {
  const out: string[] = []
  for (const p of Array.isArray(f.mitreAttackPatterns) ? f.mitreAttackPatterns : []) {
    for (const n of Array.isArray(p?.tacticNames) ? p.tacticNames : []) {
      const s = str(n)
      if (s && !out.includes(s)) out.push(s)
    }
  }
  return out
}

// ------------------------------------------------------------------------------------------------ facts

export function durationParts(start: unknown, end: unknown): { h: number; m: number; s: number } | null {
  const a = toMs(start)
  const b = toMs(end)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  const total = Math.max(0, Math.round((b - a) / 1000))
  return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 }
}

/** `yyyy-MM-dd HH:mm:ss` (the old overlay format); '' for an invalid time. */
export function formatFrameTime(ms: number): string {
  return Number.isNaN(ms) ? '' : format(ms, 'yyyy-MM-dd HH:mm:ss')
}

/** `analysis.sessionTitle`, else `"<email> - <start>"` (start = start_time, else createdAt). */
export function sessionTitle(
  d: Pick<MonitorSessionDetail, 'email' | 'start_time' | 'createdAt'>,
  analysis: Analysis | null,
): string {
  const title = str(analysis?.sessionTitle)
  if (title) return title
  const when = formatFrameTime(toMs(d.start_time || d.createdAt))
  return [str(d.email), when].filter(Boolean).join(' - ')
}
