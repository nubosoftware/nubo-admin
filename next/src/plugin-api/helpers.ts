import i18n from '@/i18n'
import { errText } from '@/lib/httpError'
import { formatDuration } from '@/lib/format'
import { useSessionStore } from '@/stores/session'

/** Seconds → "1h 2m 3s" / "2m 3s" / "3s" (localized); null → `texts.missing` (default ''), 0 → `texts.zero` when given. */
export function fmtDuration(seconds: number | null, texts: { missing?: string; zero?: string } = {}): string {
  return formatDuration(seconds, (k, p) => i18n.global.t(k, p ?? {}), texts)
}

/**
 * Text for a caught request error: the server's `message` (or a plugin's `{error}`) string, else another Error's
 * message, else `fallback` (default: the localized "Error"). Axios's own English text is never shown.
 */
export function httpErrorMessage(e: unknown, fallback?: string): string {
  return errText(e, fallback ?? i18n.global.t('Error'))
}

/** The signed-in admin (session store): `activePlugins`, `checkPermission(path, mode)`, `mainDomain`, `siteAdmin`, ... */
export function useSession() {
  return useSessionStore()
}
