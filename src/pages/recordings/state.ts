import type { TableState } from '@/lib/tableQuery'
import { computeRange, type DatePreset, type DateRange } from '@/lib/dateRanges'

/** Same shape the old Vuetify page persisted in `page_data_Recordings.options`. */
export interface Opts {
  page: number
  itemsPerPage: number
  sortBy: string[]
  sortDesc: boolean[]
}

export const SIZES = [10, 25, 50, 100]
export const defaultOpts = (): Opts => ({ page: 1, itemsPerPage: 10, sortBy: [], sortDesc: [] })

/** Legacy values (itemsPerPage 5/-1, page < 1, missing arrays) become valid. */
export function sanitizeOpts(o: Partial<Opts> | null | undefined): Opts {
  const d = defaultOpts()
  if (!o || typeof o !== 'object') return d
  const sortBy = Array.isArray(o.sortBy) ? o.sortBy.filter((s) => typeof s === 'string') : []
  const sizeOk = SIZES.includes(o.itemsPerPage as number)
  return {
    page: sizeOk && Number.isInteger(o.page) && (o.page as number) >= 1 ? (o.page as number) : 1,
    itemsPerPage: sizeOk ? (o.itemsPerPage as number) : 10,
    sortBy,
    sortDesc: sortBy.map((_, i) => !!(Array.isArray(o.sortDesc) && o.sortDesc[i])),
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

/** The old page stored its range as these ids (`selectedDateRange`); the persisted key stays compatible. */
const LEGACY: Record<string, DatePreset> = {
  this_day: 'today',
  last_7_days: 'last7',
  this_month: 'thisMonth',
  last_month: 'lastMonth',
  this_year: 'thisYear',
  last_12_months: 'last12',
  custom: 'custom',
}
const toLegacy = (p: DatePreset) => Object.keys(LEGACY).find((k) => LEGACY[k] === p) ?? 'last_month'
export const legacyId = toLegacy

const ISO = /^\d{4}-\d{2}-\d{2}$/
/** Restore the range: presets are recomputed from "now" (as the old page), custom keeps the saved dates. */
export function restoreRange(id: unknown, from: unknown, to: unknown, now = new Date()): DateRange {
  const preset = typeof id === 'string' && LEGACY[id] ? LEGACY[id] : 'lastMonth'
  const keep = { from: typeof from === 'string' && ISO.test(from) ? from : undefined, to: typeof to === 'string' && ISO.test(to) ? to : undefined }
  return computeRange(preset, now, keep)
}

/** Tab index as the old page saved it: 0 Settings, 1 View Recordings. */
export const TAB_SETTINGS = 0
export const TAB_VIEW = 1
