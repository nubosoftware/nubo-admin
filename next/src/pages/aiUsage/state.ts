import { addDays, differenceInSeconds, format, isValid, parseISO } from 'date-fns'
import {
  AI_SORT_KEYS,
  DATA_TYPES,
  EXPOSURE_METHODS,
  POLICY_COMPLIANCE,
  PROMPT_TYPES,
  RISK_LEVELS,
  SERVICE_TYPES,
  VIOLATION_TYPES,
  unwrapList,
  type AiExposuresQuery,
  type AiPromptsQuery,
  type AiRowSession,
  type AiSessionsQuery,
  type AiUsageSession,
  type AiViolationsQuery,
  type DataType,
  type ExposureMethod,
  type PolicyCompliance,
  type PromptType,
  type RiskLevel,
  type ServiceType,
  type ViolationType,
} from '@/api/aiUsage'
import { CUSTOM_PRESET, monitorPresets, resolveRange } from '@/lib/dateRanges'
import { sanitizeOpts, type Opts } from '@/pages/logs/state'

export { fromTableState, toTableState, type Opts } from '@/pages/logs/state'

// ---- tabs ------------------------------------------------------------------------------------------------------------

/** The old page saved the tab as its index (inv §3.1): 0 Sessions … 3 Exposures, 4 Registry, 5 Settings. */
export const TABS = ['sessions', 'violations', 'prompts', 'exposures', 'registry', 'settings'] as const
export type AiTab = (typeof TABS)[number]
export const FINDING_TABS = ['sessions', 'violations', 'prompts', 'exposures'] as const
export type FindingTab = (typeof FINDING_TABS)[number]
export const isFindingTab = (t: AiTab): t is FindingTab => (FINDING_TABS as readonly string[]).includes(t)

export const tabIndex = (t: AiTab) => TABS.indexOf(t)
export function tabOf(index: unknown): AiTab {
  return (typeof index === 'number' && TABS[index]) || 'sessions'
}

// ---- page state (`page_data_AIUsageMonitor`, inv §3.6) ----------------------------------------------------------------

export interface SessionFilters {
  ai_service: string
  service_type: '' | ServiceType
  risk_level: '' | RiskLevel
}
export interface ViolationFilters {
  violation_type: '' | ViolationType
  service_name: string
  risk_level: '' | RiskLevel
}
export type TriStateStr = '' | 'true' | 'false'
export interface PromptFilters {
  ai_service: string
  prompt_type: '' | PromptType
  policy_compliance: '' | PolicyCompliance
  contains_sensitive_data: TriStateStr
}
export interface ExposureFilters {
  data_type: '' | DataType
  ai_service: string
  exposure_method: '' | ExposureMethod
  /** UI percent 0–100 (sent ÷ 100). */
  confidence: [number, number]
}

export interface AiPageData {
  tab: number
  selectedDateRange: string
  fromDate: string
  toDate: string
  usageSessionOptions: Opts
  violationOptions: Opts
  promptAnalysisOptions: Opts
  sensitiveExposureOptions: Opts
  sessionFilters: SessionFilters
  violationFilters: ViolationFilters
  promptFilters: PromptFilters
  exposureFilters: ExposureFilters
}

export interface FiltersOf {
  sessions: SessionFilters
  violations: ViolationFilters
  prompts: PromptFilters
  exposures: ExposureFilters
}

/** Old option keys kept (inv §3.6); filters are new (the old page did not save them). `search` is gone (B8). */
export const OPTS_KEY = {
  sessions: 'usageSessionOptions',
  violations: 'violationOptions',
  prompts: 'promptAnalysisOptions',
  exposures: 'sensitiveExposureOptions',
} as const satisfies Record<FindingTab, keyof AiPageData>
export const FILTER_KEY = {
  sessions: 'sessionFilters',
  violations: 'violationFilters',
  prompts: 'promptFilters',
  exposures: 'exposureFilters',
} as const satisfies Record<FindingTab, keyof AiPageData>

export const PAGE_FIELDS: (keyof AiPageData)[] = [
  'tab',
  'selectedDateRange',
  'fromDate',
  'toDate',
  ...Object.values(OPTS_KEY),
  ...Object.values(FILTER_KEY),
]

/** Old footer `[5,10,15,20,50]`, 10 per page (all ≤ the API's 100 cap). */
export const PAGE_SIZES = [5, 10, 15, 20, 50]
export const DEFAULT_RANGE = 'last24hours'
export const sortableOf = (tab: FindingTab) => Object.keys(AI_SORT_KEYS[tab])

const day = (d: Date) => format(d, 'yyyy-MM-dd')
const DAY = /^\d{4}-\d{2}-\d{2}$/
const opts = (): Opts => ({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })

