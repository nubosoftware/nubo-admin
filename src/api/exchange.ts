import { api } from './client'
import type { StatusReply } from './util'

// Enterprise module (`ent/setupExchange.js`), inv §4.2. The group picker uses `listGroups` from `./groups`.

export type ExchangeGroupFilterMode = 'all' | 'include' | 'exclude'

/** Status 1 = configured, 0 = not configured. `port` is always "443": the real port is in `serverUrl`. */
export interface ExchangeReply extends StatusReply {
  serverUrl?: string
  port?: string
  sslType?: string
  groupFilterMode?: ExchangeGroupFilterMode
  /** `name` or `name#adDomain`. */
  groupFilterGroups?: string[]
}

export interface ExchangeSaveBody {
  serverUrl: string
  port: string
  sslType: '1' | '0'
  groupFilterMode: ExchangeGroupFilterMode
  groupFilterGroups: string[]
}

export const getExchange = () => api.get<ExchangeReply>('api/email')

/** Probes the server (ActiveSync) before saving. */
export const saveExchange = (body: ExchangeSaveBody) => api.post<StatusReply>('api/email', body)

/** Clears the org settings and every user's Exchange account (pushed to their devices): confirm first. */
export const deleteExchange = () => api.del<StatusReply>('api/email')
