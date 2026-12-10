import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import CryptoJS from 'crypto-js'

const post = vi.fn()
vi.mock('@/api/client', () => ({ api: { post: (...a: unknown[]) => post(...a) } }))

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

const watchStart = vi.fn()
vi.mock('@/composables/useLoginWatch', () => ({ useLoginWatch: () => ({ start: watchStart, stop: vi.fn(), retry: vi.fn() }) }))

const getConfig = vi.fn()
const signIn = vi.fn()
vi.mock('@/auth/msLogin', () => ({ getConfig: (...a: unknown[]) => getConfig(...a), signIn: (...a: unknown[]) => signIn(...a) }))

import { resetLoginMemory, useLogin } from '@/composables/useLogin'
import { useSessionStore } from '@/stores/session'

type Handler = (body: Record<string, unknown>) => unknown
let routes: Record<string, Handler>
const calls = (url: string) => post.mock.calls.filter((c) => c[0] === url).map((c) => c[1] as Record<string, unknown>)

const VERIFY = 'A verification message has been sent to your inbox. Please click the verification link to activate your browser.'
const LOCKED = 'Account is locked. An unlock verification link has been sent to your email address. Please click the link in that email to unlock your account.'
const MS_ON = { microsoftLogin: true, clientId: 'cid', authority: 'https://login.example.test/tid' }

const okLogin = {
  status: 1, loginToken: 'tok1', mainDomain: 'nubo0.com', firstname: 'Ada', lastname: 'L', imageurl: '',
  orgs: [{ maindomain: 'nubo0.com' }], permissions: '{"/":"rw"}',
}

