import { addDays, format, isValid, parseISO } from 'date-fns'
import {
  ALERT_SUBJECT_VARS,
  ALERT_TEXT_VARS,
  DEFAULT_SESSION_SORT,
  SESSION_SORT_KEYS,
  type AlertForm,
  type ListSessionsQuery,
  type MonitorSessionRow,
  type MonitorSettings,
  type MonitorSettingsForm,
} from '@/api/sessionMonitor'
import { CUSTOM_PRESET, monitorPresets, resolveRange, type RangeBounds } from '@/lib/dateRanges'
import type { TableState } from '@/lib/tableQuery'
import { httpStatus } from '@/lib/httpError'
import { EMAIL_RE } from '@/lib/validation'

/** A load error the page gate handles (plugin 404 = not enabled, 403 = no permission) instead of an in-tab error. */
export const isGateError = (e: unknown): boolean => {
  const s = httpStatus(e)
  return s === 404 || s === 403
}

// ---- tabs (the old page saved the index: 0 list, 1 keys, 2 alerts, 3 settings; inv §1.1) ----------------------------

export const TABS = ['list', 'keys', 'alerts', 'settings'] as const
export type MonitorTab = (typeof TABS)[number]
export const tabIndex = (t: MonitorTab) => TABS.indexOf(t)
export const tabOf = (i: unknown): MonitorTab => (typeof i === 'number' && TABS[i]) || 'list'

// ---- table options (Vuetify shape, as the old page persisted them) --------------------------------------------------

export interface Opts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}

export const SESSION_SIZES = [5, 10, 15, 20, 50]
/** Real columns only (ruling §1.8-3/13): Duration and Actions are computed and never sent. */
export const SESSION_SORTABLE = ['start_time', 'email', 'sessionTitle', 'deviceTitle', 'status', 'security_threat_severity', 'it_issues_severity']
export const ALERT_SIZES = [10, 25, 50]
export const ALERT_SORTABLE = ['title', 'notify_method', 'condition_prompt', 'create_user']
export const KEY_SIZES = [5, 10, 25, 50]

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Saved options: unknown size → `size`, page ≥ 1, sort pairs limited to `sortable`. */
export function sanitizeOpts(o: unknown, sizes: number[], size: number, sortable: string[]): Opts {
  const v = o && typeof o === 'object' && !Array.isArray(o) ? (o as Partial<Opts>) : {}
  const sizeOk = sizes.includes(v.itemsPerPage as number)
  const desc = Array.isArray(v.sortDesc) ? v.sortDesc : []
  const pairs = strArr(v.sortBy)
    .map((s, i) => [s, !!desc[i]] as const)
    .filter(([s]) => sortable.includes(s))
  return {
    page: sizeOk && Number.isInteger(v.page) && (v.page as number) >= 1 ? (v.page as number) : 1,
    itemsPerPage: sizeOk ? (v.itemsPerPage as number) : size,
    sortBy: pairs.map(([s]) => s),
    sortDesc: pairs.map(([, d]) => d),
  }
}

export const toTableState = (o: Opts): TableState => ({
  pageIndex: o.page - 1,
  pageSize: o.itemsPerPage,
  sorting: o.sortBy.map((id, i) => ({ id, desc: !!o.sortDesc[i] })),
  globalFilter: '',
})
export const fromTableState = (s: TableState): Opts => ({
  page: s.pageIndex + 1,
  itemsPerPage: s.pageSize,
  sortBy: s.sorting.map((x) => x.id),
  sortDesc: s.sorting.map((x) => x.desc),
})

// ---- page state: `page_data_SessionMonitorList` (inv §1.6, the old field names) ---------------------------------------

export interface MonitorPageData {
  tab: number
  search: string
  options: Opts
  selectedDateRange: string
  /** Custom range days (yyyy-MM-dd). */
  fromDate: string
  toDate: string
  alertOptions: Opts
}

