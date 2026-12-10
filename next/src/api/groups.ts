import { api } from './client'
import { enc, type StatusReply } from './util'

export interface GroupRef {
  groupName: string
  adDomain?: string
}

export interface GroupMember {
  email: string
  firstName?: string
  lastName?: string
}

/** Group URL parameter: `name`, or `name#adDomain` for AD groups (one encoded segment). */
export const groupParam = (name: string, adDomain?: string): string => (adDomain ? `${name}#${adDomain}` : name)

export const listGroups = () => api.get<StatusReply & { groups?: GroupRef[] }>('api/groups')

export const getGroupMembers = (param: string) =>
  api.get<StatusReply & { profiles?: GroupMember[] }>(`api/groups/${enc(param)}`)

/** A group is created by PUT with its first members (inv §5.2). */
export const createGroup = (name: string, emails: string[]) =>
  api.put<StatusReply>(`api/groups/${enc(name)}/`, { email: emails })

export const addGroupProfiles = (param: string, emails: string[]) =>
  api.post<StatusReply>(`api/groups/${enc(param)}/addProfiles`, { email: emails })

/** GET with a side effect, `email` repeated (inv §5.2). */
export const removeGroupProfiles = (param: string, emails: string[]) =>
  api.get<StatusReply>(`api/groups/${enc(param)}/removeProfiles`, {
    params: new URLSearchParams(emails.map((e) => ['email', e])),
  })

export const deleteGroup = (param: string) => api.del<StatusReply>(`api/groups/${enc(param)}`)