export function defaultPageData(now = new Date()): AiPageData {
  return {
    tab: 0,
    selectedDateRange: DEFAULT_RANGE,
    fromDate: day(addDays(now, -7)),
    toDate: day(now),
    usageSessionOptions: opts(),
    violationOptions: opts(),
    promptAnalysisOptions: opts(),
    sensitiveExposureOptions: opts(),
    sessionFilters: { ai_service: '', service_type: '', risk_level: '' },
    violationFilters: { violation_type: '', service_name: '', risk_level: '' },
    promptFilters: { ai_service: '', prompt_type: '', policy_compliance: '', contains_sensitive_data: '' },
    exposureFilters: { data_type: '', ai_service: '', exposure_method: '', confidence: [0, 100] },
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
function oneOf<T extends string>(v: unknown, values: readonly T[]): '' | T {
  return typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : ''
}
/** A free-text filter (service name, `LIKE %v%` on the server): a trimmed string of at most 200 characters. */
const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '')
function tri(v: unknown): TriStateStr {
  if (v === true || v === 'true') return 'true'
  if (v === false || v === 'false') return 'false'
  return ''
}
function pctRange(v: unknown): [number, number] {
  if (!Array.isArray(v) || v.length !== 2) return [0, 100]
  const [a, b] = v.map((x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : NaN))
  if (!(a! >= 0 && b! <= 100 && a! <= b!)) return [0, 100]
  return [a!, b!]
}

/** Restore saved state (shared by every admin on the browser): unknown values fall back to the defaults. */
export function sanitizePageData(v: AiPageData, now = new Date()): AiPageData {
  const d = defaultPageData(now)
  // Legacy fix of the old page (inv §3.6): exposure sort `detected_time` → `detected_at`.
  const exp = obj(v.sensitiveExposureOptions)
  const expOpts = Array.isArray(exp.sortBy)
    ? { ...exp, sortBy: (exp.sortBy as unknown[]).map((s) => (s === 'detected_time' ? 'detected_at' : s)) }
    : exp
  const sf = obj(v.sessionFilters)
  const vf = obj(v.violationFilters)
  const pf = obj(v.promptFilters)
  const ef = obj(v.exposureFilters)
  return {
    tab: tabIndex(tabOf(v.tab)),
    selectedDateRange: monitorPresets.some((p) => p.id === v.selectedDateRange) ? v.selectedDateRange : DEFAULT_RANGE,
    fromDate: typeof v.fromDate === 'string' && DAY.test(v.fromDate) ? v.fromDate : d.fromDate,
    toDate: typeof v.toDate === 'string' && DAY.test(v.toDate) ? v.toDate : d.toDate,
    usageSessionOptions: sanitizeOpts(v.usageSessionOptions, PAGE_SIZES, 10, sortableOf('sessions')),
    violationOptions: sanitizeOpts(v.violationOptions, PAGE_SIZES, 10, sortableOf('violations')),
    promptAnalysisOptions: sanitizeOpts(v.promptAnalysisOptions, PAGE_SIZES, 10, sortableOf('prompts')),
    sensitiveExposureOptions: sanitizeOpts(expOpts, PAGE_SIZES, 10, sortableOf('exposures')),
    sessionFilters: { ai_service: text(sf.ai_service), service_type: oneOf(sf.service_type, SERVICE_TYPES), risk_level: oneOf(sf.risk_level, RISK_LEVELS) },
    violationFilters: {
      violation_type: oneOf(vf.violation_type, VIOLATION_TYPES),
      service_name: text(vf.service_name),
      risk_level: oneOf(vf.risk_level, RISK_LEVELS),
    },
    promptFilters: {
      ai_service: text(pf.ai_service),
      prompt_type: oneOf(pf.prompt_type, PROMPT_TYPES),
      policy_compliance: oneOf(pf.policy_compliance, POLICY_COMPLIANCE),
      contains_sensitive_data: tri(pf.contains_sensitive_data),
    },
    exposureFilters: {
      data_type: oneOf(ef.data_type, DATA_TYPES),
      ai_service: text(ef.ai_service),
      exposure_method: oneOf(ef.exposure_method, EXPOSURE_METHODS),
      confidence: pctRange(ef.confidence),
    },
  }
}

// ---- queries ---------------------------------------------------------------------------------------------------------

export interface QueryOf {
  sessions: AiSessionsQuery
  violations: AiViolationsQuery
  prompts: AiPromptsQuery
  exposures: AiExposuresQuery
}

const orNull = <T extends string>(v: T | ''): T | null => (v === '' ? null : v)
const triOf = (v: TriStateStr): boolean | null => (v === '' ? null : v === 'true')

/** The current range, computed now (presets never go stale); null for an incomplete or reversed custom range. */
export function rangeBounds(ps: AiPageData, now = new Date()) {
  return resolveRange({ preset: ps.selectedDateRange, from: ps.fromDate, to: ps.toDate }, monitorPresets, now)
}

/** The list request of a findings tab for the current state (unset filters → null, which the API omits). */
export function findingsQuery<K extends FindingTab>(tab: K, ps: AiPageData, now = new Date()): QueryOf[K] | null {
  const b = rangeBounds(ps, now)
  if (!b) return null
  const o = ps[OPTS_KEY[tab]]
  const base = {
    offset: (o.page - 1) * o.itemsPerPage,
    limit: o.itemsPerPage,
    sortBy: o.sortBy,
    sortDesc: o.sortDesc,
    from: b.from.toISOString(),
    to: b.to.toISOString(),
  }
  switch (tab) {
    case 'sessions': {
      const f = ps.sessionFilters
      return { ...base, ai_service: f.ai_service || null, service_type: orNull(f.service_type), risk_level: orNull(f.risk_level) } as QueryOf[K]
    }
    case 'violations': {
      const f = ps.violationFilters
      return { ...base, violation_type: orNull(f.violation_type), service_name: f.service_name || null, risk_level: orNull(f.risk_level) } as QueryOf[K]
    }
    case 'prompts': {
      const f = ps.promptFilters
      return {
        ...base,
        ai_service: f.ai_service || null,
        prompt_type: orNull(f.prompt_type),
        policy_compliance: orNull(f.policy_compliance),
        contains_sensitive_data: triOf(f.contains_sensitive_data),
      } as QueryOf[K]
    }
    default: {
      const f = ps.exposureFilters
      return {
        ...base,
        data_type: orNull(f.data_type),
        ai_service: f.ai_service || null,
        exposure_method: orNull(f.exposure_method),
        min_confidence: f.confidence[0] / 100,
        max_confidence: f.confidence[1] / 100,
      } as QueryOf[K]
    }
  }
}

/** The set filters only (for the chat context). */
export function activeFilters(f: object): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(f)) {
    if (v === '' || v == null) continue
    if (k === 'confidence' && Array.isArray(v) && v[0] === 0 && v[1] === 100) continue
    out[k] = v
  }
  return out
}