export const PAGE_FIELDS: (keyof MonitorPageData)[] = ['search', 'options', 'selectedDateRange', 'fromDate', 'toDate', 'tab', 'alertOptions']
export const DEFAULT_RANGE = 'last24hours'
const day = (d: Date) => format(d, 'yyyy-MM-dd')
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function defaultPageData(now = new Date()): MonitorPageData {
  return {
    tab: 0,
    search: '',
    options: { page: 1, itemsPerPage: 10, ...defaultSort() },
    selectedDateRange: DEFAULT_RANGE,
    fromDate: day(addDays(now, -7)),
    toDate: day(now),
    alertOptions: { page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] },
  }
}

/** Time descending: what the server applies when no sort is sent, so the table always shows it (lead note 15c224f). */
export const defaultSort = () => ({ sortBy: [...DEFAULT_SESSION_SORT.sortBy], sortDesc: [...DEFAULT_SESSION_SORT.sortDesc] })

/**
 * The session sort after a header click: only real columns; never "unsorted" (the server always sorts). Removing the
 * sort cycles Time desc → Time asc → (default) Time desc, so Time ascending stays reachable.
 */
export function sessionSort(next: { id: string; desc: boolean }[], prev: Opts): Pick<Opts, 'sortBy' | 'sortDesc'> {
  const real = next.filter((x) => SESSION_SORTABLE.includes(x.id))
  if (real.length) return { sortBy: real.map((x) => x.id), sortDesc: real.map((x) => x.desc) }
  const wasTimeDesc = prev.sortBy.length === 1 && prev.sortBy[0] === 'start_time' && prev.sortDesc[0]
  return wasTimeDesc ? { sortBy: ['start_time'], sortDesc: [false] } : defaultSort()
}

/** Restore saved state (shared by every admin on the browser): anything unknown falls back to the default. */
export function sanitizePageData(v: MonitorPageData, now = new Date()): MonitorPageData {
  const d = defaultPageData(now)
  return {
    tab: tabIndex(tabOf(v.tab)),
    search: typeof v.search === 'string' ? v.search : '',
    options: withDefaultSort(sanitizeOpts(v.options, SESSION_SIZES, 10, SESSION_SORTABLE)),
    selectedDateRange: monitorPresets.some((p) => p.id === v.selectedDateRange) ? v.selectedDateRange : DEFAULT_RANGE,
    fromDate: typeof v.fromDate === 'string' && DAY.test(v.fromDate) ? v.fromDate : d.fromDate,
    toDate: typeof v.toDate === 'string' && DAY.test(v.toDate) ? v.toDate : d.toDate,
    alertOptions: sanitizeOpts(v.alertOptions, ALERT_SIZES, 10, ALERT_SORTABLE),
  }
}

const withDefaultSort = (o: Opts): Opts => (o.sortBy.length ? o : { ...o, ...defaultSort() })

/** The range bounds, computed now (rolling presets end at this moment). Null: incomplete/reversed custom range. */
export const rangeBounds = (ps: MonitorPageData, now = new Date()): RangeBounds | null =>
  resolveRange({ preset: ps.selectedDateRange, from: ps.fromDate, to: ps.toDate }, monitorPresets, now)

/**
 * The `POST api/memsy-session` query for the current state (bounds computed now). Sort column ids map through the API
 * whitelist (`start_time` → `time`), so a stale or computed column never reaches the server. Null when the custom
 * range is unusable.
 */
export function sessionsQuery(ps: MonitorPageData, now = new Date()): ListSessionsQuery | null {
  const b = rangeBounds(ps, now)
  if (!b) return null
  const o = ps.options
  const pairs = o.sortBy.map((s, i) => [s, !!o.sortDesc[i]] as const).filter(([s]) => SESSION_SORTABLE.includes(s) && SESSION_SORT_KEYS[s])
  return {
    offset: (o.page - 1) * o.itemsPerPage,
    limit: o.itemsPerPage,
    sortBy: pairs.map(([s]) => s),
    sortDesc: pairs.map(([, d]) => d),
    search: ps.search.trim(),
    from: b.from.toISOString(),
    to: b.to.toISOString(),
  }
}

export const isCustom = (ps: MonitorPageData) => ps.selectedDateRange === CUSTOM_PRESET

// ---- formatting --------------------------------------------------------------------------------------------------------

