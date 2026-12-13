import { api } from './client'
import { enc, type StatusReply } from './util'
import { MAX_PAGE_SIZE, whitelistSort } from './sessionMonitor'

// Session-monitor plugin AI-usage APIs (server 0.3.19, unchanged from 0.3.13), inv §3.2 / §3.2S, calls A1–A11.
// List bodies: `{offset, limit ≤ 100, sortBy[], sortDesc[], from?, to?, ...filters}`; unset filters are omitted, enum
// filters carry the DB values, boolean filters the strings 'true'/'false' (ruling B9). No `search`: no handler reads
// it (ruling B8).

// ------------------------------------------------------------------------------------------------ Enums (DB values)

export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const
export const SERVICE_TYPES = ['web', 'application', 'extension', 'api', 'unknown'] as const
export const DETECTION_METHODS = ['registry_match', 'url_pattern', 'content_analysis', 'ui_pattern', 'llm_classification'] as const
export const VIOLATION_TYPES = ['shadow_ai', 'unauthorized_service', 'data_exposure', 'policy_breach'] as const
export const PROMPT_TYPES = [
  'code_generation', 'data_query', 'sensitive_request', 'research', 'content_creation', 'analysis', 'translation', 'other',
] as const
export const POLICY_COMPLIANCE = ['compliant', 'violation', 'needs_review', 'unknown'] as const
export const DATA_TYPES = [
  'credentials', 'api_keys', 'source_code', 'personal_data', 'financial_data', 'health_data', 'proprietary_info', 'other',
] as const
export const EXPOSURE_METHODS = ['prompt', 'file_upload', 'screen_share', 'copy_paste'] as const
export const SERVICE_CATEGORIES = [
  'conversational_ai', 'code_assistant', 'content_generation', 'research_analysis', 'writing_assistant', 'translation',
  'voice_audio', 'api_integration', 'browser_extension', 'desktop_application', 'mobile_application',
  'business_intelligence', 'other',
] as const
/** Registry `accessMethod` ENUM (ruling 3.8-S7/25: the form offers only these). */
export const ACCESS_METHODS = ['web', 'desktop', 'mobile', 'api', 'extension'] as const
/** Registry `status` ENUM. */
export const SERVICE_STATUSES = ['active', 'learning', 'rejected'] as const

export type RiskLevel = (typeof RISK_LEVELS)[number]
export type ServiceType = (typeof SERVICE_TYPES)[number]
export type ViolationType = (typeof VIOLATION_TYPES)[number]
export type PromptType = (typeof PROMPT_TYPES)[number]
export type PolicyCompliance = (typeof POLICY_COMPLIANCE)[number]
export type DataType = (typeof DATA_TYPES)[number]
export type ExposureMethod = (typeof EXPOSURE_METHODS)[number]
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number]
export type AccessMethod = (typeof ACCESS_METHODS)[number]
export type ServiceStatus = (typeof SERVICE_STATUSES)[number]

/** Tri-state boolean filter: `undefined`/`null` = not filtering. */
export type TriState = boolean | null | undefined

// ------------------------------------------------------------------------------------------------ Rows

/** The joined monitored session (LEFT JOIN: may be null). */
export interface AiRowSession {
  email?: string | null
  deviceId?: string | null
  deviceTitle?: string | null
}

interface AiRowBase {
  id: string | number
  session_id: string | null
  maindomain: string
  session?: AiRowSession | null
  createdAt: string
  updatedAt: string
}

export interface AiUsageSession extends AiRowBase {
  ai_service_name: string
  service_type: ServiceType | string
  service_url: string | null
  detection_method: string | null
  /** 0–1. */
  detection_confidence: number | string | null
  first_detected: string
  last_detected: string
  interaction_count: number
  risk_level: RiskLevel | string
  /** JSON string or array of strings. */
  risk_factors: string | string[] | null
}

