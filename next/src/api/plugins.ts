import { api } from './client'
import { uploadFile } from './upload'
import { enc, type StatusReply } from './util'

/** Admin console pages of a plugin, for the new console (management, ruling C2). */
/** `pending` is transient: set by activate/upload before the build starts. */
export type AdminPagesStatus = 'none' | 'pending' | 'building' | 'ok' | 'needsMigration' | 'buildFailed'
export interface AdminPages {
  status: AdminPagesStatus
  /** Compiler output with `buildFailed`; why there are no pages with `none` (e.g. the new console is off). */
  message?: string
}

/** Plugin status: 0 not loaded (also every inactive plugin), 1 error, 2 loaded. */
export const PLUGIN_STATUS = { notLoaded: 0, error: 1, loaded: 2 } as const

export interface PluginRow {
  id: string
  name?: string
  version?: string
  description?: string
  active: boolean | number
  status: number | string
  error?: string
  adminPages?: AdminPages
}

/** One configuration descriptor (management plugin.js JSDoc + `enumValues`). */
export interface ConfDescription {
  key: string
  name?: string
  dataType?: 'string' | 'number' | 'boolean' | 'object' | 'array' | string
  defaultValue?: unknown
  secretValue?: boolean
  enumValues?: string[]
}

export interface PluginDetails extends PluginRow {
  configuration?: Record<string, unknown> | null
  confDescriptions?: ConfDescription[] | null
}

/** What `GET api/plugins/<id>` puts in a secret value that is set (the value itself is never sent). */
export const SECRET_PLACEHOLDER = '***SECRET_VALUE_SET***'

export async function listPlugins(): Promise<StatusReply & { results: PluginRow[] }> {
  const d = await api.get<StatusReply & { results?: PluginRow[] }>('api/plugins')
  return { ...d, results: Array.isArray(d.results) ? d.results : [] }
}

export const getPlugin = (id: string) => api.get<StatusReply & { plugin?: PluginDetails }>(`api/plugins/${enc(id)}`)

/** Activate / deactivate (`POST api/plugins/<id>` `{active}`). */
export const setPluginActive = (id: string, active: boolean) => api.post<StatusReply>(`api/plugins/${enc(id)}`, { active })

/** Configuration only (no `active`, ruling C14: a stale page never re-toggles the plugin). */
export const savePluginConfig = (id: string, configuration: Record<string, unknown>) =>
  api.post<StatusReply>(`api/plugins/${enc(id)}`, { configuration })

export const deletePlugin = (id: string) => api.del<StatusReply>(`api/plugins/${enc(id)}`)

/**
 * Upload a plugin package (`PUT api/plugins`, multipart field `file`), or an update of plugin `id`
 * (`PUT api/plugins/<id>`; the server refuses a package with another id). A new upload replies with the plugin `id`.
 */
export const uploadPlugin = (file: File, opts: { id?: string; onProgress?: (pct: number) => void; signal?: AbortSignal } = {}) =>
  uploadFile<StatusReply & { id?: string }>(opts.id ? `api/plugins/${enc(opts.id)}` : 'api/plugins', file, {
    method: 'PUT',
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: 600000,
  })
