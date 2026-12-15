import { api } from '@/api/client'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

const INTERVAL_MS = 10000

interface ValidateLoginResponse {
  status: number
  activePlugins?: unknown
}

// One watch for the whole app (the old App.vue had a single login loop).
let timer: ReturnType<typeof setTimeout> | undefined
let current = ''

function clear() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
}

/** Report the timeout for the audit log BEFORE the identity is cleared; failures are ignored. */
async function reportSessionTimeout() {
  const { email, mainDomain } = useSessionStore()
  if (!email || !mainDomain) return
  try {
    await api.get(`api/auth/sessionTimeout?email=${encodeURIComponent(email)}&domain=${encodeURIComponent(mainDomain)}`)
  } catch {
    /* ignored */
  }
}

async function check(token: string) {
  const session = useSessionStore()
  const ui = useUiStore()
  if (!session.adminLoginToken || session.adminLoginToken !== token) return
  try {
    const res = await api.get<ValidateLoginResponse>('api/validateLogin')
    if (current !== token) return
    if (res.status == 1) {
      schedule(token, false)
      if (Array.isArray(res.activePlugins)) {
        session.activePlugins = res.activePlugins as string[]
        session.commit()
      }
    } else {
      void reportSessionTimeout()
      session.adminLoginToken = ''
      session.isAuthenticated = false
      ui.sessionExpired = true
    }
  } catch {
    ui.networkError = true
  }
}

function schedule(token: string, immediate: boolean) {
  clear()
  current = token
  if (immediate) void check(token)
  else timer = setTimeout(() => void check(token), INTERVAL_MS)
}

export function useLoginWatch() {
  return {
    start: (token: string, immediate = false) => schedule(token, immediate),
    stop: () => {
      clear()
      current = ''
    },
    /** "Try Again" in the network-error dialog: check right away with the token being watched. */
    retry: () => {
      if (current) schedule(current, true)
    },
  }
}
