import { format, isValid, parse } from 'date-fns'
import { formatDateTime } from '@/lib/format'

/** One table row: column key → server value. */
export type ReportRow = Record<string, string | number | null>
export interface SortItem {
  id: string
  desc: boolean
}

/** Column key as the old page built it (`header.replace(/ /g, "_")`). */
export const colKey = (header: string) => header.replace(/ /g, '_')

/** Daily reports, charted and shown by date ascending (§6.8-7). */
export const DAILY_REPORTS = ['6', '7']
/** Reports the server caps at 10 000 rows (§6.8-3). */
export const CAPPED_REPORTS = ['5', '6', '7', '8']
export const ROW_CAP = 10000
export const SIZES = [10, 25, 50, 100]

const cmp = (a: unknown, b: unknown): number => {
  const ea = a === null || a === undefined || a === ''
  const eb = b === null || b === undefined || b === ''
  if (ea || eb) return ea === eb ? 0 : ea ? -1 : 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

export function buildRows(code: string, headers: string[], values: (string | number | null)[][]): ReportRow[] {
  const keys = headers.map(colKey)
  const rows = values.map((v) => {
    const r: ReportRow = {}
    keys.forEach((k, i) => { r[k] = v[i] ?? null })
    return r
  })
  if (DAILY_REPORTS.includes(code) && keys[0]) {
    const k = keys[0]
    return rows.map((r, i) => ({ r, i })).sort((a, b) => cmp(a.r[k], b.r[k]) || a.i - b.i).map((x) => x.r)
  }
  return rows
}

/** Seconds → `H:MM:SS` (§6.8-8). */
export function formatDuration(v: unknown): string {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  const s = Math.max(0, Math.floor(n))
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

const TIME_COLUMNS = ['Insert_Time', 'Start_Time', 'End_Time', 'Event_Time']

/** The cell as displayed (and exported): time columns as a local date-time, duration H:MM:SS, others raw. */
export function formatCell(key: string, v: string | number | null | undefined): string | number {
  if (v === null || v === undefined) return ''
  if (TIME_COLUMNS.includes(key)) return formatDateTime(v)
  if (key === 'Session_Duration') return formatDuration(v)
  return v
}

/** Client search over every column, matching the raw or the displayed value. */
export function filterRows(rows: ReportRow[], keys: string[], search: string): ReportRow[] {
  const q = search.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((r) =>
    keys.some((k) => {
      const v = r[k]
      if (v === null || v === undefined) return false
      return String(v).toLowerCase().includes(q) || String(formatCell(k, v)).toLowerCase().includes(q)
    }),
  )
}

/** Multi-column sort on the raw values (stable; ids that name no column are ignored). */
export function sortRows(rows: ReportRow[], sorting: SortItem[]): ReportRow[] {
  const s = sorting.filter((x) => rows.length === 0 || x.id in rows[0]!)
  if (!s.length) return rows
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      for (const { id, desc } of s) {
        const c = cmp(a.r[id], b.r[id])
        if (c) return desc ? -c : c
      }
      return a.i - b.i
    })
    .map((x) => x.r)
}

// ---- page state (page_data_report_<code>, §6.8-15) ---------------------------------------------------------

/** The old page stored its range under these ids; the new key stays compatible. */
const LEGACY: Record<string, string> = {
  this_day: 'today',
  last_7_days: 'last7',
  this_month: 'thisMonth',
  last_month: 'lastMonth',
  this_year: 'thisYear',
  last_12_months: 'last12',
  custom: 'custom',
}
export const fromLegacy = (id: unknown): string => (typeof id === 'string' && LEGACY[id] ? LEGACY[id] : 'lastMonth')
export const toLegacy = (preset: string): string => Object.keys(LEGACY).find((k) => LEGACY[k] === preset) ?? 'last_month'

export interface ReportState {
  options: { sortBy: string[]; sortDesc: boolean[]; itemsPerPage: number }
  search: string
  selectedDateRange: string
  fromDate: string
  toDate: string
}

export const defaultState = (): ReportState => ({
  options: { sortBy: [], sortDesc: [], itemsPerPage: 10 },
  search: '',
  selectedDateRange: 'last_month',
  fromDate: '',
  toDate: '',
})

const ISO = /^\d{4}-\d{2}-\d{2}$/
/** A real calendar day as yyyy-MM-dd (rejects 2026-13-45, 2026-02-31). */
const validDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !ISO.test(s)) return false
  const d = parse(s, 'yyyy-MM-dd', new Date())
  return isValid(d) && format(d, 'yyyy-MM-dd') === s
}
export function sanitizeState(v: ReportState): ReportState {
  const d = defaultState()
  const o = v.options && typeof v.options === 'object' ? (v.options as Partial<ReportState['options']>) : {}
  const sortBy = Array.isArray(o.sortBy) ? o.sortBy.filter((s): s is string => typeof s === 'string') : []
  return {
    options: {
      sortBy,
      sortDesc: sortBy.map((_, i) => !!(Array.isArray(o.sortDesc) && o.sortDesc[i])),
      itemsPerPage: SIZES.includes(o.itemsPerPage as number) ? (o.itemsPerPage as number) : d.options.itemsPerPage,
    },
    search: typeof v.search === 'string' ? v.search : '',
    ...sanitizeRange(v),
  }
}

/** A custom range needs two valid days with from ≤ to, else the default range (Last month). */
function sanitizeRange(v: ReportState): Pick<ReportState, 'selectedDateRange' | 'fromDate' | 'toDate'> {
  const d = defaultState()
  const id = toLegacy(fromLegacy(v.selectedDateRange))
  const from = validDay(v.fromDate) ? v.fromDate : ''
  const to = validDay(v.toDate) ? v.toDate : ''
  if (id === 'custom' && (!from || !to || from > to)) return { selectedDateRange: d.selectedDateRange, fromDate: '', toDate: '' }
  return { selectedDateRange: id, fromDate: from, toDate: to }
}
