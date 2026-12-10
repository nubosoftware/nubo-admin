import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { checkUploadStatus, installUploadedApp } from '@/api/apps'
import { uploadFile } from '@/api/upload'
import { isNetworkError, usePolling } from '@/composables/usePolling'
import { apkStage } from './status'

export type UploadStage = 'idle' | 'upload' | 'server' | 'done' | 'error'

export interface UploadInput {
  file: File | null
  appType: string
  /** DEB only: install an APT package by name instead of uploading a file. */
  aptPackage: string
  rebuildImage: boolean
}

export interface UploadedDesc {
  packageName?: string
  appName?: string
  versionName?: string
  versionCode?: number | string
}

const isCancel = (e: unknown) => (e as { code?: string } | null)?.code === 'ERR_CANCELED'
const okStatus = (r: { status: string | number }) => Number(r.status) === 1

/**
 * The 3-step install: (1) `POST api/upload` (skipped for an APT package: the desktop module installs by
 * `packageName`, debs.js uploadApp with no `fileName`), (2) `PUT api/apps`, (3) poll `checkUploadStatus` every 1 s.
 * Cancel aborts the HTTP upload, stops polling and drops late replies (ruling §1.8-2/4); unmount stops polling.
 */
export function useAppUpload(opts: { onInstalled: () => void }) {
  const { t } = useI18n()
  const stage = ref<UploadStage>('idle')
  const pct = ref(0)
  const message = ref('')
  const desc = ref<UploadedDesc>({})
  const packageName = ref('')
  const busy = computed(() => stage.value === 'upload' || stage.value === 'server')

  let run = 0
  let disposed = false
  let controller: AbortController | undefined
  let pollPkg = ''

  const poller = usePolling(async () => {
    const my = run
    let r: Awaited<ReturnType<typeof checkUploadStatus>>
    try {
      r = await checkUploadStatus(pollPkg)
    } catch (e) {
      if (isNetworkError(e)) throw e // no reply: usePolling backs off and retries
      if (my === run) fail(`${t('Error installing apk')} - ${e}`) // an HTTP error (403/500) ends the poll instead of repeating it forever
      return
    }
    if (my !== run) return
    if (!okStatus(r)) return fail(`${t('Error installing apk')} - ${r.message ?? ''}`)
    const s = apkStage(r.apkStatus)
    if (s.kind === 'progress') {
      pct.value = s.pct
      message.value = t(s.key)
    } else if (s.kind === 'success') {
      poller.stop()
      stage.value = 'done'
      message.value = t('The apk was installed successfully')
      packageName.value = pollPkg
      opts.onInstalled()
    } else {
      fail(t(s.key))
    }
  }, { intervalMs: 1000, immediate: false })

  if (getCurrentScope()) onScopeDispose(() => { disposed = true; run++; controller?.abort(); poller.stop() })

  function fail(msg: string) {
    poller.stop()
    stage.value = 'error'
    message.value = msg
  }

  function cancel() {
    run++
    controller?.abort()
    controller = undefined
    poller.stop()
    stage.value = 'idle'
    pct.value = 0
    message.value = ''
  }

  function reset() {
    cancel()
    desc.value = {}
    packageName.value = ''
  }

  async function start(input: UploadInput): Promise<void> {
    if (disposed) return
    cancel()
    desc.value = {}
    packageName.value = ''
    const my = run
    const ctl = (controller = new AbortController())
    stage.value = 'upload'
    pct.value = 0
    message.value = t('Uploading file..')
    try {
      let fileName: string | undefined
      if (input.file) {
        const up = await uploadFile<{ status: string | number; uploadFileName?: string; message?: string }>('api/upload', input.file, {
          signal: ctl.signal,
          onProgress: (p) => { if (my === run) pct.value = p },
        })
        if (my !== run) return
        if (!okStatus(up)) return fail(`${t('Error uploading apk')} - ${up.message ?? ''}`)
        fileName = up.uploadFileName
      }
      stage.value = 'server'
      pct.value = 0
      message.value = t('Installing apk..')
      const r = await installUploadedApp({
        fileName,
        packageName: input.file ? '' : input.aptPackage,
        appType: input.appType,
        rebuildImage: input.rebuildImage,
      })
      if (my !== run) return
      if (!okStatus(r)) return fail(`${t('Error installing apk')} - ${r.message ?? ''}`)
      desc.value = r
      pollPkg = r.packageName ?? ''
      pct.value = 20
      poller.start()
    } catch (e) {
      if (my !== run || isCancel(e)) return
      fail(`${t(stage.value === 'upload' ? 'Error uploading apk' : 'Error installing apk')} - ${e}`)
    }
  }

  return { stage, pct, message, desc, packageName, busy, start, cancel, reset }
}