const parse = (v?: string | null) => {
  if (!v) return null
  const d = parseISO(v)
  return isValid(d) ? d : null
}
/** `fmt` of an ISO time; invalid → the raw value, missing → ''. */
export function fmtTime(v: string | null | undefined, fmt = 'PPp'): string {
  const d = parse(v)
  return d ? format(d, fmt) : (v ?? '')
}

type T = (key: string, params?: Record<string, unknown>) => string

/** Duration of a session (end − start); null when it has not ended (or a bound is missing/invalid). */
export function durationSeconds(r: Pick<MonitorSessionRow, 'start_time' | 'end_time'>): number | null {
  const s = parse(r.start_time)
  const e = parse(r.end_time)
  if (!s || !e) return null
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / 1000))
}
export function formatDuration(sec: number | null, t: T): string {
  if (sec === null) return t('In progress')
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h) return t('sm-duration-hms', { h, m, s })
  if (m) return t('sm-duration-ms', { m, s })
  return t('sm-duration-s', { s })
}

// ---- auth keys (ruling B4) ---------------------------------------------------------------------------------------------

/** `abcd1234…`: the first 8 characters only. */
export const maskKey = (key: string): string => (key.length <= 8 ? '••••••••' : `${key.slice(0, 8)}…`)

function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.select()
    return document.execCommand('copy')
  } finally {
    ta.remove()
  }
}
/** Clipboard API, then the `execCommand('copy')` fallback (old page). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* denied or unavailable: legacy path */
  }
  try {
    return legacyCopy(text)
  } catch {
    return false
  }
}

// ---- alerts (ruling B5) ------------------------------------------------------------------------------------------------

export const splitList = (s: string): string[] =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export type AlertErrors = Partial<Record<'title' | 'condition_prompt' | 'notify_text' | 'notify_subject' | 'recipients' | 'notify_users', string>>

/** Client rules = server rules + recipients required + valid e-mails; the subject only for e-mail alerts. */
export function validateAlert(f: AlertForm, t: T): AlertErrors {
  const e: AlertErrors = {}
  if (!f.title.trim()) e.title = t('Title is required')
  if (!f.condition_prompt.trim()) e.condition_prompt = t('Condition prompt is required')
  if (!f.notify_text.trim()) e.notify_text = t('Notification text is required')
  if (f.notify_method === 'email' && !f.notify_subject.trim()) e.notify_subject = t('Subject is required for e-mail alerts')
  const users = splitList(f.notify_users)
  if (!users.length && !splitList(f.notify_entities).length) e.recipients = t('At least one recipient (Users or Entities) is required')
  const bad = users.find((u) => !EMAIL_RE.test(u))
  if (bad) e.notify_users = t('Invalid e-mail address: {email}', { email: bad })
  return e
}

/** Unique e-mails, the existing ones first, joined ", " (old "Add Selected"). */
export function mergeEmails(current: string, add: string[]): string {
  const out = splitList(current)
  for (const a of add) if (!out.some((x) => x.toLowerCase() === a.toLowerCase())) out.push(a)
  return out.join(', ')
}

export const varList = (vars: readonly string[]) => vars.map((v) => `{${v}}`).join(', ')
export const SUBJECT_VARS = varList(ALERT_SUBJECT_VARS)
export const TEXT_VARS = varList(ALERT_TEXT_VARS)

// ---- settings (ruling B6) ----------------------------------------------------------------------------------------------

/** MySQL may answer 0/1; a missing switch is on (the server default). */
export function bool(v: unknown, dflt = true): boolean {
  if (v === undefined || v === null || v === '') return dflt
  return v === true || v === 1 || v === '1' || v === 'true'
}

export const DEFAULT_SETTINGS: MonitorSettingsForm = {
  securityAnalystCustomInstructions: '',
  frameAnalyzerCustomInstructions: '',
  filterSecrets: true,
  filterPIIs: true,
}

export function settingsForm(s: MonitorSettings | undefined): MonitorSettingsForm {
  if (!s) return { ...DEFAULT_SETTINGS }
  return {
    securityAnalystCustomInstructions: s.securityAnalystCustomInstructions ?? '',
    frameAnalyzerCustomInstructions: s.frameAnalyzerCustomInstructions ?? '',
    filterSecrets: bool(s.filterSecrets),
    filterPIIs: bool(s.filterPIIs),
  }
}