export interface AiPolicyViolation extends AiRowBase {
  detected_at: string
  violation_type: ViolationType | string
  service_name: string
  risk_level: RiskLevel | string
  /** null for data_exposure / policy_breach rows. */
  is_authorized: boolean | number | null
  evidence: string | string[] | null
  policy_violation_details: string | null
}

export interface AiPromptAnalysis extends AiRowBase {
  detected_at: string
  ai_service: string
  prompt_summary: string | null
  prompt_type: PromptType | string
  risk_level: RiskLevel | string
  policy_compliance: PolicyCompliance | string
  contains_sensitive_data: boolean | number
  risk_factors: string | string[] | null
  reasoning: string | null
}

export interface AiSensitiveExposure extends AiRowBase {
  detected_at: string
  data_type: DataType | string
  ai_service: string
  exposure_method: ExposureMethod | string
  risk_level: RiskLevel | string
  /** 0–1, string or number. */
  confidence: number | string
  content_hash: string | null
  mitigation_suggested: string | null
}

/** Registry row (camelCase). The four lists are JSON strings (possibly double-encoded, see `unwrapList`) or arrays. */
export interface AiService {
  id: number
  name: string
  description: string | null
  category: ServiceCategory | string
  riskLevel: RiskLevel | string
  accessMethod: AccessMethod | string
  allowed: boolean | number
  status: ServiceStatus | string
  isBuiltIn: boolean | number
  domains: string | string[] | null
  urlPatterns: string | string[] | null
  applicationNames: string | string[] | null
  windowTitlePatterns: string | string[] | null
  maindomain?: string
  createdAt?: string
  updatedAt?: string
}

export interface AiMonitorSettings {
  domain?: string
  aiMonitoringEnabled: boolean | number
  dynamicServiceLearning: boolean | number
  aiAnalysisCustomInstructions: string | null
}

// ------------------------------------------------------------------------------------------------ List bodies

export interface AiListQuery {
  offset: number
  limit: number
  sortBy?: string[]
  sortDesc?: boolean[]
  from?: string | Date
  to?: string | Date
}

/** Real columns per tab (computed columns are never sent: the server would 500 on tabs 0, 2, 3; ruling 3.8-13). */
export const AI_SORT_KEYS = {
  sessions: { first_detected: 'first_detected', last_detected: 'last_detected', ai_service_name: 'ai_service_name', service_type: 'service_type', interaction_count: 'interaction_count', risk_level: 'risk_level' },
  violations: { detected_at: 'detected_at', violation_type: 'violation_type', service_name: 'service_name', risk_level: 'risk_level' },
  prompts: { detected_at: 'detected_at', ai_service: 'ai_service', prompt_type: 'prompt_type', risk_level: 'risk_level', policy_compliance: 'policy_compliance', contains_sensitive_data: 'contains_sensitive_data' },
  exposures: { detected_at: 'detected_at', data_type: 'data_type', ai_service: 'ai_service', exposure_method: 'exposure_method', risk_level: 'risk_level', confidence: 'confidence' },
  /** The server always orders the registry by name ASC. */
  registry: { name: 'name' },
} satisfies Record<string, Record<string, string>>

const iso = (d: string | Date): string => (d instanceof Date ? d.toISOString() : d)
const boolStr = (v: TriState): 'true' | 'false' | undefined => (v == null ? undefined : v ? 'true' : 'false')

function listBody(q: AiListQuery, sortKeys: Record<string, string>, filters: Record<string, unknown>) {
  const body: Record<string, unknown> = {
    offset: Math.max(0, Math.trunc(Number(q.offset)) || 0),
    limit: Math.min(Math.max(1, Math.trunc(Number(q.limit)) || 1), MAX_PAGE_SIZE),
    ...whitelistSort(q.sortBy, q.sortDesc, sortKeys),
  }
  if (q.from) body.from = iso(q.from)
  if (q.to) body.to = iso(q.to)
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined || v === null || v === '') continue
    body[k] = typeof v === 'string' ? v.trim() : v
  }
  return body
}

