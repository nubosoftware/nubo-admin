import { format, formatDistance, isValid, parseISO } from 'date-fns'

export interface StorageSize {
  sizeGB?: number
  sizeMB?: number
  sizeKB?: number
}

/** Old `formatStorageSize` rules (inventory §3.2 #5). */
export function formatStorage(s: StorageSize): string {
  if ((s.sizeGB ?? 0) >= 1) return `${Number(s.sizeGB).toFixed(2)} GB`
  if ((s.sizeMB ?? 0) >= 1) return `${Number(s.sizeMB).toFixed(2)} MB`
  if ((s.sizeKB ?? 0) >= 1) return `${s.sizeKB} KB`
  return '0 B'
}

export function formatDateTime(v?: string | number | Date | null): string {
  if (v === undefined || v === null || v === '') return ''
  const d = typeof v === 'string' ? parseISO(v) : new Date(v)
  return isValid(d) ? format(d, 'PPp') : String(v)
}

/** MB to GB (decimal, MB / 1000 as the old dashboard) with one decimal; missing -> em dash. */
export function gb(mb?: number): string {
  if (mb === undefined || mb === null || !Number.isFinite(mb)) return '—'
  return (mb / 1000).toFixed(1)
}

/** Old `printMem`: bytes / kb / mb / gb with one decimal; non-numeric -> empty. */
export function bytes(n?: number | null): string {
  if (n === undefined || n === null || Number.isNaN(Number(n))) return ''
  const b = Number(n)
  const kb = b / 1024
  if (kb < 1) return `${b} bytes`
  const mb = kb / 1024
  if (mb < 1) return `${kb.toFixed(1)} kb`
  const gb = mb / 1024
  if (gb < 1) return `${mb.toFixed(1)} mb`
  return `${gb.toFixed(1)} gb`
}

/** `n.n%`; non-numeric -> empty. */
export function percent(n?: number | string | null): string {
  if (n === undefined || n === null || n === '' || Number.isNaN(Number(n))) return ''
  return `${Number(n).toFixed(1)}%`
}

export function fromNow(v?: string | number | Date | null, now: Date = new Date()): string {
  if (v === undefined || v === null || v === '') return ''
  const d = typeof v === 'string' ? parseISO(v) : new Date(v)
  return isValid(d) ? formatDistance(d, now, { addSuffix: true }) : String(v)
}

/** moment `LL LTS` equivalent (date and time with seconds). */
export function dateTimeSeconds(v?: string | number | Date | null): string {
  if (v === undefined || v === null || v === '') return ''
  const d = typeof v === 'string' ? parseISO(v) : new Date(v)
  return isValid(d) ? format(d, 'PP pp') : String(v)
}

// ---- shared by the M4 pages (Session Monitor, Session View, AI Usage) and Logs --------------------------------------

/** `fmt` (date-fns) of an ISO time; missing → ''; invalid → the raw value. */
export function fmtTime(v: string | null | undefined, fmt = 'PPp'): string {
  if (!v) return ''
  const d = parseISO(v)
  return isValid(d) ? format(d, fmt) : v
}

/** An ISO time or epoch ms (number or digit string) → ms; NaN when missing or invalid. */
function timeMs(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v !== 'string' || !v.trim()) return NaN
  const s = v.trim()
  if (/^\d+$/.test(s)) return Number(s)
  const d = parseISO(s)
  return isValid(d) ? d.getTime() : NaN
}

/** Whole seconds (rounded, ≥ 0) from `start` to `end`; null when either is missing or invalid. */
export function durationSecondsBetween(start: unknown, end: unknown): number | null {
  const a = timeMs(start)
  const b = timeMs(end)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.max(0, Math.round((b - a) / 1000))
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/**
 * "1h 2m 3s" / "2m 3s" / "3s" (`sm-duration-*`). `missing` (default '') for a null duration, e.g. "In progress" or
 * "N/A"; `zero`, when given, for 0 s (e.g. "< 1 sec"). Both are already translated by the caller.
 */
export function formatDuration(sec: number | null, t: Translate, texts: { missing?: string; zero?: string } = {}): string {
  if (sec === null) return texts.missing ?? ''
  if (sec <= 0 && texts.zero !== undefined) return texts.zero
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h) return t('sm-duration-hms', { h, m, s })
  if (m) return t('sm-duration-ms', { m, s })
  return t('sm-duration-s', { s })
}

/** A DB boolean as MySQL / the plugins return it (`true`/`1`/`'1'`/`'true'`) → boolean; missing (`undefined`/`null`/`''`) → `dflt`. */
export function dbBool(v: unknown, dflt = false): boolean {
  if (v === undefined || v === null || v === '') return dflt
  return v === true || v === 1 || v === '1' || v === 'true'
}
