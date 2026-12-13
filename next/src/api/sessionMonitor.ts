import { api } from './client'
import { enc, type StatusReply } from './util'

// Session-monitor plugin (memsy, server 0.3.19), inv §1.2 and §2.2. Every call is scoped by the plugin to the admin's
// selected org; errors arrive as HTTP 4xx/5xx `{error}` (read by lib/httpError).

export type MonitorSessionStatus = 'active' | 'processing' | 'completed' | 'error'
export type MonitorSeverity = 'low' | 'medium' | 'high' | 'critical'

/** A list row (POST api/memsy-session). `createdAt`/`updatedAt` are replaced by `start_time`/`end_time` when set. */
export interface MonitorSessionRow {
  id: string
  sessionTitle: string | null
  email: string | null
  deviceId: string | null
  deviceTitle: string | null
  status: MonitorSessionStatus | string
  createdAt: string
  updatedAt: string
  security_threat_severity: MonitorSeverity | string | null
  it_issues_severity: MonitorSeverity | string | null
  start_time: string | null
  /** NULL until the session's activity ends. */
  end_time: string | null
}

export interface MonitorSessionList extends StatusReply {
  count: number
  sessions: MonitorSessionRow[]
}

/** One recorded action; `action_data` is a JSON string array of events `{type, timestamp, data_key?, ...}`. */
export interface MonitorAction {
  id: string
  session_id: string
  timestamp: string
  action_type: string
  action_data: string
  /** 0.3.19 normalized events (`action_type: 'normalized_event'`): NULL on endpoint recordings. */
  event_type?: string | null
  actor?: unknown
  resource?: unknown
  payload?: unknown
  raw_source_id?: string | null
}

/** `story` is a JSON string `{actions:[{action, timestamp, intent?}]}`. */
export interface MonitorProcessingResult {
  session_id: string
  story: string
  latest_timestamp?: string | null
  createdAt?: string
  updatedAt?: string
}

/** GET api/memsy-session/<id>: every session column (incl. `embedding_vector`, never read) + actions + results. */
export interface MonitorSessionDetail extends MonitorSessionRow {
  maindomain?: string
  /** JSON string with `analysis` (see inv §2.2), or null. */
  metadata: string | null
  processed_at?: string | null
  /** 0.3.19: `endpoint_user` for Nubo recordings. */
  source_type?: string
  source_id?: string | null
  source_metadata?: unknown
  actions: MonitorAction[]
  processing_results: MonitorProcessingResult[]
}

/**
 * Client column id → the server sort key (the server lower-cases it). Time sorts on the plain `start_time` column:
 * the plugin's own default/`time`/`createdAt` order is a COALESCE built with the plugin's bundled sequelize, which
 * management's instance renders as ``ORDER BY ``. DESC`` → HTTP 500 (session-monitor 0.3.19, main.ts:1025-1040).
 */
export const SESSION_SORT_KEYS: Record<string, string> = {
  time: 'start_time',
  start_time: 'start_time',
  createdAt: 'start_time',
  email: 'email',
  sessionTitle: 'sessionTitle',
  deviceTitle: 'deviceTitle',
  status: 'status',
  security_threat_severity: 'security_threat_severity',
  it_issues_severity: 'it_issues_severity',
}

/** The plugin has no limit cap; the client never asks for more than this (ruling 3.8-S6, same rule here). */
export const MAX_PAGE_SIZE = 100

export interface ListSessionsQuery {
  offset: number
  limit: number
  sortBy?: string[]
  sortDesc?: boolean[]
  search?: string
  from?: string | Date
  to?: string | Date
}

const iso = (d: string | Date): string => (d instanceof Date ? d.toISOString() : d)
const clampLimit = (n: number): number => Math.min(Math.max(1, Math.trunc(Number(n)) || 1), MAX_PAGE_SIZE)

/** Sort pairs through a whitelist: an unknown key is dropped together with its direction (ruling §1.8-3/13). */
export function whitelistSort(
  sortBy: string[] | undefined,
  sortDesc: boolean[] | undefined,
  allowed: Record<string, string>,
): { sortBy: string[]; sortDesc: boolean[] } {
  const out = { sortBy: [] as string[], sortDesc: [] as boolean[] }
  ;(sortBy ?? []).forEach((k, i) => {
    const key = Object.prototype.hasOwnProperty.call(allowed, k) ? allowed[k] : undefined
    if (!key || out.sortBy.includes(key)) return
    out.sortBy.push(key)
    out.sortDesc.push(!!sortDesc?.[i])
  })
  return out
}

/** Used when no (allowed) sort is chosen: never send an empty sort (see SESSION_SORT_KEYS). */
export const DEFAULT_SESSION_SORT = { sortBy: ['start_time'], sortDesc: [true] }

/** POST api/memsy-session. Empty search and unset bounds are omitted; no sort chosen → start_time DESC. */
export const listSessions = (q: ListSessionsQuery) => {
  const sort = whitelistSort(q.sortBy, q.sortDesc, SESSION_SORT_KEYS)
  const body: Record<string, unknown> = {
    offset: Math.max(0, Math.trunc(Number(q.offset)) || 0),
    limit: clampLimit(q.limit),
    ...(sort.sortBy.length ? sort : DEFAULT_SESSION_SORT),
  }
  const search = q.search?.trim()
  if (search) body.search = search
  if (q.from) body.from = iso(q.from)
  if (q.to) body.to = iso(q.to)
  return api.post<MonitorSessionList>('api/memsy-session', body)
}

/** 404 `{error:'Session not found'}`; another org → 401 (not a logout: plugin 401s carry `{error}`). */
export const getSession = (id: string) => api.get<MonitorSessionDetail>(`api/memsy-session/${enc(id)}`)

