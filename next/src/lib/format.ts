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
