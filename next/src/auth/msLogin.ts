import { api } from '@/api/client'
import { useSessionStore } from '@/stores/session'

// Microsoft sign-in to the admin portal (MSAL popup), port of the old src/modules/msLogin.js.
// The id token is returned to the caller and never stored here (MSAL runs with an in-memory cache). Never log it.
// @azure/msal-browser is pinned to 4.28.2 (as in the old app): the blank public/msal-redirect.html only works with MSAL 4.x popups.
// Upgrading to MSAL 5 requires changing that page (broadcastResponseToMainFrame()).
// MSAL is loaded on demand (separate chunk), so the login page does not ship it when the feature is off.

export type MsConfig = { microsoftLogin: false } | { microsoftLogin: true; clientId: string; authority: string }

export type MsErrorCode = 'nonce_unavailable' | 'nonce_invalid' | 'cancelled' | 'failed'

export class MsLoginError extends Error {
  constructor(public code: MsErrorCode) {
    super(code)
  }
}

declare global {
  interface Window {
    /** UI-test hook: only consulted when a test sets it; never set in production. */
    __nuboMsLoginStub?: (cfg: MsConfig) => Promise<string>
  }
}

interface ConfigResponse {
  status: number
  microsoftLogin?: boolean
  clientId?: string
  authority?: string
}

/** Any failure means "off": the login page stays without Microsoft sign-in. */
export async function getConfig(): Promise<MsConfig> {
  try {
    const r = await api.post<ConfigResponse>('api/auth/config', {})
    if (r && r.status == 1 && r.microsoftLogin && r.clientId && r.authority) {
      return { microsoftLogin: true, clientId: r.clientId, authority: r.authority }
    }
  } catch {
    // ignore
  }
  return { microsoftLogin: false }
}

/** The blank MSAL popup landing page, next to this app's index.html (public/msal-redirect.html). */
export function redirectUri(base: string = import.meta.env.BASE_URL, href: string = window.location.href): string {
  return new URL(`${base.replace(/\/?$/, '/')}msal-redirect.html`, href).href
}

/** -> id token. Rejects with an MsLoginError: nonce_unavailable (40), nonce_invalid (41), cancelled, failed. */
export async function signIn(cfg: MsConfig): Promise<string> {
  if (typeof window !== 'undefined' && typeof window.__nuboMsLoginStub === 'function') {
    return window.__nuboMsLoginStub(cfg)
  }
  if (!cfg.microsoftLogin) throw new MsLoginError('nonce_unavailable')
  let nonce: string
  try {
    const r = await api.post<{ status: number; nonce?: string }>('api/auth/entraNonce', { deviceid: useSessionStore().deviceid })
    if (r.status == 40) throw new MsLoginError('nonce_unavailable')
    if (r.status != 1 || !r.nonce) throw new MsLoginError('nonce_invalid')
    nonce = r.nonce
  } catch (err) {
    if (err instanceof MsLoginError) throw err
    throw new MsLoginError('nonce_unavailable')
  }
  try {
    const { PublicClientApplication } = await import('@azure/msal-browser')
    const uri = redirectUri()
    const pca = new PublicClientApplication({
      auth: {
        clientId: cfg.clientId,
        authority: cfg.authority,
        knownAuthorities: [new URL(cfg.authority).host],
        redirectUri: uri,
      },
      cache: { cacheLocation: 'memoryStorage' },
    })
    await pca.initialize()
    const result = await pca.loginPopup({
      scopes: ['openid', 'profile', 'email'],
      nonce,
      prompt: 'select_account',
      redirectUri: uri,
    })
    if (!result || !result.idToken) throw new MsLoginError('failed')
    return result.idToken
  } catch (err) {
    if (err instanceof MsLoginError) throw err
    const c = (err as { errorCode?: string } | null)?.errorCode
    if (c === 'user_cancelled' || c === 'popup_window_error' || c === 'empty_window_error' || c === 'interaction_in_progress') {
      throw new MsLoginError('cancelled')
    }
    throw new MsLoginError('failed')
  }
}
