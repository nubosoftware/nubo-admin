import {
  addDays,
  addHours,
  addMinutes,
  addMonths,
  addYears,
  endOfDay,
  endOfMonth,
  endOfYear,
  format,
  isValid,
  parse,
  startOfDay,
  startOfMonth,
  startOfYear,
} from 'date-fns'

export type DatePreset = 'today' | 'last7' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'last12' | 'custom'

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'thisYear', label: 'This year' },
  { id: 'last12', label: 'Last 12 months' },
  { id: 'custom', label: 'Custom' },
]

export interface DateRange<P extends string = DatePreset> {
  preset: P
  from?: string
  to?: string
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/**
 * Old Recordings ranges (inv §4.3), computed from `now` (local time). "Last month" is a rolling month
 * (now - 1 month -> today), not the previous calendar month. Custom keeps the given bounds.
 */
export function computeRange(preset: DatePreset, now: Date = new Date(), keep?: { from?: string; to?: string }): DateRange {
  const today = iso(now)
  switch (preset) {
    case 'today': return { preset, from: today, to: today }
    case 'last7': return { preset, from: iso(addDays(now, -7)), to: today }
    case 'thisMonth': return { preset, from: iso(startOfMonth(now)), to: today }
    case 'lastMonth': return { preset, from: iso(addMonths(now, -1)), to: today }
    case 'thisYear': return { preset, from: iso(startOfYear(now)), to: today }
    case 'last12': return { preset, from: iso(addMonths(now, -12)), to: today }
    default: return { preset: 'custom', from: keep?.from ?? today, to: keep?.to ?? today }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Preset lists for DateRangeSelect (M3): each page passes its own list; the default is the Recordings list above.

export interface RangeBounds {
  from: Date
  to: Date
}

/**
 * A choice in DateRangeSelect. `range` gets a fresh `now` on every call (pages call `resolveRange` per fetch, so a
 * preset never goes stale after midnight). The preset with id `custom` gets the typed dates (local midnight) as
 * `bounds` and returns null when they are missing.
 */
export interface RangePreset {
  id: string
  labelKey: string
  range: (now: Date, bounds?: RangeBounds) => RangeBounds | null
  /** Custom preset only: the days a fresh custom pick starts with when no dates are kept (default: today .. today). */
  customDefault?: (now: Date) => RangeBounds
}

export const CUSTOM_PRESET = 'custom'

const fixed = (id: string, labelKey: string, from: (now: Date) => Date, to: (now: Date) => Date = (n) => n): RangePreset => ({
  id,
  labelKey,
  range: (now) => ({ from: from(now), to: to(now) }),
})
const wholeDays: RangePreset['range'] = (_now, b) => (b ? { from: startOfDay(b.from), to: endOfDay(b.to) } : null)
/** Day precision: start of the first day .. end of the last day. */
const days = (id: string, labelKey: string, from: (now: Date) => Date): RangePreset => ({
  id,
  labelKey,
  range: (now) => ({ from: startOfDay(from(now)), to: endOfDay(now) }),
})

/**
 * Old Recordings / Reports ranges (day precision, whole days: "Last 7 days" = start of today-7 .. end of today, "Last
 * month" rolling).
 */
export const recordingsPresets: RangePreset[] = [
  days('today', 'Today', (n) => n),
  days('last7', 'Last 7 days', (n) => addDays(n, -7)),
  days('thisMonth', 'This month', startOfMonth),
  days('lastMonth', 'Last month', (n) => addMonths(n, -1)),
  days('thisYear', 'This year', startOfYear),
  days('last12', 'Last 12 months', (n) => addMonths(n, -12)),
  { id: CUSTOM_PRESET, labelKey: 'Custom', range: wholeDays },
]

/** Old Reports.vue 499-507: the same list and semantics as Recordings (inv §6.8-4, kept). */
export const reportsPresets: RangePreset[] = recordingsPresets

/**
 * Old Logs.vue 883-893 / 1218-1293 (ids kept, so saved page state stays valid): rolling windows to now, "Last month" =
 * the previous calendar month, custom = start of the first day .. end of the last day (default today-7d .. today).
 */
export const logsPresets: RangePreset[] = [
  fixed('last15min', 'Last 15 minutes', (n) => addMinutes(n, -15)),
  fixed('last1hour', 'Last hour', (n) => addHours(n, -1)),
  fixed('last4hours', 'Last 4 hours', (n) => addHours(n, -4)),
  fixed('last24hours', 'Last 24 hours', (n) => addHours(n, -24)),
  fixed('last7days', 'Last 7 days', (n) => addDays(n, -7)),
  fixed('last30days', 'Last 30 days', (n) => addDays(n, -30)),
  fixed('thisMonth', 'This month', startOfMonth),
  fixed('lastMonth', 'Last month', (n) => startOfMonth(addMonths(n, -1)), (n) => endOfMonth(addMonths(n, -1))),
  // A fresh custom pick starts at today-7d .. today (old Logs.vue).
  { id: CUSTOM_PRESET, labelKey: 'Custom', range: wholeDays, customDefault: (n) => ({ from: addDays(n, -7), to: n }) },
]

/** "This year" (calendar year to now) and "Last year" (the previous calendar year), like logsPresets' "Last month". */
export const thisYear: RangePreset = fixed('thisYear', 'This year', startOfYear)
export const lastYear: RangePreset = fixed('lastYear', 'Last year', (n) => startOfYear(addYears(n, -1)), (n) => endOfYear(addYears(n, -1)))

/**
 * Old SessionMonitor / AIUsage (inv §1.3, §3A): logsPresets (same ids and semantics) + This year + Last year, Custom
 * last (default today-7d .. today). The old default is Last 24 hours (`last24hours`).
 */
export const monitorPresets: RangePreset[] = [
  ...logsPresets.filter((p) => p.id !== CUSTOM_PRESET),
  thisYear,
  lastYear,
  logsPresets.find((p) => p.id === CUSTOM_PRESET)!,
]

const parseDay = (s?: string): Date | null => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = parse(s, 'yyyy-MM-dd', new Date())
  return isValid(d) ? d : null
}

/**
 * The bounds of a DateRangeSelect value, computed now: presets from `now` (stored from/to ignored), custom from the
 * typed dates. Null for an unknown preset, or a custom range that is incomplete, invalid or has from after to.
 */
export function resolveRange(value: { preset: string; from?: string; to?: string }, presets: RangePreset[], now: Date = new Date()): RangeBounds | null {
  const p = presets.find((x) => x.id === value.preset)
  if (!p) return null
  if (p.id !== CUSTOM_PRESET) return p.range(now)
  const from = parseDay(value.from)
  const to = parseDay(value.to)
  if (!from || !to || from > to) return null
  return p.range(now, { from, to })
}

/**
 * The value DateRangeSelect emits for a picked preset: its days as yyyy-MM-dd; custom keeps `keep`, else the list's
 * `customDefault`, else today.
 */
export function presetRange(id: string, presets: RangePreset[], now: Date = new Date(), keep?: { from?: string; to?: string }): DateRange<string> {
  const p = presets.find((x) => x.id === id)
  const r = p && p.id !== CUSTOM_PRESET ? p.range(now) : null
  if (!r) {
    const def = presets.find((x) => x.id === CUSTOM_PRESET)?.customDefault?.(now) ?? { from: now, to: now }
    return { preset: CUSTOM_PRESET, from: keep?.from ?? iso(def.from), to: keep?.to ?? iso(def.to) }
  }
  return { preset: id, from: iso(r.from), to: iso(r.to) }
}
