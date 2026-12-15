import { ref } from 'vue'
import { useRouter } from 'vue-router'
import CryptoJS from 'crypto-js'
import { api } from '@/api/client'
import i18n from '@/i18n'
import { getConfig, signIn, type MsConfig } from '@/auth/msLogin'
import { useLoginWatch } from '@/composables/useLoginWatch'
import { useSessionStore, type LoginResponse } from '@/stores/session'

// Port of the old src/views/Login.vue (every request, payload field, status branch and message).

export type LoginStep = 'credentials' | 'validationWait' | 'setPassword' | 'reset'
export type LoginMessage = { type: 'error' | 'info' | 'success'; text: string }

export interface AdminSecurityConfig {
  minLength?: number
  requiredCharacterTypes?: string[]
  avoidUserId?: boolean
  noRepeatedChars?: boolean
  noSequentialChars?: boolean
}

interface AuthResponse extends Partial<LoginResponse> {
  status: number
  activationkey?: string
  email?: string
}

interface ValidateResponse {
  status: number
  resetpasscode?: number | string
  adminSecurityConfig?: AdminSecurityConfig
}

const POLL_MS = 1000
const t = (key: string, list?: unknown[]): string => (list ? i18n.global.t(key, list) : i18n.global.t(key))
const VERIFY_SENT = 'A verification messaage has been sent to your email address. Please click the verification link in that email.'
const LOCKED = 'Account is locked. An unlock verification link has been sent to your email address. Please click the link in that email to unlock your account.'
const WELCOME = 'Log in to the Admin Control Panel'

// What the old page kept on appData in memory (not localStorage): a pending activation wait survives
// leaving and re-entering the Login route, the security config survives until the set-password step.
const memory = { validationWait: false, adminSecurityConfig: {} as AdminSecurityConfig }

/** Tests only: forget the in-memory wait state. */
export function resetLoginMemory() {
  memory.validationWait = false
  memory.adminSecurityConfig = {}
}

export function hashPassword(password: string, salt: string): string {
  return salt && salt.length > 0 ? CryptoJS.HmacSHA512(password, salt).toString() : password
}

/** Same rules, same texts as the old generatePasswordRules(). Empty password -> 'Password is required'. */
export function passwordPolicyErrors(v: string, email: string, config: AdminSecurityConfig = memory.adminSecurityConfig): string[] {
  if (!v) return [t('Password is required')]
  const errors: string[] = []
  const c = config || {}
  if (c.minLength && v.length < c.minLength) errors.push(t('Password must be at least {0} characters long', [c.minLength]))
  const types = c.requiredCharacterTypes || []
  if (types.includes('uppercase') && !/[A-Z]/.test(v)) errors.push(t('Password must contain at least one uppercase letter'))
  if (types.includes('lowercase') && !/[a-z]/.test(v)) errors.push(t('Password must contain at least one lowercase letter'))
  if (types.includes('number') && !/\d/.test(v)) errors.push(t('Password must contain at least one number'))
  if (types.includes('special') && !/[!@#$%^&*(),.?":{}|<>]/.test(v)) errors.push(t('Password must contain at least one special character'))
  if (c.avoidUserId) {
    const prefix = (email || '').split('@')[0]!.toLowerCase()
    if (v.toLowerCase().includes(prefix)) errors.push(t('Password cannot contain your email username'))
  }
  if (c.noRepeatedChars && /(.)\1{2,}/.test(v)) errors.push(t('Password cannot contain repeated characters'))
  if (c.noSequentialChars) {
    const seqs = ['abcdefghijklmnopqrstuvwxyz', '0123456789']
    const keyboard = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'qwerty', 'asdfgh']
    const rev = (s: string) => s.split('').reverse().join('')
    const all = [...seqs, ...seqs.map(rev), ...keyboard, ...keyboard.map(rev)]
    if (all.some((s) => v.toLowerCase().includes(s.substring(0, 3)))) {
      errors.push(t('Password cannot contain sequential characters or keyboard patterns'))
    }
  }
  return errors
}

export const EMAIL_RE = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,10})+$/

