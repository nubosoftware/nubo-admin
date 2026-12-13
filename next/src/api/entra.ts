import { api } from './client'
import type { StatusReply } from './util'

// Enterprise module (`ent/entra/api.js`, all `/ w`). Errors come back as HTTP 200 `{status:0, message}`; an expired
// licence answers 404 (inv §0, §1.2).

export type EntraSyncMode = 'full' | 'delta' | 'auto'
export type EntraSyncStatus = 'ok' | 'error' | 'busy' | 'blocked' | 'partial'

export interface EntraConfig {
  tenantId: string
  clientId: string
  hasSecret: boolean
  selectedGroups: string[]
  allowedDomains: string[]
  deltaSync: boolean
  nestedGroups: boolean
  syncAllUsers: boolean
  lastSyncTime?: string | null
  lastFullSyncTime?: string | null
  lastSyncMode?: EntraSyncMode | string | null
  lastSyncStatus?: EntraSyncStatus | string | null
  lastSyncMessage?: string | null
}

export interface EntraGroupInfo {
  id: string
  displayName: string
  memberCount?: number
}

/** `config: null` = not configured. */
export interface EntraReply extends StatusReply {
  config?: EntraConfig | null
  selectedGroupsInfo?: EntraGroupInfo[]
  canEditDomains?: boolean
}

export interface EntraSaveBody {
  tenantId: string
  clientId: string
  /** Sent only when non-empty: a stored secret is never returned (`hasSecret`). */
  clientSecret?: string
  selectedGroups: string[]
  deltaSync: boolean
  nestedGroups: boolean
  syncAllUsers: boolean
}

export interface EntraSyncCounts {
  created?: number
  updated?: number
  disabled?: number
  skipped?: number
  failed?: number
}

export interface EntraSyncResult {
  status: EntraSyncStatus
  mode?: EntraSyncMode | string
  counts?: EntraSyncCounts
  message?: string
}

export interface EntraSigninReply extends StatusReply {
  enabled?: boolean
  adminEnabled?: boolean
  adminLoginConfigured?: boolean
  tenantIds?: string[]
  suggestedTenantId?: string
  clientIdConfigured?: boolean
  adminConsentClientId?: string
}

export interface EntraSigninBody {
  enabled: boolean
  adminEnabled: boolean
  tenantIds: string[]
}

export interface EntraSsoReply extends StatusReply {
  enabled?: boolean
  /** Certificate source; only `nubo-ca` exists today. */
  source?: string
  crlUrl?: string
  caAvailable?: boolean
  counts?: { active: number; revoked: number }
  missingApps?: string[]
}

export const getEntra = () => api.get<EntraReply>('api/entra')

/** First page is `search=""` (the old spec asserts it). */
export const searchEntraGroups = (search: string) =>
  api.get<StatusReply & { groups?: { id: string; displayName: string }[] }>(
    `api/entra/groups?search=${encodeURIComponent(search)}`,
  )

/** May start a sync server-side (groups selected or all users). No client timeout (long request). */
export function saveEntra(body: EntraSaveBody) {
  const { clientSecret, ...r } = body
  const rest = { ...r, tenantId: r.tenantId.trim(), clientId: r.clientId.trim() }
  return api.put<EntraReply>('api/entra', clientSecret ? { ...rest, clientSecret } : rest)
}

/** Full list (main domain included). */
export const saveEntraDomains = (domains: string[]) =>
  api.put<StatusReply & { config?: Pick<EntraConfig, 'allowedDomains'> }>('api/entra/domains', { domains })

/** The whole sync runs inside this request; `force` only after a `blocked` result. `mode` is never sent. */
export const syncEntra = (force = false) =>
  api.post<StatusReply & { result?: EntraSyncResult }>('api/entra/sync', force ? { force: true } : {})

export const deleteEntra = () => api.del<StatusReply>('api/entra')

export const getEntraSignin = () => api.get<EntraSigninReply>('api/entra/signin')

export const saveEntraSignin = (body: EntraSigninBody) => api.put<StatusReply>('api/entra/signin', body)

export const getEntraSso = () => api.get<EntraSsoReply>('api/entra/sso')

/** Turning it off revokes every certificate of the org (confirm first). */
export const setEntraSso = (enabled: boolean) => api.put<EntraSsoReply>('api/entra/sso', { enabled })

/** CA certificate (DER blob, 404 text when there is no CA): download with `responseType: 'blob'` through `downloadBlob`. */
export const ENTRA_SSO_CA_URL = 'api/entra/sso/ca.cer'

/** The CA certificate as a blob, for `downloadBlob`. An HTTP error carries the parsed JSON body (see `api.getBlob`). */
export const downloadEntraCa = () => api.getBlob(ENTRA_SSO_CA_URL)