export interface AiSessionsQuery extends AiListQuery {
  /** `LIKE %v%` on the service name. */
  ai_service?: string | null
  service_type?: ServiceType | null
  risk_level?: RiskLevel | null
}
/** A1. Server: `first_detected >= from AND last_detected <= to`. */
export const listAiSessions = (q: AiSessionsQuery) =>
  api.post<StatusReply & { count: number; sessions: AiUsageSession[] }>(
    'api/ai-usage-sessions',
    listBody(q, AI_SORT_KEYS.sessions, { ai_service: q.ai_service, service_type: q.service_type, risk_level: q.risk_level }),
  )

export interface AiViolationsQuery extends AiListQuery {
  violation_type?: ViolationType | null
  /** `LIKE %v%`. */
  service_name?: string | null
  risk_level?: RiskLevel | null
}
/** A2. No `is_authorized` filter (the server has none, ruling 3.8-5). `from` is ignored server-side (3.8-S3). */
export const listAiViolations = (q: AiViolationsQuery) =>
  api.post<StatusReply & { count: number; violations: AiPolicyViolation[] }>(
    'api/ai-policy-violations',
    listBody(q, AI_SORT_KEYS.violations, { violation_type: q.violation_type, service_name: q.service_name, risk_level: q.risk_level }),
  )

export interface AiPromptsQuery extends AiListQuery {
  ai_service?: string | null
  prompt_type?: PromptType | null
  risk_level?: RiskLevel | null
  policy_compliance?: PolicyCompliance | null
  contains_sensitive_data?: TriState
}
/** A3. `contains_sensitive_data` as 'true'/'false', omitted when unset (B9: the server filters whenever it is present). */
export const listAiPrompts = (q: AiPromptsQuery) =>
  api.post<StatusReply & { count: number; analyses: AiPromptAnalysis[] }>(
    'api/ai-prompt-analysis',
    listBody(q, AI_SORT_KEYS.prompts, {
      ai_service: q.ai_service, prompt_type: q.prompt_type, risk_level: q.risk_level,
      policy_compliance: q.policy_compliance, contains_sensitive_data: boolStr(q.contains_sensitive_data),
    }),
  )

export interface AiExposuresQuery extends AiListQuery {
  data_type?: DataType | null
  ai_service?: string | null
  exposure_method?: ExposureMethod | null
  risk_level?: RiskLevel | null
  /**
   * Lower confidence bound on the DB scale 0–1 (`confidence` is DECIMAL(3,2)). A value > 1 is read as a percentage and
   * divided by 100, so 60 and 0.6 are the same. ≤ 0 is not sent (the server ignores a falsy bound).
   */
  min_confidence?: number | null
  /**
   * Upper bound, same scale and percentage rule; ≥ 1 (100%) is not sent (no upper bound). Any narrower bound is sent,
   * including 0 (see `confidenceBounds`).
   */
  max_confidence?: number | null
}

/** A bound as 0–1 (a value > 1 is a percentage), or undefined when it is not a finite number. */
function unitBound(v: number | null | undefined): number | undefined {
  const n = typeof v === 'number' ? v : NaN
  if (!Number.isFinite(n)) return undefined
  return n > 1 ? n / 100 : n
}

/**
 * A stored confidence → 0–100 for `Meter` / display. The DB holds DECIMAL(3,2) 0–1, often as a string ("0.85" → 85);
 * a value > 1 is taken as already a percentage; clamped to 0–100; missing / non-numeric → null.
 */
export function confidencePct(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  if (!Number.isFinite(n)) return null
  return Math.min(100, Math.max(0, n > 1 ? n : n * 100))
}

/** A4. Confidence bounds: see `AiExposuresQuery`. */
export const listAiExposures = (q: AiExposuresQuery) =>
  api.post<StatusReply & { count: number; exposures: AiSensitiveExposure[] }>(
    'api/ai-sensitive-exposures',
    listBody(q, AI_SORT_KEYS.exposures, {
      data_type: q.data_type, ai_service: q.ai_service, exposure_method: q.exposure_method, risk_level: q.risk_level,
      ...confidenceBounds(q),
    }),
  )

