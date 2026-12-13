import { addDays, format, isValid, parseISO } from 'date-fns'
import type { Component } from 'vue'
import {
  AppWindow,
  BadgeCheck,
  Building2,
  CircleHelp,
  Database,
  DoorOpen,
  Folder,
  KeyRound,
  LogIn,
  Monitor,
  Puzzle,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCog,
  Users,
  UsersRound,
} from 'lucide-vue-next'
import type { EventLevel, EventRow, EventsQuery } from '@/api/events'
import { logsPresets, resolveRange } from '@/lib/dateRanges'
import type { TableState } from '@/lib/tableQuery'

// ---- tabs ------------------------------------------------------------------------------------------------------------

/** The old page saved the tab as its index (inv §7.1): 0 Events, 1 Syslog, 2 Files, 3 Versions. */
export const TABS = ['events', 'syslog', 'files', 'versions'] as const
export type LogsTab = (typeof TABS)[number]
/** Syslog / Files / Versions need `@/ r` (ruling §7.8-1). */
export const SITE_TABS: readonly LogsTab[] = ['syslog', 'files', 'versions']

export const tabIndex = (t: LogsTab) => TABS.indexOf(t)
/** The tab for a saved index; a site-only tab without `@/ r`, or anything unknown, is Events. */
export function tabOf(index: unknown, site: boolean): LogsTab {
  const tab = typeof index === 'number' ? TABS[index] : undefined
  if (!tab) return 'events'
  return SITE_TABS.includes(tab) && !site ? 'events' : tab
}

// ---- table options (Vuetify shape, as the old page persisted them) --------------------------------------------------

export interface Opts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}

export const EVENTS_SIZES = [5, 10, 15, 20, 50]
/** Sortable event columns (the server whitelist minus ID/eventtype, as the old headers). */
export const EVENTS_SORTABLE = ['time', 'level', 'actor', 'email']
export const SYSLOG_SIZES = [5, 10, 15]
/** "All" in the old footer (itemsPerPage -1); sent as limit 10000 (inv §7B). */
export const SYSLOG_ALL = 10000
export const SYSLOG_COLUMNS = ['Time', 'LogLevel', 'ServerName', 'ComponentType', 'Message']
export const CLIENT_SIZES = [10, 20, 50, 100]

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Sanitise saved options: unknown sizes → `size`, page ≥ 1, sort keys limited to `sortable` (all when omitted). */
export function sanitizeOpts(o: unknown, sizes: number[], size: number, sortable?: string[], single = false): Opts {
  const v = o && typeof o === 'object' && !Array.isArray(o) ? (o as Partial<Opts>) : {}
  const sizeOk = sizes.includes(v.itemsPerPage as number)
  let sortBy = strArr(v.sortBy).filter((s) => !sortable || sortable.includes(s))
  const desc = Array.isArray(v.sortDesc) ? v.sortDesc : []
  let sortDesc = strArr(v.sortBy)
    .map((s, i) => [s, !!desc[i]] as const)
    .filter(([s]) => !sortable || sortable.includes(s))
    .map(([, d]) => d)
  if (single) {
    sortBy = sortBy.slice(0, 1)
    sortDesc = sortDesc.slice(0, 1)
  }
  return {
    page: sizeOk && Number.isInteger(v.page) && (v.page as number) >= 1 ? (v.page as number) : 1,
    itemsPerPage: sizeOk ? (v.itemsPerPage as number) : size,
    sortBy,
    sortDesc,
  }
}

export const toTableState = (o: Opts, search = ''): TableState => ({
  pageIndex: o.page - 1,
  pageSize: o.itemsPerPage,
  sorting: o.sortBy.map((id, i) => ({ id, desc: !!o.sortDesc[i] })),
  globalFilter: search,
})

export const fromTableState = (s: TableState): Opts => ({
  page: s.pageIndex + 1,
  itemsPerPage: s.pageSize,
  sortBy: s.sorting.map((x) => x.id),
  sortDesc: s.sorting.map((x) => x.desc),
})

// ---- page state ------------------------------------------------------------------------------------------------------

export interface EventsFilters {
  eventTypes: number[]
  levels: EventLevel[]
  userEmails: string[]
  categories: string[]
}

export type SyslogLevel = '' | '3' | '4' | '6' | '7'
export const SYSLOG_LEVELS: { value: Exclude<SyslogLevel, ''>; labelKey: string }[] = [
  { value: '3', labelKey: 'Error' },
  { value: '4', labelKey: 'Warning' },
  { value: '6', labelKey: 'Info' },
  { value: '7', labelKey: 'Debug' },
]

/** `page_data_Logs` (inv §7.4): the old field names where they still mean the same. */
export interface LogsPageData {
  tab: number
  eventsOptions: Opts
  eventsSelectedDateRange: string
  eventsFromDate: string
  eventsToDate: string
  eventsFilters: EventsFilters
  eventsSearch: string
  options: Opts
  search: string
  logLevel: SyslogLevel
  comp: string
  serverName: string
  fileOptions: Opts
  versionsOptions: Opts
}

