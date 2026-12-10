import { addMonths, addDays, format, startOfMonth, startOfYear } from 'date-fns'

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

export interface DateRange {
  preset: DatePreset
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