// ---- cell helpers ----------------------------------------------------------------------------------------------------

const parse = (v?: string | null) => {
  if (!v) return null
  const d = parseISO(v)
  return isValid(d) ? d : null
}
/** `fmt` of an ISO time; missing → ''; invalid → the raw value. */
export function fmtTime(v: string | null | undefined, fmt: string): string {
  const d = parse(v)
  return d ? format(d, fmt) : (v ?? '')
}
export const SHORT_TIME = 'MMM dd, HH:mm'
export const FULL_TIME = 'PPPPp'
export const MEDIUM_TIME = 'PPp'

/** Seconds from first to last detection; null when either is missing or invalid. */
export function durationSeconds(first?: string | null, last?: string | null): number | null {
  const a = parse(first)
  const b = parse(last)
  return a && b ? differenceInSeconds(b, a) : null
}
/** Old "Xh Ym Zs" / "< 1 sec" / "N/A". */
export function formatDuration(sec: number | null, t: (k: string, p?: Record<string, unknown>) => string): string {
  if (sec === null) return t('N/A')
  if (sec <= 0) return t('ai-duration-less-than-second')
  return t('ai-duration-hms', { h: Math.floor(sec / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 })
}

/** A 0–1 confidence (number or string) as 0–100; missing / not a number → null. */
export function toPercent(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n * 100)) : null
}

/** A JSON-string-or-array list field (risk factors, evidence). */
export const listOf = (v: unknown): string[] => unwrapList(v)

export const truthy = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true'

/** Interactions chip tone (old: 0 grey / 1 info / ≤ 5 success / ≤ 20 warning / > 20 error). */
export function interactionTone(n: unknown): 'neutral' | 'info' | 'ok' | 'warn' | 'bad' {
  const v = Number(n) || 0
  if (v <= 0) return 'neutral'
  if (v === 1) return 'info'
  if (v <= 5) return 'ok'
  if (v <= 20) return 'warn'
  return 'bad'
}

/** The service URL as a link target only when it is http(s) (ruling 3.8-12); anything else is shown as text. */
export function safeHttpUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null
  try {
    const u = new URL(v.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

export const userOf = (s?: AiRowSession | null) => s?.email || ''
export const deviceOf = (s?: AiRowSession | null) => s?.deviceTitle || ''

// ---- export (inv §3A; `exported_by` = the admin, ruling 3.8-14) ------------------------------------------------------

export function exportPayload(r: AiUsageSession, admin: string, now = new Date()) {
  return {
    session_info: {
      id: r.id,
      session_id: r.session_id,
      ai_service_name: r.ai_service_name,
      service_type: r.service_type,
      service_url: r.service_url,
      detection_method: r.detection_method,
      detection_confidence: r.detection_confidence,
      first_detected: r.first_detected,
      last_detected: r.last_detected,
      interaction_count: r.interaction_count,
      risk_level: r.risk_level,
      maindomain: r.maindomain,
    },
    user_info: r.session ? { email: r.session.email ?? null, device_id: r.session.deviceId ?? null, device_title: r.session.deviceTitle ?? null } : null,
    risk_factors: listOf(r.risk_factors),
    metadata: { exported_at: now.toISOString(), exported_by: admin },
  }
}
export const exportFileName = (r: AiUsageSession, now = new Date()) =>
  `ai-session-${String(r.session_id || r.id).replace(/[^\w.-]/g, '_')}-${format(now, 'yyyy-MM-dd-HH-mm-ss')}.json`

export { CUSTOM_PRESET }

/** Filter options plus a stored value missing from them (so it can be seen and cleared). */
export function withCurrent(options: { value: string; label: string }[], current: string) {
  return current && !options.some((o) => o.value === current) ? [{ value: current, label: current }, ...options] : options
}
