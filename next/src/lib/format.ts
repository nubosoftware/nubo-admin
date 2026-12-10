import { format, isValid, parseISO } from 'date-fns'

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
