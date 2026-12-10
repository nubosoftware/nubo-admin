import { api } from './client'
import { enc, type StatusReply } from './util'

export interface AppDetailsData {
  appname?: string
  packagename?: string
  imageurl?: string
  summary?: string
  categories?: string
  description?: string
  versionname?: string
  versioncode?: number | string
  displayprotocol?: number | string
  base_image_app?: string | number | boolean
  [k: string]: unknown
}

export interface AppDetailsReply extends StatusReply {
  appDetails?: AppDetailsData
  totalNumOfUsers?: number
  emails?: { email: string; firstname?: string; lastname?: string }[]
  groups?: { groupName: string; adDomain?: string }[]
}

/** `GET api/apps/<pkg>` (inv §2.2). status != 1 is "App not found" (ruling §2.8-7), not a /Login redirect. */
export const getAppDetails = (pkg: string) => api.get<AppDetailsReply>(`api/apps/${enc(pkg)}`)

export interface AppDetailsBody {
  appName: string
  appDescription: string
  appSummary: string
  appCategories: string
  displayprotocol: string | number
}

/** `POST api/apps/<pkg>`; `displayprotocol` is sent as a string like the old `""+value`. */
export const saveAppDetails = (pkg: string, b: AppDetailsBody) =>
  api.post<StatusReply>(`api/apps/${enc(pkg)}`, { ...b, displayprotocol: `${b.displayprotocol}` })

/** Install to profiles (privateApp "1"). Success is status 1 or 2. */
export const installAppToProfiles = (pkg: string, emails: string[], appStoreOnly: boolean) =>
  api.post<StatusReply>(`api/apps/${enc(pkg)}/install`, { email: emails, privateApp: '1', appStoreOnly: appStoreOnly ? 1 : 0 })

/** Install to one group (privateApp "0"). */
export const installAppToGroup = (pkg: string, groupName: string, adDomain: string, appStoreOnly: boolean) =>
  api.post<StatusReply>(`api/apps/${enc(pkg)}/install`, {
    groupName: [groupName], adDomain: [adDomain], privateApp: '0', appStoreOnly: appStoreOnly ? 1 : 0,
  })

export const uninstallAppFromProfile = (pkg: string, email: string) =>
  api.post<StatusReply>(`api/apps/${enc(pkg)}/uninstall`, { email })

export const uninstallAppFromGroup = (pkg: string, groupName: string, adDomain: string) =>
  api.post<StatusReply>(`api/apps/${enc(pkg)}/uninstall`, { groupName, adDomain })