/**
 * `<sessionId>/<uuid>.png` → `api/memsy-screenshot/<sessionId>/<uuid>.png`: each segment encoded, the `/` kept (the
 * core router splits it into arg1/arg2 and the plugin re-joins them).
 */
export const screenshotUrl = (dataKey: string): string =>
  `api/memsy-screenshot/${dataKey.split('/').map(enc).join('/')}`

/** The frame as a Blob (auth header, no token in the URL). Errors: 400 no key, 404 missing. */
export const getScreenshot = async (dataKey: string, signal?: AbortSignal): Promise<Blob> =>
  (await api.getBlob(screenshotUrl(dataKey), { signal })).blob

// ------------------------------------------------------------------------------------------------ Auth keys

export interface MonitorAuthKey {
  id: string
  /** The ingestion credential (`x-api-key`): show masked (ruling B4). */
  auth_key: string
  maindomain: string
  createdAt: string
  updatedAt: string
}

export const listKeys = () => api.get<StatusReply & { auth_keys: MonitorAuthKey[] }>('api/monitor-keys')

export const createKey = () =>
  api.post<StatusReply & { auth_key?: MonitorAuthKey }>('api/monitor-keys', {})

/** The key travels in the path (server follow-up); 404 `{error:'Auth key not found'}`. */
export const deleteKey = (authKey: string) => api.del<StatusReply>(`api/monitor-keys/${enc(authKey)}`)

// ------------------------------------------------------------------------------------------------ Alerts

export type AlertMethod = 'email' | 'sms'

export interface AlertForm {
  title: string
  condition_prompt: string
  notify_method: AlertMethod
  /** Comma-separated e-mails. */
  notify_users: string
  /** Comma-separated. */
  notify_entities: string
  notify_text: string
  /** Ignored for SMS: the title is sent (ruling B5). */
  notify_subject: string
}

export interface MonitorAlert extends AlertForm {
  id: number
  maindomain: string
  create_user: string
  createdAt: string
  updatedAt: string
}

/** Variables the plugin replaces in the subject (queueProcess.ts); the text gets these plus the next 5. */
export const ALERT_SUBJECT_VARS = ['sessionId', 'sessionTitle', 'email', 'deviceTitle'] as const
export const ALERT_TEXT_VARS = [
  ...ALERT_SUBJECT_VARS, 'securitySeverity', 'itSeverity', 'sessionSummary', 'overallAssessment', 'sessionUrl',
] as const

/**
 * `{var: '{var}'}` for every alert variable: pass to `t('sm-alert-default-subject' | 'sm-alert-default-text', ...)` so
 * the translated default template keeps the literal `{var}` tokens the plugin replaces.
 */
export const ALERT_VAR_TOKENS: Record<string, string> = Object.fromEntries(ALERT_TEXT_VARS.map((v) => [v, `{${v}}`]))

/** Exactly the 7 editable fields; SMS sends the title as the subject (the server requires one, ruling B5). */
export function alertBody(f: AlertForm): AlertForm {
  return {
    title: f.title,
    condition_prompt: f.condition_prompt,
    notify_method: f.notify_method,
    notify_users: f.notify_users ?? '',
    notify_entities: f.notify_entities ?? '',
    notify_text: f.notify_text,
    notify_subject: f.notify_method === 'sms' ? f.title : f.notify_subject,
  }
}

export const listAlerts = () =>
  api.get<StatusReply & { count: number; notifications: MonitorAlert[] }>('api/memsy-notification')

export const createAlert = (f: AlertForm) =>
  api.post<StatusReply & { notification?: MonitorAlert }>('api/memsy-notification', alertBody(f))

/** PUT only the editable fields (ruling §1.8-12), never id/maindomain/create_user/timestamps. */
export const updateAlert = (id: number | string, f: AlertForm) =>
  api.put<StatusReply & { notification?: MonitorAlert }>(`api/memsy-notification/${enc(String(id))}`, alertBody(f))

export const deleteAlert = (id: number | string) => api.del<StatusReply>(`api/memsy-notification/${enc(String(id))}`)

// ------------------------------------------------------------------------------------------------ Settings

/** GET reply: the stored row (booleans may be 0/1 from MySQL) or the defaults (redaction on). No `status`. */
export interface MonitorSettings {
  domain?: string
  securityAnalystCustomInstructions: string | null
  frameAnalyzerCustomInstructions: string | null
  filterSecrets: boolean | number
  filterPIIs: boolean | number
  createdAt?: string
  updatedAt?: string
}

export interface MonitorSettingsForm {
  securityAnalystCustomInstructions: string
  frameAnalyzerCustomInstructions: string
  /** "Redact secrets" (ruling B6). */
  filterSecrets: boolean
  /** "Redact personal data" (ruling B6). */
  filterPIIs: boolean
}

export const getSettings = () => api.get<MonitorSettings>('api/monitor-settings')

/**
 * All four fields every time: the server stores an omitted instruction as NULL and keeps an omitted switch. No
 * `updatedAt`/`domain` echoed back.
 */
export const saveSettings = (s: MonitorSettingsForm) =>
  api.put<MonitorSettings>('api/monitor-settings', {
    securityAnalystCustomInstructions: s.securityAnalystCustomInstructions ?? '',
    frameAnalyzerCustomInstructions: s.frameAnalyzerCustomInstructions ?? '',
    filterSecrets: !!s.filterSecrets,
    filterPIIs: !!s.filterPIIs,
  })

/** Deletes the org's row: defaults again (both switches on). HTTP 200 `{success:false, message}` when there was none. */
export const resetSettings = () => api.del<{ success: boolean; message?: string }>('api/monitor-settings')
