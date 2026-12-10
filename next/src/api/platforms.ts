import { api } from './client'
import { enc, type StatusReply } from './util'

export type PlatId = string | number

export interface PlatformParams {
  platname?: string
  created_sessions_cnt?: number
  startTime?: string | number
  lastCheckStatus?: string
  lastCheckTime?: string | number
  lastCheckMsg?: string
  currentLoad?: number | string
  memActive?: number | string
  memTotal?: number | string
  memAvailable?: number | string
  [k: string]: unknown
}

export interface PlatformRow {
  platID: PlatId
  status: string
  sessions?: number
  platform_ip?: string
  params?: PlatformParams
}

export async function listPlatforms(): Promise<StatusReply & { platforms: PlatformRow[] }> {
  const d = await api.get<StatusReply & { platforms?: PlatformRow[] }>('api/platforms')
  return { ...d, platforms: d.platforms ?? [] }
}

type Op = StatusReply & { notifToken?: string }

/** `PUT api/platforms/<id>` (no body); reply carries `notifToken` for the long operation. */
export const startPlatform = (id: PlatId) => api.put<Op>(`api/platforms/${enc(String(id))}`)

export const stopPlatform = (id: PlatId, gracefully: boolean) =>
  api.del<Op>(`api/platforms/${enc(String(id))}`, { params: { gracefully: gracefully ? 'Y' : 'N' } })

export const enablePlatform = (id: PlatId) => api.get<StatusReply>(`api/platforms/${enc(String(id))}/enable`)

export const disablePlatform = (id: PlatId) => api.get<StatusReply>(`api/platforms/${enc(String(id))}/disable`)

export interface PlatformSession {
  email: string
  imei: string
  devicename?: string
  gateway?: string
  platform?: string
  localid?: string | number
  user?: { firstname?: string; lastname?: string }
}

export interface PlatformDetails extends StatusReply {
  platform_status?: string
  platform_ip?: string
  platform_type?: string
  sessions?: PlatformSession[]
  params?: PlatformParams & { ip?: string; vmname?: string; send_logs?: boolean | string; ssh_port?: number | string; platid?: PlatId }
  created_sessions_cnt?: number
}

export const getPlatform = (id: PlatId) => api.get<PlatformDetails>(`api/platforms/${enc(String(id))}`)

export const savePlatform = (id: PlatId, b: { ip: string; vmname: string; send_logs: boolean }) =>
  api.post<StatusReply>(`api/platforms/${enc(String(id))}`, b)

/** `POST api/devices/<email>/<imei>` `{action:"endSession"}`. */
export const endSession = (email: string, imei: string) =>
  api.post<StatusReply>(`api/devices/${enc(email)}/${enc(imei)}`, { action: 'endSession' })
