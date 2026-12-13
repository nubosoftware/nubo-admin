import type { AdminPages, AdminPagesStatus, PluginRow } from '@/api/plugins'
import type { Tone } from '@/lib/tones'

/** `active` arrives as a boolean or 0/1. */
export const isActive = (p: Pick<PluginRow, 'active'>): boolean => p.active === true || Number(p.active) === 1

/** Plugin status chip (old page): 2 Loaded (green), 1 Error (red), anything else Not loaded. */
export function pluginStatus(status: unknown): { tone: Tone; labelKey: string } {
  const n = Number(status)
  if (n === 2) return { tone: 'ok', labelKey: 'Loaded' }
  if (n === 1) return { tone: 'bad', labelKey: 'Error' }
  return { tone: 'neutral', labelKey: 'Not loaded' }
}

const ADMIN_PAGES: Record<AdminPagesStatus, { tone: Tone; labelKey: string }> = {
  none: { tone: 'neutral', labelKey: 'No admin pages' },
  pending: { tone: 'info', labelKey: 'Building' },
  building: { tone: 'info', labelKey: 'Building' },
  ok: { tone: 'ok', labelKey: 'Admin pages ready' },
  needsMigration: { tone: 'warn', labelKey: 'Needs migration' },
  buildFailed: { tone: 'bad', labelKey: 'Build failed' },
}

/** The admin-pages badge; a missing or unknown status (older management) reads as `none`. */
export function adminPagesBadge(a: AdminPages | undefined): { status: AdminPagesStatus; tone: Tone; labelKey: string } {
  const status = a && a.status in ADMIN_PAGES ? a.status : 'none'
  return { status, ...ADMIN_PAGES[status] }
}

/**
 * Whether the admin-pages build after an activate / upload has settled. Management sets `pending` synchronously, then
 * `building` (or `needsMigration` / `none`), then `ok` / `buildFailed`: polling goes on while `pending` or `building`.
 */
export function adminPagesSettled(status: AdminPagesStatus): boolean {
  return status !== 'pending' && status !== 'building'
}
