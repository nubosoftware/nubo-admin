import { api } from './client'
import { arrayParams } from './params'
import { enc, type StatusReply } from './util'
import type { ServerQuery } from '@/lib/tableQuery'

export interface DeviceRow {
  email: string
  imei: string
  devicename?: string
  last_login?: string
  local_extension?: string | number | null
  assigned_phone_number?: string | null
  user?: { firstname?: string; lastname?: string }
  [k: string]: unknown
}

/**
 * `GET api/devices` (inv §3.2): the whole org's devices (ruling §3.7-1). Arrays serialised `sortBy[]=a` like the old
 * axios; dotted sort keys (`user.lastname`) are passed through unchanged.
 */
export async function listDevices(q: ServerQuery): Promise<StatusReply & { devices: DeviceRow[]; count: number }> {
  const d = await api.get<StatusReply & { devices?: DeviceRow[]; count?: number }>('api/devices', {
    params: q,
    paramsSerializer: { serialize: arrayParams },
  })
  return { ...d, devices: d.devices ?? [], count: d.count ?? 0 }
}

export type TelephonyAction = 'assignLocalExtension' | 'removeLocalExtension' | 'removeNumber'

const url = (email: string, imei: string) => `api/telephony/${enc(email)}/${enc(imei)}`

/** `POST api/telephony/<email>/<imei>` — email and IMEI encoded (ruling §3.7-5). */
export const telephonyAction = (email: string, imei: string, action: TelephonyAction) =>
  api.post<StatusReply>(url(email, imei), { action })

export const getAvailableNumbers = (email: string, imei: string) =>
  api.post<StatusReply & { availablePhoneNumbers?: { phoneNumber: string }[] }>(url(email, imei), { action: 'getAvailableNumbers' })

export const subscribeToNumber = (email: string, imei: string, phoneNumber: string) =>
  api.post<StatusReply>(url(email, imei), { action: 'subscribeToNumber', phoneNumber })
