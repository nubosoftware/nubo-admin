import { api } from './client'
import { enc, type StatusReply } from './util'

export type DeviceAction = 'endSession' | 'disable' | 'enable'

export const deviceAction = (email: string, imei: string, action: DeviceAction) =>
  api.post<StatusReply>(`api/devices/${enc(email)}/${enc(imei)}`, { action })

export const deleteDevice = (email: string, imei: string) =>
  api.del<StatusReply>(`api/devices/${enc(email)}/${enc(imei)}`)

export const addDevice = (email: string, uid: string, devicename: string) =>
  api.put<StatusReply>(`api/devices/${enc(email)}/${enc(uid)}`, { devicename })
