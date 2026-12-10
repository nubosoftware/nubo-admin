import { api } from './client'
import { enc, type StatusReply } from './util'

/** State-changing GET (inv §3.2 #17). */
export const reinstallApp = (pkg: string, email: string, privateApp: boolean) =>
  api.get<StatusReply>(`api/apps/${enc(pkg)}/install`, {
    params: { email, privateApp: privateApp ? 1 : 0, appStoreOnly: 0 },
  })

/** State-changing GET (inv §3.2 #16). */
export const deleteAppFromProfile = (pkg: string, email: string) =>
  api.get<StatusReply>(`api/apps/${enc(pkg)}/deleteFromProfiles`, { params: { email } })