function setup() {
  const session = useSessionStore()
  session.deviceid = 'dev1'
  session.deviceName = 'Chrome'
  session.activationkey = 'ak0'
  session.mainDomain = 'nubo0.com'
  const login = useLogin()
  return { session, login }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
  resetLoginMemory()
  post.mockReset()
  push.mockReset()
  watchStart.mockReset()
  getConfig.mockReset().mockResolvedValue({ microsoftLogin: false })
  signIn.mockReset()
  routes = {
    'api/auth/salt': () => ({ status: 1, salt: 'srv-salt' }),
    'api/auth': () => ({ status: 0 }),
    'api/auth/validate': () => ({ status: 200 }),
  }
  post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
    const h = routes[url]
    if (!h) throw new Error(`unexpected ${url}`)
    return h(body)
  })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useLogin: password path', () => {
  it('hashes with server salt', async () => {
    const { login } = setup()
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(calls('api/auth/salt')[0]).toEqual({ userName: 'admin@nubo0.com', activationkey: 'ak0', deviceid: 'dev1', selectedDomain: 'nubo0.com' })
    expect(calls('api/auth')[0]).toEqual({
      userName: 'admin@nubo0.com',
      passwordHash: CryptoJS.HmacSHA512('secret-pw', 'srv-salt').toString(),
      deviceid: 'dev1', deviceName: 'Chrome', activationkey: 'ak0', selectedDomain: 'nubo0.com',
    })
  })

  it('falls back to username salt on salt error', async () => {
    const { login } = setup()
    routes['api/auth/salt'] = () => { throw new Error('down') }
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(calls('api/auth')[0]!.passwordHash).toBe(CryptoJS.HmacSHA512('secret-pw', 'admin@nubo0.com').toString())
    // a reply without a salt falls back too
    routes['api/auth/salt'] = () => ({ status: 1 })
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(calls('api/auth')[1]!.passwordHash).toBe(CryptoJS.HmacSHA512('secret-pw', 'admin@nubo0.com').toString())
  })

  it('status 200 response enters validationWait', async () => {
    const { login, session } = setup()
    routes['api/auth'] = () => ({ status: 200, activationkey: 'ak1' })
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(login.step.value).toBe('validationWait')
    expect(login.message.value).toEqual({ type: 'info', text: VERIFY })
    expect(session.activationkey).toBe('ak1')
    expect(session.email).toBe('admin@nubo0.com')
    // polls validate every second while pending
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls('api/auth/validate')[0]).toEqual({ email: 'admin@nubo0.com', deviceid: 'dev1', activationkey: 'ak1' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls('api/auth/validate')).toHaveLength(2)
    // cancel stops the polling
    login.cancelWait()
    expect(login.step.value).toBe('credentials')
    await vi.advanceTimersByTimeAsync(3000)
    expect(calls('api/auth/validate')).toHaveLength(2)
  })

  it('validate 201 with resetpasscode asks for a new password; set password posts both hashes salted with the email', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 200, activationkey: 'ak1' })
    routes['api/auth/validate'] = () => ({ status: 201, resetpasscode: 1, adminSecurityConfig: { minLength: 10 } })
    await login.submit('admin@nubo0.com', 'secret-pw')
    await vi.advanceTimersByTimeAsync(1000)
    expect(login.step.value).toBe('setPassword')
    expect(login.message.value?.text).toBe('Please select new password')
    expect(login.passwordErrors('short')).toContain('Password must be at least 10 characters long')
    expect(login.passwordErrors('long-enough-pw')).toEqual([])
    routes['api/auth'] = () => ({ status: 0 })
    await login.submitNewPassword('long-enough-pw', 'long-enough-pw')
    const body = calls('api/auth')[1]!
    const h = CryptoJS.HmacSHA512('long-enough-pw', 'admin@nubo0.com').toString()
    expect(body).toMatchObject({ userName: 'admin@nubo0.com', passwordHash: h, setPassword: h, setSalt: 'admin@nubo0.com' })
    expect(calls('api/auth/salt')).toHaveLength(1)
  })

  it('submitNewPassword refuses a mismatch without posting', async () => {
    const { login } = setup()
    await login.submitNewPassword('long-enough-pw', 'other')
    expect(post).not.toHaveBeenCalled()
    expect(login.message.value).toEqual({ type: 'error', text: 'Passwords do not match' })
  })

  it('status 37 keeps the set-password step', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 37 })
    await login.submitNewPassword('long-enough-pw', 'long-enough-pw')
    expect(login.step.value).toBe('setPassword')
    expect(login.message.value).toEqual({ type: 'error', text: "Can't reuse the same password" })
  })

  it('validate 201 without resetpasscode returns to credentials', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 200, activationkey: 'ak1' })
    routes['api/auth/validate'] = () => ({ status: 201 })
    await login.submit('admin@nubo0.com', 'secret-pw')
    await vi.advanceTimersByTimeAsync(1000)
    expect(login.step.value).toBe('credentials')
    expect(login.message.value).toEqual({ type: 'info', text: 'Log in to the Admin Control Panel' })
  })

  it('success applies session and navigates /', async () => {
    const { login, session } = setup()
    routes['api/auth'] = () => okLogin
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(session.isAuthenticated).toBe(true)
    expect(session.adminLoginToken).toBe('tok1')
    expect(session.email).toBe('admin@nubo0.com')
    expect(session.productName).toBe('Control Panel')
    expect(localStorage.getItem('adminLoginToken')).toBe('tok1')
    expect(watchStart).toHaveBeenCalledWith('tok1', true)
    expect(push).toHaveBeenCalledWith('/')
    expect(login.message.value).toEqual({ type: 'success', text: 'Login successful' })
  })

  it('wrong password shows server message', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 3, message: 'bad' })
    await login.submit('sd-nonexistent@nubo0.com', 'not-a-real-password')
    expect(login.message.value?.type).toBe('error')
    expect(login.message.value?.text).toContain('Incorrect email address or password')
    expect(login.step.value).toBe('credentials')
    expect(push).not.toHaveBeenCalled()
  })

  it('locked account shows resend', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 4 })
    routes['api/auth/validate'] = (b) => (b.resendEmail ? { status: 200 } : { status: 4 })
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(login.accountLocked.value).toBe(true)
    expect(login.step.value).toBe('validationWait')
    expect(login.message.value).toEqual({ type: 'error', text: LOCKED })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls('api/auth/validate')).toHaveLength(1)
    await login.resendUnlock()
    expect(calls('api/auth/validate')[1]).toEqual({ email: 'admin@nubo0.com', deviceid: 'dev1', activationkey: 'ak0', resendEmail: true })
    expect(login.message.value?.text).toBe('Unlock email has been resent. Please check your inbox.')
    routes['api/auth/validate'] = () => ({ status: 0 })
    await login.resendUnlock()
    expect(login.message.value).toEqual({ type: 'error', text: 'Failed to resend unlock email. Please try again.' })
    routes['api/auth/validate'] = () => { throw new Error('down') }
    await login.resendUnlock()
    expect(login.message.value).toEqual({ type: 'error', text: 'Error sending unlock email. Please try again.' })
  })

  it('status 203 asks to log out the other session; Proceed re-posts with deleteCurrentLogin', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 203 })
    await login.submit('admin@nubo0.com', 'secret-pw')
    expect(login.showLogoutDialog.value).toBe(true)
    routes['api/auth'] = () => okLogin
    await login.proceedLogout()
    expect(login.showLogoutDialog.value).toBe(false)
    expect(calls('api/auth')[1]).toMatchObject({ userName: 'admin@nubo0.com', deleteCurrentLogin: true })
    expect(push).toHaveBeenCalledWith('/')
  })

  it('203 on a set-password post: Proceed re-posts the same set-password request with deleteCurrentLogin', async () => {
    const { login } = setup()
    routes['api/auth'] = () => ({ status: 200, activationkey: 'ak1' })
    routes['api/auth/validate'] = () => ({ status: 201, resetpasscode: 1 })
    await login.submit('admin@nubo0.com', 'secret-pw')
    await vi.advanceTimersByTimeAsync(1000)
    expect(login.step.value).toBe('setPassword')
    routes['api/auth'] = () => ({ status: 203 })
    await login.submitNewPassword('long-enough-pw', 'long-enough-pw')
    expect(login.showLogoutDialog.value).toBe(true)
    routes['api/auth'] = () => okLogin
    await login.proceedLogout()
    const h = CryptoJS.HmacSHA512('long-enough-pw', 'admin@nubo0.com').toString()
    expect(calls('api/auth')[2]).toMatchObject({
      userName: 'admin@nubo0.com', passwordHash: h, setPassword: h, setSalt: 'admin@nubo0.com', deleteCurrentLogin: true,
    })
    expect(calls('api/auth/salt')).toHaveLength(1)
    expect(push).toHaveBeenCalledWith('/')
  })

  it('reset password posts api/auth/reset and waits on 200; error otherwise', async () => {
    const { login, session } = setup()
    login.startReset()
    expect(login.step.value).toBe('reset')
    expect(login.message.value?.text).toBe('Reset password')
    routes['api/auth/reset'] = () => ({ status: 200, activationkey: 'ak2' })
    await login.requestReset('admin@nubo0.com')
    expect(calls('api/auth/reset')[0]).toEqual({ userName: 'admin@nubo0.com', deviceid: 'dev1', deviceName: 'Chrome', activationkey: 'ak0' })
    expect(login.step.value).toBe('validationWait')
    expect(session.activationkey).toBe('ak2')
    expect(login.message.value?.text).toBe(VERIFY)
    login.cancelWait()
    login.startReset()
    routes['api/auth/reset'] = () => ({ status: 0 })
    await login.requestReset('admin@nubo0.com')
    expect(login.step.value).toBe('credentials')
    expect(login.message.value).toEqual({ type: 'error', text: 'Reset password error' })
  })

  it('init shows the welcome message, loads the Microsoft config and resumes a pending wait', async () => {
    const { login } = setup()
    getConfig.mockResolvedValue(MS_ON)
    await login.init()
    expect(login.message.value).toEqual({ type: 'info', text: 'Log in to the Admin Control Panel' })
    expect(login.msConfig.value).toEqual(MS_ON)
    routes['api/auth'] = () => ({ status: 200, activationkey: 'ak1' })
    await login.submit('admin@nubo0.com', 'secret-pw')
    login.dispose()
    await vi.advanceTimersByTimeAsync(3000)
    expect(calls('api/auth/validate')).toHaveLength(0)
    const again = useLogin()
    await again.init()
    expect(again.step.value).toBe('validationWait')
    expect(again.email.value).toBe('admin@nubo0.com')
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls('api/auth/validate')).toHaveLength(1)
    again.dispose()
  })
})

