import { api } from './client'
import { enc, type StatusReply } from './util'

export interface StorageSize extends StatusReply {
  data?: { sizeGB?: number; sizeMB?: number; sizeKB?: number }
}

/** `sub` = 'general' or a device IMEI; omitted = total (inv §3.2 #5-7). */
const path = (email: string, sub?: string) => `api/storage/${enc(email)}${sub ? '/' + enc(sub) : ''}`

export const getStorage = (email: string, sub?: string) => api.get<StorageSize>(path(email, sub))

export const deleteStorage = (email: string, sub?: string) => api.del<StatusReply>(path(email, sub))
