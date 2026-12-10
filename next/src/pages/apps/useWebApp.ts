import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildWebApp, getWebAppStatus, type WebAppBody } from '@/api/apps'
import { isNetworkError, usePolling } from '@/composables/usePolling'
import { webAppStage } from './status'
import type { UploadStage } from './useAppUpload'

const okStatus = (r: { status: string | number }) => Number(r.status) === 1

/** "Generate Web App": `PUT api/apps/webapp`, then poll its status every 1 s until a terminal state (inv §1.2). */
export function useWebApp(opts: { onBuilt: () => void }) {
  const { t } = useI18n()
  const stage = ref<UploadStage>('idle')
  const pct = ref(0)
  const message = ref('')
  const packageName = ref('')
  const busy = computed(() => stage.value === 'server')

  let run = 0
  let disposed = false
  let appURL = ''

  const poller = usePolling(async () => {
    const my = run
    let r: Awaited<ReturnType<typeof getWebAppStatus>>
    try {
      r = await getWebAppStatus(appURL)
    } catch (e) {
      if (isNetworkError(e)) throw e // no reply: usePolling backs off and retries
      if (my === run) fail(`${t('Error building web app')} - ${e}`) // an HTTP error (403/500) ends the poll instead of repeating it forever
      return
    }
    if (my !== run) return
    if (!okStatus(r)) return fail(`${t('Error building web app')} - ${r.message ?? ''}`)
    const s = webAppStage(r.URLLauncherStatus)
    if (s.kind === 'progress') {
      pct.value = s.pct
      message.value = t(s.key)
    } else if (s.kind === 'success') {
      poller.stop()
      stage.value = 'done'
      message.value = t('Web app was generated successfully')
      opts.onBuilt()
    } else {
      fail(s.detail ? `${t(s.key)}: ${s.detail}` : t(s.key))
    }
  }, { intervalMs: 1000, immediate: false })

  if (getCurrentScope()) onScopeDispose(() => { disposed = true; run++; poller.stop() })

  function fail(msg: string) {
    poller.stop()
    stage.value = 'error'
    message.value = msg
  }

  function cancel() {
    run++
    poller.stop()
    stage.value = 'idle'
    pct.value = 0
    message.value = ''
  }

  async function start(input: WebAppBody): Promise<void> {
    if (disposed) return
    cancel()
    packageName.value = ''
    const my = run
    appURL = input.appURL
    stage.value = 'server'
    pct.value = 0
    message.value = t('Sending web app information..')
    try {
      const r = await buildWebApp(input)
      if (my !== run) return
      if (!okStatus(r)) return fail(`${t('Error building web app')} - ${r.message ?? ''}`)
      packageName.value = r.apkname ?? ''
      pct.value = 10
      message.value = t('Building web app...')
      poller.start()
    } catch (e) {
      if (my === run) fail(`${t('Error building web app')} - ${e}`)
    }
  }

  return { stage, pct, message, packageName, busy, start, cancel }
}