describe('useLogin: Microsoft path', () => {
  it('posts entraIdToken only and maps status 41 to Microsoft sign-in failed', async () => {
    const { login } = setup()
    getConfig.mockResolvedValue(MS_ON)
    await login.init()
    signIn.mockResolvedValue('stub.id.token')
    routes['api/auth'] = () => ({ status: 41 })
    await login.microsoftSignIn()
    expect(signIn).toHaveBeenCalledWith(MS_ON)
    const body = calls('api/auth')[0]!
    expect(body).toEqual({ entraIdToken: 'stub.id.token', deviceid: 'dev1', deviceName: 'Chrome', activationkey: 'ak0', selectedDomain: 'nubo0.com' })
    expect(login.message.value).toEqual({ type: 'error', text: 'Microsoft sign-in failed' })
    expect(login.busy.value).toBe(false)
    expect(JSON.stringify({ ...localStorage })).not.toContain('stub.id.token')
  })

  it.each([
    [40, 'Microsoft sign-in is not available'],
    [42, 'Your organization does not allow Microsoft sign-in to the admin portal'],
    [43, 'No Nubo administrator matches this Microsoft account'],
  ])('status %i shows its message', async (st, text) => {
    const { login } = setup()
    signIn.mockResolvedValue('stub.id.token')
    routes['api/auth'] = () => ({ status: st })
    await login.microsoftSignIn()
    expect(login.message.value).toEqual({ type: 'error', text })
  })

  it('a cancelled popup shows an info message and posts nothing', async () => {
    const { login } = setup()
    signIn.mockRejectedValue(Object.assign(new Error('cancelled'), { code: 'cancelled' }))
    await login.microsoftSignIn()
    expect(login.message.value).toEqual({ type: 'info', text: 'Microsoft sign-in was cancelled' })
    expect(post).not.toHaveBeenCalled()
  })

  it('busy until api/auth settles: a second click is ignored', async () => {
    const { login } = setup()
    signIn.mockResolvedValue('stub.id.token')
    let release: (v: unknown) => void = () => {}
    routes['api/auth'] = () => new Promise((r) => { release = r })
    const p = login.microsoftSignIn()
    await vi.advanceTimersByTimeAsync(0)
    expect(login.busy.value).toBe(true)
    await login.microsoftSignIn()
    release({ status: 41 })
    await p
    expect(login.busy.value).toBe(false)
    expect(calls('api/auth')).toHaveLength(1)
    expect(signIn).toHaveBeenCalledTimes(1)
  })

  it('status 200 waits with the returned email; validate 201 (even with resetpasscode) re-posts the same token', async () => {
    const { login } = setup()
    signIn.mockResolvedValue('stub.id.token')
    let n = 0
    routes['api/auth'] = () => (++n === 1 ? { status: 200, activationkey: 'ak1', email: 'ms-admin@nubo0.com' } : { ...okLogin, email: 'ms-admin@nubo0.com' })
    routes['api/auth/validate'] = () => ({ status: 201, resetpasscode: 1 })
    await login.microsoftSignIn()
    expect(login.step.value).toBe('validationWait')
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls('api/auth/validate')[0]!.email).toBe('ms-admin@nubo0.com')
    expect(calls('api/auth')[1]).toMatchObject({ entraIdToken: 'stub.id.token', activationkey: 'ak1' })
    expect(calls('api/auth')[1]).not.toHaveProperty('userName')
    expect(useSessionStore().email).toBe('ms-admin@nubo0.com')
    expect(push).toHaveBeenCalledWith('/')
  })

  it('status 4 locks with the returned email and resends for it', async () => {
    const { login } = setup()
    signIn.mockResolvedValue('stub.id.token')
    routes['api/auth'] = () => ({ status: 4, email: 'ms-locked@nubo0.com' })
    routes['api/auth/validate'] = () => ({ status: 4 })
    await login.microsoftSignIn()
    expect(login.accountLocked.value).toBe(true)
    expect(login.message.value).toEqual({ type: 'error', text: LOCKED })
    await login.resendUnlock()
    expect(calls('api/auth/validate')[0]).toMatchObject({ email: 'ms-locked@nubo0.com', resendEmail: true })
  })

  it('203 Proceed re-posts the token with deleteCurrentLogin; after Cancel a password login never reuses it', async () => {
    const { login } = setup()
    signIn.mockResolvedValue('stub.id.token')
    routes['api/auth'] = () => ({ status: 203 })
    await login.microsoftSignIn()
    expect(login.showLogoutDialog.value).toBe(true)
    routes['api/auth'] = () => ({ status: 41 })
    await login.proceedLogout()
    expect(calls('api/auth')[1]).toMatchObject({ entraIdToken: 'stub.id.token', deleteCurrentLogin: true })
    routes['api/auth'] = () => ({ status: 203 })
    await login.microsoftSignIn()
    login.cancelLogout()
    routes['api/auth'] = () => ({ status: 3 })
    await login.submit('sd-nonexistent@nubo0.com', 'not-a-real-password')
    const last = calls('api/auth').at(-1)!
    expect(last.userName).toBe('sd-nonexistent@nubo0.com')
    expect(last).not.toHaveProperty('entraIdToken')
    expect(last).not.toHaveProperty('deleteCurrentLogin')
  })
})