export const PAGE_FIELDS: (keyof LogsPageData)[] = [
  'tab',
  'eventsOptions',
  'eventsSelectedDateRange',
  'eventsFromDate',
  'eventsToDate',
  'eventsFilters',
  'eventsSearch',
  'options',
  'search',
  'logLevel',
  'comp',
  'serverName',
  'fileOptions',
  'versionsOptions',
]

const day = (d: Date) => format(d, 'yyyy-MM-dd')
const DAY = /^\d{4}-\d{2}-\d{2}$/
export const DEFAULT_RANGE = 'last24hours'

export function defaultPageData(now = new Date()): LogsPageData {
  return {
    tab: 0,
    eventsOptions: { page: 1, itemsPerPage: 10, sortBy: ['time'], sortDesc: [true] },
    eventsSelectedDateRange: DEFAULT_RANGE,
    // Custom range defaults (old eventsDateRangeChanged): today − 7 days … today.
    eventsFromDate: day(addDays(now, -7)),
    eventsToDate: day(now),
    eventsFilters: { eventTypes: [], levels: [], userEmails: [], categories: [] },
    eventsSearch: '',
    options: { page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] },
    search: '',
    logLevel: '',
    comp: '',
    serverName: '',
    fileOptions: { page: 1, itemsPerPage: 20, sortBy: [], sortDesc: [] },
    versionsOptions: { page: 1, itemsPerPage: 20, sortBy: ['componentName'], sortDesc: [false] },
  }
}

const LEVELS: EventLevel[] = ['info', 'warn', 'err']

/** Restore saved state (shared by every admin on the browser): `tab` dropped when the admin can't see it. */
export function sanitizePageData(v: LogsPageData, site: boolean, now = new Date()): LogsPageData {
  const d = defaultPageData(now)
  const f = (v.eventsFilters && typeof v.eventsFilters === 'object' ? v.eventsFilters : {}) as Partial<EventsFilters>
  const syslogOpts = { ...(v.options as Opts) }
  // The old "All" (-1) is our SYSLOG_ALL size.
  if (syslogOpts && (syslogOpts as Opts).itemsPerPage === -1) syslogOpts.itemsPerPage = SYSLOG_ALL
  return {
    tab: tabIndex(tabOf(v.tab, site)),
    eventsOptions: sanitizeOpts(v.eventsOptions, EVENTS_SIZES, 10, EVENTS_SORTABLE, true),
    eventsSelectedDateRange: logsPresets.some((p) => p.id === v.eventsSelectedDateRange) ? v.eventsSelectedDateRange : DEFAULT_RANGE,
    eventsFromDate: typeof v.eventsFromDate === 'string' && DAY.test(v.eventsFromDate) ? v.eventsFromDate : d.eventsFromDate,
    eventsToDate: typeof v.eventsToDate === 'string' && DAY.test(v.eventsToDate) ? v.eventsToDate : d.eventsToDate,
    eventsFilters: {
      eventTypes: Array.isArray(f.eventTypes) ? f.eventTypes.filter((x): x is number => Number.isInteger(x)) : [],
      levels: Array.isArray(f.levels) ? f.levels.filter((x): x is EventLevel => LEVELS.includes(x)) : [],
      userEmails: strArr(f.userEmails),
      categories: strArr(f.categories),
    },
    eventsSearch: typeof v.eventsSearch === 'string' ? v.eventsSearch : '',
    options: sanitizeOpts(syslogOpts, [...SYSLOG_SIZES, SYSLOG_ALL], 10, SYSLOG_COLUMNS),
    search: typeof v.search === 'string' ? v.search : '',
    logLevel: SYSLOG_LEVELS.some((l) => l.value === String(v.logLevel)) ? (String(v.logLevel) as SyslogLevel) : '',
    comp: typeof v.comp === 'string' ? v.comp : '',
    serverName: typeof v.serverName === 'string' ? v.serverName : '',
    fileOptions: sanitizeOpts(v.fileOptions, CLIENT_SIZES, 20, ['path', 'size', 'lastModified']),
    versionsOptions: sanitizeOpts(v.versionsOptions, CLIENT_SIZES, 20, ['componentName', 'componentIndex', 'version', 'buildTime']),
  }
}

// ---- events ----------------------------------------------------------------------------------------------------------

/**
 * The `POST api/events` body for the current state; the range bounds are computed now (ISO). Single-column sort
 * (ruling §7.8-6), default `time DESC`. Null when the custom range is incomplete or reversed.
 */