export function useLogin() {
  const session = useSessionStore()
  const router = useRouter()
  const loginWatch = useLoginWatch()

  const step = ref<LoginStep>('credentials')
  const message = ref<LoginMessage | null>(null)
  const busy = ref(false)
  const accountLocked = ref(false)
  const msConfig = ref<MsConfig>({ microsoftLogin: false })
  const email = ref('')
  const showLogoutDialog = ref(false)

  // Secrets: plain closure variables, never reactive, never stored, never logged.
  let password = ''
  let passwordCheck = ''
  // Microsoft id token: held only here for the activation wait and the other-session retry.
  let msToken = ''
  let deleteCurrentLogin = false
  // A 203 on a set-password post: Proceed must re-send the same set-password request.
  let retrySetPassword = false
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let active = true

  const say = (type: LoginMessage['type'], key: string) => (message.value = { type, text: t(key) })

  function setStep(s: LoginStep) {
    step.value = s
    memory.validationWait = s === 'validationWait'
    if (s !== 'validationWait') stopPolling()
  }

  function clearSensitive() {
    password = ''
    passwordCheck = ''
    retrySetPassword = false
  }

  function stopPolling() {
    if (pollTimer !== undefined) clearTimeout(pollTimer)
    pollTimer = undefined
  }

  function startWait(key: string, type: LoginMessage['type'] = 'info') {
    setStep('validationWait')
    say(type, key)
    schedulePoll()
  }

  function schedulePoll() {
    stopPolling()
    if (!active) return
    pollTimer = setTimeout(() => void poll(), POLL_MS)
  }

  async function poll() {
    pollTimer = undefined
    if (step.value !== 'validationWait' || !active) return
    let r: ValidateResponse
    try {
      r = await api.post<ValidateResponse>('api/auth/validate', {
        email: email.value,
        deviceid: session.deviceid,
        activationkey: session.activationkey,
      })
    } catch {
      if (step.value === 'validationWait') schedulePoll()
      return
    }
    if (step.value !== 'validationWait' || !active) return
    if (r.status == 200 || r.status == 202 || r.status == 4) {
      schedulePoll()
    } else if (r.status == 201) {
      accountLocked.value = false
      memory.adminSecurityConfig = r.adminSecurityConfig || {}
      // Microsoft path: no set-password step (an activation left with resetpasscode=1 is ignored there)
      if (r.resetpasscode != 1 || msToken) {
        setStep('credentials')
        say('info', WELCOME)
        await resubmit()
      } else {
        password = ''
        passwordCheck = ''
        setStep('setPassword')
        say('info', 'Please select new password')
      }
    } else {
      setStep('credentials')
      say('info', WELCOME)
    }
  }

  /** The old submit(): Microsoft token if one is held, else the password (when still in memory). */
  async function resubmit() {
    if (msToken) return submitMs()
    if (!password) return
    return submitPassword(retrySetPassword)
  }

  async function getSalt(userName: string): Promise<string> {
    try {
      const r = await api.post<{ salt?: string }>('api/auth/salt', {
        userName,
        activationkey: session.activationkey,
        deviceid: session.deviceid,
        selectedDomain: session.mainDomain,
      })
      return r?.salt || userName
    } catch {
      return userName
    }
  }

  async function submitPassword(settingPassword: boolean) {
    if (!password) return
    say('info', 'Checking login information')
    let r: AuthResponse
    let keepForRetry = false
    try {
      const salt = settingPassword ? email.value : await getSalt(email.value)
      const data: Record<string, unknown> = {
        userName: email.value,
        passwordHash: hashPassword(password, salt),
        deviceid: session.deviceid,
        deviceName: session.deviceName,
        activationkey: session.activationkey,
        selectedDomain: session.mainDomain,
      }
      if (settingPassword) {
        data.setPassword = hashPassword(passwordCheck, salt)
        data.setSalt = salt
      }
      if (deleteCurrentLogin) data.deleteCurrentLogin = true
      r = await api.post<AuthResponse>('api/auth', data)
      keepForRetry = r.status == 203
      retrySetPassword = keepForRetry && settingPassword
    } catch {
      // network failures raise the global network-error dialog (api client)
      clearSensitive()
      return
    } finally {
      // The password stays in memory only while the "other session" dialog is open, so Proceed can re-post it.
      if (!keepForRetry) clearSensitive()
    }
    if (step.value === 'setPassword') setStep('credentials')
    if (r.status == 200) {
      session.activationkey = r.activationkey ?? ''
      session.email = email.value
      startWait(VERIFY_SENT)
    } else if (r.status == 203) {
      showLogoutDialog.value = true
    } else if (r.status == 4) {
      accountLocked.value = true
      startWait(LOCKED, 'error')
    } else if (r.status == 37) {
      setStep('setPassword')
      say('error', "Can't reuse the same password")
    } else if (r.status != 1) {
      say('error', 'Incorrect email address or password')
    } else {
      onLoginSuccess(r as LoginResponse)
    }
  }

  function onLoginSuccess(data: LoginResponse) {
    say('success', 'Login successful')
    session.applyLogin(data, email.value, t('control-panel'))
    loginWatch.start(data.loginToken, true)
    void router.push('/')
  }

  /** "Log in": always the password path, never reuses a Microsoft token. */
  async function submit(userEmail: string, pw: string) {
    if (busy.value) return
    msToken = ''
    deleteCurrentLogin = false
    email.value = userEmail
    password = pw
    busy.value = true
    try {
      await submitPassword(false)
    } finally {
      busy.value = false
    }
  }

  async function submitNewPassword(pw: string, confirm: string) {
    if (busy.value) return
    const errors = passwordPolicyErrors(pw, email.value)
    if (errors.length) return void (message.value = { type: 'error', text: errors[0]! })
    if (pw !== confirm) return void say('error', 'Passwords do not match')
    msToken = ''
    deleteCurrentLogin = false
    password = pw
    passwordCheck = confirm
    busy.value = true
    try {
      await submitPassword(true)
    } finally {
      busy.value = false
    }
  }

  function startReset() {
    setStep('reset')
    say('info', 'Reset password')
  }

  function cancelReset() {
    setStep('credentials')
    say('info', WELCOME)
  }

  async function requestReset(userEmail: string) {
    if (busy.value) return
    email.value = userEmail
    busy.value = true
    try {
      const r = await api.post<AuthResponse>('api/auth/reset', {
        userName: email.value,
        deviceid: session.deviceid,
        deviceName: session.deviceName,
        activationkey: session.activationkey,
      })
      setStep('credentials')
      if (r.status == 200) {
        session.activationkey = r.activationkey ?? ''
        session.email = email.value
        startWait(VERIFY_SENT)
      } else {
        say('error', 'Reset password error')
      }
    } catch {
      // as the old page: stay on the reset form (network errors raise the global dialog)
    } finally {
      busy.value = false
    }
  }

  async function resendUnlock() {
    try {
      const r = await api.post<{ status: number }>('api/auth/validate', {
        email: email.value,
        deviceid: session.deviceid,
        activationkey: session.activationkey,
        resendEmail: true,
      })
      if (r.status == 200 || r.status == 4) {
        message.value = { type: message.value?.type ?? 'info', text: t('Unlock email has been resent. Please check your inbox.') }
      } else {
        say('error', 'Failed to resend unlock email. Please try again.')
      }
    } catch {
      say('error', 'Error sending unlock email. Please try again.')
    }
  }

  function cancelWait() {
    setStep('credentials')
    msToken = ''
  }

  function msError(code: unknown) {
    msToken = ''
    if (code === 'cancelled') return say('info', 'Microsoft sign-in was cancelled')
    if (code === 'nonce_unavailable' || code === 40) return say('error', 'Microsoft sign-in is not available')
    if (code === 42) return say('error', 'Your organization does not allow Microsoft sign-in to the admin portal')
    if (code === 43) return say('error', 'No Nubo administrator matches this Microsoft account')
    say('error', 'Microsoft sign-in failed')
  }

  async function submitMs() {
    const data: Record<string, unknown> = {
      entraIdToken: msToken,
      deviceid: session.deviceid,
      deviceName: session.deviceName,
      activationkey: session.activationkey,
      selectedDomain: session.mainDomain,
    }
    if (deleteCurrentLogin) data.deleteCurrentLogin = true
    let r: AuthResponse
    try {
      r = await api.post<AuthResponse>('api/auth', data)
    } catch {
      // never log the error: an axios error carries the request body (entraIdToken)
      return msError('failed')
    }
    const st = r.status
    if (r.email && (st == 200 || st == 4 || st == 1)) {
      email.value = r.email
      if (st != 1) session.email = r.email
    }
    if (st == 200) {
      session.activationkey = r.activationkey ?? ''
      startWait(VERIFY_SENT)
    } else if (st == 203) {
      showLogoutDialog.value = true
    } else if (st == 4) {
      accountLocked.value = true
      startWait(LOCKED, 'error')
    } else if (st == 1) {
      msToken = ''
      onLoginSuccess(r as LoginResponse)
    } else {
      msError(st)
    }
  }

  async function microsoftSignIn() {
    // busy until the whole sign-in, including the api/auth request, has settled: no double click
    if (busy.value) return
    busy.value = true
    message.value = null
    msToken = ''
    deleteCurrentLogin = false
    try {
      try {
        msToken = await signIn(msConfig.value)
      } catch (err) {
        return msError((err as { code?: unknown } | null)?.code)
      }
      say('info', 'Checking login information')
      await submitMs()
    } finally {
      busy.value = false
    }
  }

  async function proceedLogout() {
    showLogoutDialog.value = false
    deleteCurrentLogin = true
    busy.value = true
    try {
      await resubmit()
    } finally {
      clearSensitive()
      busy.value = false
    }
  }

  function cancelLogout() {
    showLogoutDialog.value = false
    msToken = ''
    deleteCurrentLogin = false
    clearSensitive()
  }

  /** Call on mount: loads the Microsoft config, resumes a pending activation wait. */
  async function init() {
    active = true
    email.value = session.email
    if (memory.validationWait) {
      startWait(VERIFY_SENT)
    } else {
      say('info', WELCOME)
    }
    msConfig.value = await getConfig()
  }

  /** Call on unmount: stops polling and drops every secret held in memory. */
  function dispose() {
    active = false
    stopPolling()
    msToken = ''
    clearSensitive()
  }

  return {
    step,
    message,
    busy,
    accountLocked,
    msConfig,
    email,
    showLogoutDialog,
    init,
    dispose,
    submit,
    submitNewPassword,
    startReset,
    cancelReset,
    requestReset,
    resendUnlock,
    microsoftSignIn,
    cancelWait,
    proceedLogout,
    cancelLogout,
    passwordErrors: (pw: string) => passwordPolicyErrors(pw, email.value),
  }
}
