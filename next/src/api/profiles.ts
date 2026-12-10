import { api } from './client'
import { enc, type StatusReply } from './util'
import type { ServerQuery } from '@/lib/tableQuery'

export interface ProfileRow {
  email: string
  firstName?: string
  lastName?: string
  userName?: string
  isActive?: number | boolean
  isOnline?: number | boolean
  isAdmin?: number | boolean
  imageUrl?: string
  id?: number | string
  [k: string]: unknown
}

export interface ProfileList extends StatusReply {
  profiles: ProfileRow[]
  totalItems: number
}

/** `POST api/profiles` (inv §2.2). Missing `profiles`/`totalItems` (empty result) become `[]`/`0`. */
export async function listProfiles(q: ServerQuery & { adminFilter?: 'Y' | 'N' }): Promise<ProfileList> {
  const d = await api.post<Partial<ProfileList> & StatusReply>('api/profiles', q)
  return { ...d, profiles: d.profiles ?? [], totalItems: d.totalItems ?? 0 }
}

export interface OnlineProfile {
  email: string
  firstname?: string
  lastname?: string
  user_devices?: { devicename: string; imei: string; gateway?: string; platform?: string; localid?: string }[]
}

export const listOnlineProfiles = () => api.get<StatusReply & { profiles?: OnlineProfile[] }>('api/onlineProfiles')

export interface ProfileDetails {
  details: Record<string, unknown>
  apps?: { imageUrl?: string; appName: string; packageName: string; privateApp?: number | boolean }[]
  devices?: {
    deviceName: string
    IMEI: string
    insertTime?: string
    isOnline?: number | boolean
    isActive?: number | boolean
    platform?: string
    gateway?: string
    localid?: string
  }[]
  groups?: { groupName: string; adDomain?: string }[]
}

export const getProfile = (email: string) => api.get<StatusReply & ProfileDetails>(`api/profiles/${enc(email)}`)

export interface ProfileBody {
  first?: string
  last?: string
  manager?: string
  country?: string
  officePhone?: string
  mobilePhone?: string
  isActive?: boolean | number
}

/** New profile: PUT (inv §3.2 #2). */
export const createProfile = (email: string, body: ProfileBody) =>
  api.put<StatusReply>(`api/profiles/${enc(email)}`, body)

/** Existing profile: POST. */
export const updateProfile = (email: string, body: ProfileBody) =>
  api.post<StatusReply>(`api/profiles/${enc(email)}`, body)

export const inviteProfile = (email: string) => api.put<StatusReply>(`api/profiles/${enc(email)}/invite`)

export const deleteProfile = (email: string) => api.del<StatusReply>(`api/profiles/${enc(email)}`)
