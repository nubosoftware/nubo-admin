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

export interface AppRow {
  appName?: string
  packageName: string
  imageUrl?: string
  versionName?: string
  versionCode?: number | string
  description?: string
  summary?: string
  categories?: string
  price?: number | string
  count?: number
  [k: string]: unknown
}

/** `GET api/apps` (inv §1.2). A missing `apps` array (empty result) becomes `[]`. */
export async function listApps(): Promise<StatusReply & { apps: AppRow[] }> {
  const d = await api.get<StatusReply & { apps?: AppRow[] }>('api/apps')
  return { ...d, apps: d.apps ?? [] }
}

/** `DELETE api/apps/<pkg>`; the old page sends a JSON body on DELETE, kept (ruling §1.8-7). */
export const deleteApp = (pkg: string, rebuildImage: boolean) =>
  api.del<StatusReply>(`api/apps/${enc(pkg)}`, { data: { rebuildImage } })

// Upload step 1 (`POST api/upload`, multipart/form-data, field `file`, axios timeout 600000 ms, progress = pct/2,
// reply `{status, uploadFileName, message}`) is the kit's `uploadFile` (src/api/upload.ts), not here.

export interface InstallUploadBody {
  /** Omitted for a DEB installed by APT package name (no upload; server: debs.js uploadApp). */
  fileName?: string
  packageName: string
  appType: string
  rebuildImage: boolean
}

/** Upload step 2, `PUT api/apps`: reply `{status, packageName, appName, versionName, versionCode, message}`. */
export const installUploadedApp = (body: InstallUploadBody) =>
  api.put<StatusReply & { packageName?: string; appName?: string; versionName?: string; versionCode?: number | string }>('api/apps', body)

/** Upload step 3, polled: `apkStatus` 1 copying, 2 installing, 0 done, <0 error / not found. */
export const checkUploadStatus = (pkg: string) =>
  api.get<StatusReply & { apkStatus?: number }>(`api/apps/${enc(pkg)}/checkUploadStatus`)

/** `GET api/apps/debs`: newline-separated apt lines (`pkg/dist ver arch`), first line is a header. */
export const listDebs = () => api.get<StatusReply & { aptList?: string }>('api/apps/debs')

export interface WebAppBody {
  appURL: string
  appName: string
  /** Base64 PNG, data-URL prefix already stripped. */
  icLauncher: string
}

/** `PUT api/apps/webapp` (URL launcher build). `ssoURL` equals `appURL`, `OrientationMode` is "0" as in the old page. */
export const buildWebApp = (b: WebAppBody) =>
  api.put<StatusReply & { apkname?: string }>('api/apps/webapp', {
    appURL: b.appURL, appName: b.appName, ssoURL: b.appURL, OrientationMode: '0', icLauncher: b.icLauncher,
  })

/** `GET api/apps/webapp?appURL=`: `URLLauncherStatus` 1 done, 2 building, 4 installing, 3 build error, 5 install error. */
export const getWebAppStatus = (appURL: string) =>
  api.get<StatusReply & { URLLauncherStatus?: number }>('api/apps/webapp', { params: { appURL } })