export function eventsQuery(ps: LogsPageData, now = new Date()): EventsQuery | null {
  const b = resolveRange({ preset: ps.eventsSelectedDateRange, from: ps.eventsFromDate, to: ps.eventsToDate }, logsPresets, now)
  if (!b) return null
  const o = ps.eventsOptions
  const f = ps.eventsFilters
  return {
    offset: (o.page - 1) * o.itemsPerPage,
    limit: o.itemsPerPage,
    sortBy: o.sortBy[0] ?? 'time',
    sortDirection: o.sortBy.length && !o.sortDesc[0] ? 'ASC' : 'DESC',
    s: b.from.toISOString(),
    e: b.to.toISOString(),
    eventtype: f.eventTypes,
    level: f.levels,
    category: f.categories,
    email: f.userEmails,
    text: ps.eventsSearch,
  }
}

export type LevelTone = 'info' | 'warn' | 'err' | 'unknown'
/** The level drives the colour (ruling §7.8-9). */
export function levelTone(level?: string | null): LevelTone {
  const l = (level ?? '').toLowerCase()
  return l === 'info' || l === 'warn' || l === 'err' ? l : 'unknown'
}
/** Old getLevelText: Info / Warning / Error; other values as sent, missing → Unknown. */
export function levelLabelKey(level?: string | null): string {
  if (!level) return 'Unknown'
  return { info: 'Info', warn: 'Warning', err: 'Error' }[level.toLowerCase()] ?? level
}
export const TONE_CLASS: Record<LevelTone, string> = {
  info: 'border-transparent bg-primary/10 text-primary',
  warn: 'border-transparent bg-warning/15 text-warning',
  err: 'border-transparent bg-destructive/15 text-destructive',
  unknown: 'border-transparent bg-muted text-muted-foreground',
}

/** Icons for the 13 server categories (`EV_CATEGORY_NAMES`); the chips themselves are neutral. */
export const CATEGORY_ICONS: Record<string, Component> = {
  AUTHENTICATION: LogIn,
  PASSWORD_MANAGEMENT: KeyRound,
  SECURITY_INCIDENTS: ShieldAlert,
  SECURITY_ADMINISTRATION: ShieldCheck,
  USER_MANAGEMENT: Users,
  PROFILE_MANAGEMENT: UserCog,
  DEVICE_MANAGEMENT: Smartphone,
  GROUP_MANAGEMENT: UsersRound,
  APPLICATION_MANAGEMENT: AppWindow,
  ACTIVATION_MANAGEMENT: BadgeCheck,
  SYSTEM_ADMINISTRATION: Settings,
  PLUGIN_EVENTS: Puzzle,
  ORGANIZATION_MANAGEMENT: Building2,
}
export const categoryIcon = (c?: string | null): Component => (c && CATEGORY_ICONS[c]) || Folder

const parse = (v?: string | null) => {
  if (!v) return null
  const d = parseISO(v)
  return isValid(d) ? d : null
}
/** `fmt` of an ISO time; invalid → the raw value. */
export function fmtTime(v: string | null | undefined, fmt: string): string {
  const d = parse(v)
  return d ? format(d, fmt) : (v ?? '')
}
export const SHORT_TIME = 'MMM dd, HH:mm'
export const FULL_TIME = 'PPPPp'

/** Old export (inv §7A) plus actor and category; `exported_by` = the admin (ruling §7.8-12). */
export function exportPayload(e: EventRow, admin: string, now = new Date()) {
  return {
    event_info: {
      eventtype: e.eventtype,
      eventTypeStr: e.eventTypeStr,
      category: e.category,
      categoryStr: e.categoryStr,
      actor: e.actor,
      email: e.email,
      time: e.time,
      level: e.level,
      extrainfo: e.extrainfo,
    },
    metadata: { exported_at: now.toISOString(), exported_by: admin },
  }
}
export const exportFileName = (e: EventRow) => `event-${e.eventtype}-${fmtTime(e.time, 'yyyy-MM-dd-HH-mm-ss')}.json`

// ---- syslog / versions -----------------------------------------------------------------------------------------------

/** Old cells: ≤3 Error, 4 Warning, ≤6 Information, else Debug. */
export function syslogLevel(n?: number | null): { labelKey: string; tone: LevelTone } {
  const v = Number(n)
  if (v <= 3) return { labelKey: 'Error', tone: 'err' }
  if (v === 4) return { labelKey: 'Warning', tone: 'warn' }
  if (v <= 6) return { labelKey: 'Information', tone: 'info' }
  return { labelKey: 'Debug', tone: 'unknown' }
}

export const COMPONENT_ICONS: Record<string, Component> = {
  'android-nubo-platform': Smartphone,
  frontend: Monitor,
  gateway: DoorOpen,
  management: UserCog,
  'platform-server': Server,
  mysql: Database,
}
export const componentIcon = (name: string): Component => COMPONENT_ICONS[name] ?? CircleHelp
/** These components have one instance: no index shown. */
export const NO_INDEX = ['android-nubo-platform', 'management', 'mysql']
