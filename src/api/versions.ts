import { api } from './client'
import type { StatusReply } from './util'

// Core `componentVersions.js` (`@/ r`), inv §7D. The server adds a synthetic `mysql` row.

export interface ComponentVersion {
  componentName: string
  componentIndex?: string | number | null
  version?: string
  buildTime?: string | null
}

export const getVersions = () => api.get<StatusReply & { results?: ComponentVersion[] }>('api/system/versions')