const MAX_ZERO = 0.001

function confidenceBounds(q: AiExposuresQuery): { min_confidence?: number; max_confidence?: number } {
  const min = unitBound(q.min_confidence)
  const max = unitBound(q.max_confidence)
  return {
    min_confidence: min !== undefined && min > 0 ? min : undefined,
    // The server ignores a falsy bound, so "up to 0" is sent as 0.001: on DECIMAL(3,2) that matches exactly the
    // values ≤ 0.00, as the user asked.
    max_confidence: max === undefined || max >= 1 ? undefined : max > 0 ? max : MAX_ZERO,
  }
}

export interface AiRegistryQuery {
  offset: number
  limit: number
  category?: ServiceCategory | null
  risk_level?: RiskLevel | null
  access_method?: AccessMethod | null
  status?: ServiceStatus | null
  allowed?: TriState
  is_built_in?: TriState
}
/** A5. No dates (the registry is not time-bound); `allowed`/`is_built_in` as 'true'/'false' (B9). */
export const listAiServices = (q: AiRegistryQuery) =>
  api.post<StatusReply & { count: number; services: AiService[] }>(
    'api/ai-service-registry',
    listBody({ offset: q.offset, limit: q.limit, sortBy: ['name'], sortDesc: [false] }, AI_SORT_KEYS.registry, {
      category: q.category, risk_level: q.risk_level, access_method: q.access_method, status: q.status,
      allowed: boolStr(q.allowed), is_built_in: boolStr(q.is_built_in),
    }),
  )

/** A6: registry names for the AI Service / Service Name filters (first 100, sorted by the server). */
export const listAiServiceNames = async (): Promise<string[]> => {
  const r = await api.post<StatusReply & { services?: AiService[] }>('api/ai-service-registry', { offset: 0, limit: MAX_PAGE_SIZE })
  return [...new Set((r.services ?? []).map((s) => s.name).filter(Boolean))]
}

// ------------------------------------------------------------------------------------------------ Registry CRUD

/**
 * A stored list field → string[]. Accepts an array, a JSON string, and the double-encoded values the old UI caused
 * (`'["[\"a\",\"b\"]"]'` → `['a','b']`, any depth); a plain non-JSON string becomes one item; null/empty → [].
 * Only a JSON array is unwrapped: a string that decodes to anything else (`'"Untitled"'`) keeps its original text; an
 * item is unwrapped only when it decodes to an array of strings (`'["a"]'`), so `'[12]'` or `'{"a":1}'` stay as
 * written. Object items are skipped; numbers / booleans become their text.
 */
export function unwrapList(value: unknown, depth = 0): string[] {
  if (value == null || depth > 8) return []
  if (Array.isArray(value)) return value.flatMap((v) => unwrapItem(v, depth + 1))
  if (typeof value === 'string') {
    const s = value.trim()
    if (!s) return []
    const list = decodeArray(s, depth)
    return list ? unwrapList(list, depth + 1) : [s]
  }
  if (typeof value === 'object') return []
  return [String(value)]
}

/** JSON-decodes `s` (again while the result is a string, for string-encoded lists) → the array it ends in, else null. */
function decodeArray(s: string, depth: number): unknown[] | null {
  let cur: unknown = s
  for (let d = depth; typeof cur === 'string' && d <= 8; d++) {
    const t = cur.trim()
    if (!t.startsWith('[') && !t.startsWith('"')) return null
    try {
      cur = JSON.parse(t) as unknown
    } catch {
      return null
    }
  }
  return Array.isArray(cur) ? cur : null
}

function unwrapItem(v: unknown, depth: number): string[] {
  if (typeof v === 'string') {
    const s = v.trim()
    if (!s) return []
    // An item that is itself an encoded list of strings is unwrapped; an ordinary pattern stays as it is.
    const list = decodeArray(s, depth)
    return list && list.every((x) => typeof x === 'string') ? unwrapList(list, depth + 1) : [s]
  }
  return unwrapList(v, depth)
}

