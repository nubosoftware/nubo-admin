/** Pure status mappings for the long-running Apps operations (inventory §1.2). */

export type Stage =
  | { kind: 'progress'; pct: number; key: string }
  | { kind: 'success' }
  | { kind: 'error'; key: string; detail?: string }

/**
 * `checkUploadStatus.apkStatus`: 1 copying, 2 installing (any other positive too), 0 finished, negative error
 * (-1, also the server's "app not found"). `pct` is the progress inside the server phase (the bar shows 50 + pct/2).
 */
export function apkStage(apkStatus: number | undefined): Stage {
  if (apkStatus === undefined || Number.isNaN(Number(apkStatus))) return { kind: 'error', key: 'Error installing apk' }
  const s = Number(apkStatus)
  if (s === 0) return { kind: 'success' }
  if (s < 0) return { kind: 'error', key: 'Error installing apk' }
  if (s === 1) return { kind: 'progress', pct: 40, key: 'Processing apk..' }
  return { kind: 'progress', pct: 80, key: 'Installing app..' }
}

/** `api/apps/webapp` `URLLauncherStatus`: 1 done, 2 building, 4 installing, 3 build error, 5 install error. */
export function webAppStage(s: number | undefined): Stage {
  switch (Number(s)) {
    case 1: return { kind: 'success' }
    case 2: return { kind: 'progress', pct: 30, key: 'Building web app...' }
    case 4: return { kind: 'progress', pct: 60, key: 'Installing web app...' }
    case 3: return { kind: 'error', key: 'Build error' }
    case 5: return { kind: 'error', key: 'Install error' }
    default: return { kind: 'error', key: 'Unknown status', detail: String(s) }
  }
}
