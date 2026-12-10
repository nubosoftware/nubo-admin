import { api } from './client'
import { enc, type StatusReply } from './util'
import type { ProfileRow } from './profiles'

/** Admin list: exactly `{adminFilter:"Y"}`, no paging (inv §6.2). Candidates use `listProfiles({..., adminFilter:'N'})`. */
export async function listAdmins(): Promise<StatusReply & { profiles: ProfileRow[] }> {
  const d = await api.post<StatusReply & { profiles?: ProfileRow[] }>('api/profiles', { adminFilter: 'Y' })
  return { ...d, profiles: d.profiles ?? [] }
}

export const getAdmin = (email: string) =>
  api.get<StatusReply & { details?: { admin?: { permissions?: string } } }>(`api/admins/${enc(email)}`)

export const saveAdmin = (email: string, permissions: Record<string, string>) =>
  api.put<StatusReply>(`api/admins/${enc(email)}`, { permissions: JSON.stringify(permissions) })

export const removeAdmin = (email: string) => api.del<StatusReply>(`api/admins/${enc(email)}`)