export interface AiServiceForm {
  name: string
  description: string
  category: ServiceCategory
  riskLevel: RiskLevel
  accessMethod: AccessMethod
  allowed: boolean
  status: ServiceStatus
  domains: string[]
  urlPatterns: string[]
  applicationNames: string[]
  windowTitlePatterns: string[]
}

const cleanList = (l: unknown): string[] =>
  [...new Set((Array.isArray(l) ? l : unwrapList(l)).map((x) => String(x).trim()).filter(Boolean))]

/** Only the editable fields, lists as real arrays (ruling B10); never `id`, `isBuiltIn`, timestamps. */
export function serviceBody(f: AiServiceForm): AiServiceForm {
  return {
    name: f.name.trim(),
    description: f.description ?? '',
    category: f.category,
    riskLevel: f.riskLevel,
    accessMethod: f.accessMethod,
    allowed: !!f.allowed,
    status: f.status,
    domains: cleanList(f.domains),
    urlPatterns: cleanList(f.urlPatterns),
    applicationNames: cleanList(f.applicationNames),
    windowTitlePatterns: cleanList(f.windowTitlePatterns),
  }
}

/**
 * A7. The server upserts on (org, name): a same-name service would be overwritten, so callers check
 * `serviceNameTaken` first and refuse (ruling 3.8-S7).
 */
export const createAiService = (f: AiServiceForm) =>
  api.post<StatusReply & { service?: AiService }>('api/ai-service-registry/create', serviceBody(f))

/** A8. Built-in services are editable (only delete is refused by the server). */
export const updateAiService = (id: number | string, f: AiServiceForm) =>
  api.put<StatusReply & { service?: AiService }>(`api/ai-service-registry/${enc(String(id))}`, serviceBody(f))

/** A9. Built-in → 400 `{error}`. */
export const deleteAiService = (id: number | string) => api.del<StatusReply>(`api/ai-service-registry/${enc(String(id))}`)

/**
 * True when the registry already has a service with this name (case-insensitive, trimmed), other than `exceptId`.
 * The registry has no name filter, so this pages through it (100 per request).
 */
export async function serviceNameTaken(name: string, exceptId?: number | string): Promise<boolean> {
  const want = name.trim().toLowerCase()
  if (!want) return false
  for (let offset = 0; ; offset += MAX_PAGE_SIZE) {
    const r = await api.post<StatusReply & { count?: number; services?: AiService[] }>('api/ai-service-registry', {
      offset, limit: MAX_PAGE_SIZE,
    })
    const rows = r.services ?? []
    if (rows.some((s) => s.name?.trim().toLowerCase() === want && String(s.id) !== String(exceptId ?? ''))) return true
    if (rows.length < MAX_PAGE_SIZE || offset + rows.length >= Number(r.count ?? 0)) return false
  }
}

// ------------------------------------------------------------------------------------------------ Settings

export interface AiMonitorSettingsForm {
  aiMonitoringEnabled: boolean
  dynamicServiceLearning: boolean
  aiAnalysisCustomInstructions: string
}

export const AI_SETTINGS_DEFAULTS: AiMonitorSettingsForm = {
  aiMonitoringEnabled: true,
  dynamicServiceLearning: true,
  aiAnalysisCustomInstructions: '',
}

/** A10: the raw settings object (no `status`). */
export const getAiSettings = () => api.get<AiMonitorSettings>('api/ai-monitor-settings')

/** A11: exactly the three fields (the GET reply's `domain` etc. are never echoed back). */
export const saveAiSettings = (s: AiMonitorSettingsForm) =>
  api.put<StatusReply & { settings?: AiMonitorSettings }>('api/ai-monitor-settings', {
    aiMonitoringEnabled: !!s.aiMonitoringEnabled,
    dynamicServiceLearning: !!s.dynamicServiceLearning,
    aiAnalysisCustomInstructions: s.aiAnalysisCustomInstructions ?? '',
  })
