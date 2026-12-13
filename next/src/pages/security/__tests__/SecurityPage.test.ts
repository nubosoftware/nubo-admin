import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: {} }), useRouter: () => ({ push: h.push, replace: h.push }) }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import SecurityPage from '@/pages/security/SecurityPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)

const APPROVAL = 'api/security/deviceApproval'
const AUTH = 'api/security/authentication'
const RULES = 'api/security/deviceRules'

const ok = (o: object = {}) => ({ status: 1, ...o })
const fail = { status: '0', message: 'bad' }
const adminCfg = () => ({
  minLength: 9,
  requiredCharacterTypes: ['uppercase', 'lowercase', 'number', 'special'],
  avoidUserId: true,
  noRepeatedChars: true,
  noSequentialChars: true,
  passwordHistoryMonths: 3,
  maxLoginAttempts: 3,
  expireSeconds: 600,
  oneLoginPerUser: false,
})
let replies: Record<string, unknown>
const defaults = () => ({
  [APPROVAL]: ok({ deviceApprovalType: 1, notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 }),
  [AUTH]: ok({
    passcodeType: 1,
    passcodeMinChars: 8,
    passcodeExpirationDays: 30,
    clientauthtype: 3,
    secondauthmethod: 2,
    otptype: 0,
    adminSecurityConfig: adminCfg(),
  }),
  [RULES]: ok({ blockedDevices: [{ ruleId: 1, ruleName: 'Emulators', filterName: 'sdk' }, { ruleId: 2, ruleName: 'Old', filterName: 'galaxy s3' }] }),
})

const $ = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${sel}"]`)]
const click = async (sel: string) => {
  $(sel)!.click()
  await flushPromises()
}
const typeIn = async (sel: string, v: string) => {
  const el = $(sel) as HTMLInputElement
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
const choose = async (sel: string, v: string) => {
  const el = $(sel) as HTMLSelectElement
  el.value = v
  el.dispatchEvent(new Event('change', { bubbles: true }))
  await flushPromises()
}
const disabled = (sel: string) => ($(sel) as HTMLButtonElement).disabled
const posted = (url: string) => h.post.mock.calls.filter((c) => c[0] === url).map((c) => c[1])
const http = (status: number) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: '' })

async function mountPage(mobile = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.productName = 'Nubo'
  s.deviceTypes = mobile ? ['mobile'] : ['desktop']
  const w = mount(SecurityPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  replies = defaults()
  h.get.mockImplementation(async (url: string) => {
    const r = replies[url]
    if (r instanceof Error) throw r
    return r
  })
  h.post.mockResolvedValue(ok())
  h.put.mockResolvedValue(ok())
  h.del.mockResolvedValue(ok())
})

describe('SecurityPage shell', () => {
  it('breadcrumbs, four tabs on mobile, three GETs, no page state', async () => {
    await mountPage()
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Security Settings'])
    expect($$('security-tab-approval').length + $$('security-tab-auth').length + $$('security-tab-adminauth').length + $$('security-tab-rules').length).toBe(4)
    expect($('security-tab-adminauth')!.textContent).toContain('Admin authentication')
    expect($('security-tab-rules')!.textContent).toContain('Device rules')
    expect(h.get.mock.calls.map((c) => c[0]).sort()).toEqual([AUTH, APPROVAL, RULES].sort())
    expect(localStorage.length).toBe(0)
  })

  it('not mobile: no Device rules tab and no rules GET', async () => {
    await mountPage(false)
    expect($('security-tab-rules')).toBeNull()
    expect($('security-rules')).toBeNull()
    expect(h.get.mock.calls.map((c) => c[0])).not.toContain(RULES)
  })

  it('session turning mobile after mount loads the rules once and shows the tab', async () => {
    await mountPage(false)
    expect(h.get.mock.calls.map((c) => c[0])).not.toContain(RULES)
    useSessionStore().deviceTypes = ['mobile']
    await flushPromises()
    expect(h.get.mock.calls.filter((c) => c[0] === RULES)).toHaveLength(1)
    expect($('security-tab-rules')).not.toBeNull()
    expect($$('security-rules-table-row')).toHaveLength(2)
  })

  it('radio groups are fieldsets with a legend (a11y)', async () => {
    replies[APPROVAL] = ok({ deviceApprovalType: 2, notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 })
    await mountPage()
    const legend = (sel: string) => $(sel)!.closest('fieldset')?.querySelector('legend')?.textContent?.trim()
    expect(legend('security-approval-type-0')).toBe('Device approval options')
    expect(legend('security-approval-notify-push')).toBe('Notify admins by')
    expect(legend('security-auth-passcode-type-0')).toBe('Password options')
  })

  it('HTTP 403 on load → permission EmptyState, no forms (ruling §5.8-12)', async () => {
    replies[APPROVAL] = http(403)
    replies[AUTH] = http(403)
    replies[RULES] = http(403)
    await mountPage()
    expect($('security-gate-forbidden')!.textContent).toContain("You don't have permission to view this page")
    expect($('security-approval-save')).toBeNull()
    expect(h.push).not.toHaveBeenCalled()
  })

  it('each Save stays disabled until its own GET succeeded (load safety)', async () => {
    replies[APPROVAL] = fail
    replies[AUTH] = http(500)
    await mountPage()
    expect(disabled('security-approval-save')).toBe(true)
    expect(disabled('security-auth-save')).toBe(true)
    expect(disabled('security-admin-save')).toBe(true)
    expect(disabled('security-rules-new')).toBe(false)
    expect($('security-approval-load-error')).not.toBeNull()
    expect($('security-auth-load-error')).not.toBeNull()
    // Submitting anyway sends nothing and does not throw (ruling §5.8-7).
    $('security-auth-save')!.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(h.post).not.toHaveBeenCalled()
    replies[APPROVAL] = defaults()[APPROVAL]
    await click('security-approval-retry')
    expect(disabled('security-approval-save')).toBe(false)
    expect($('security-approval-load-error')).toBeNull()
    expect(h.push).not.toHaveBeenCalled()
  })

  it('a stale reply is ignored (older GET answering after a newer one)', async () => {
    const w = await mountPage()
    let resolveOld: (v: unknown) => void = () => {}
    h.get.mockImplementationOnce(() => new Promise((r) => (resolveOld = r)))
    const tab = w.findComponent({ name: 'DeviceApprovalTab' })
    const res = (tab.props() as { res: { load: () => Promise<void> } }).res
    const older = res.load()
    replies[APPROVAL] = ok({ deviceApprovalType: 2, notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 })
    await res.load()
    resolveOld(ok({ deviceApprovalType: 0, notifierAdmin: '', allowdevicereg: 0 }))
    await older
    await flushPromises()
    expect(($('security-approval-type-2') as HTMLInputElement).checked).toBe(true)
  })
})

describe('Device approval', () => {
  it('shows the loaded values; "Manually" spelled right; notify block for type ≠ 0', async () => {
    await mountPage()
    expect(($('security-approval-type-1') as HTMLInputElement).checked).toBe(true)
    expect($('security-approval')!.textContent).toContain('Manually approve/reset devices')
    expect($('security-approval')!.textContent).not.toContain('Manualy')
    expect(($('security-approval-notify-push') as HTMLInputElement).checked).toBe(true)
    expect($('security-approval-allowreg')!.getAttribute('data-state')).toBe('checked')
    await click('security-approval-type-0')
    expect($('security-approval-notify')).toBeNull()
  })

  it('email: required and old regex; blocks the save; valid email is posted', async () => {
    await mountPage()
    await click('security-approval-notify-email')
    expect(($('security-approval-email') as HTMLInputElement).value).toBe('')
    await click('security-approval-save')
    expect(posted(APPROVAL)).toHaveLength(0)
    expect($('security-approval-email-error')!.textContent).toContain('Email is required')
    await typeIn('security-approval-email', 'not-an-email')
    expect($('security-approval-email-error')!.textContent).toContain('Email must be valid')
    await click('security-approval-save')
    expect(posted(APPROVAL)).toHaveLength(0)
    await typeIn('security-approval-email', 'it@nubo0.com')
    await click('security-approval-allowreg')
    await click('security-approval-save')
    expect(posted(APPROVAL)).toEqual([{ deviceApprovalType: '1', notifierAdmin: 'it@nubo0.com', allowdevicereg: 0 }])
    expect(h.success).toHaveBeenCalledWith('Device approval updated', { duration: 2000 })
    expect(h.get.mock.calls.filter((c) => c[0] === APPROVAL)).toHaveLength(2)
  })

  it('push sets the PUSH sentinel; email clears it', async () => {
    replies[APPROVAL] = ok({ deviceApprovalType: 2, notifierAdmin: 'a@b.com', allowdevicereg: 0 })
    await mountPage()
    expect(($('security-approval-email') as HTMLInputElement).value).toBe('a@b.com')
    await click('security-approval-notify-push')
    await click('security-approval-notify-email')
    expect(($('security-approval-email') as HTMLInputElement).value).toBe('')
    await click('security-approval-notify-push')
    await click('security-approval-save')
    expect(posted(APPROVAL)[0]).toEqual({ deviceApprovalType: '2', notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 0 })
  })

  it('SMS: checking sends "3" (string); unchecking restores the previous radio choice (ruling §5.8-15)', async () => {
    replies[APPROVAL] = ok({ deviceApprovalType: 2, notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 })
    await mountPage()
    await click('security-approval-sms')
    expect($('security-approval-sms')!.getAttribute('data-state')).toBe('checked')
    expect($('security-approval-notify')).toBeNull()
    expect(['0', '1', '2'].some((v) => ($(`security-approval-type-${v}`) as HTMLInputElement).checked)).toBe(false)
    await click('security-approval-save')
    expect(posted(APPROVAL)[0]).toMatchObject({ deviceApprovalType: '3' })
    await click('security-approval-sms')
    expect(($('security-approval-type-2') as HTMLInputElement).checked).toBe(true)
    await click('security-approval-save')
    expect(posted(APPROVAL)[1]).toMatchObject({ deviceApprovalType: '2' })
  })

  it('a loaded type 3 → unchecking SMS selects Automatic and posts "0"', async () => {
    replies[APPROVAL] = ok({ deviceApprovalType: 3, notifierAdmin: '', allowdevicereg: 1 })
    await mountPage()
    await click('security-approval-sms')
    expect(($('security-approval-type-0') as HTMLInputElement).checked).toBe(true)
    await click('security-approval-save')
    expect(posted(APPROVAL)[0]).toEqual({ deviceApprovalType: '0', notifierAdmin: '', allowdevicereg: 1 })
  })

  it('a loaded type 3 shows SMS checked; picking a radio unchecks it', async () => {
    replies[APPROVAL] = ok({ deviceApprovalType: 3, notifierAdmin: '', allowdevicereg: 1 })
    await mountPage()
    expect($('security-approval-sms')!.getAttribute('data-state')).toBe('checked')
    await click('security-approval-type-1')
    expect($('security-approval-sms')!.getAttribute('data-state')).toBe('unchecked')
  })

  it('non-1 status → "Error - <message>"; network error → "Error"; button re-enabled (ruling §5.8-17)', async () => {
    await mountPage()
    h.post.mockResolvedValueOnce(fail)
    await click('security-approval-save')
    expect(h.error).toHaveBeenLastCalledWith('Error - bad', { duration: 2000 })
    h.post.mockRejectedValueOnce(new AxiosError('Network Error'))
    await click('security-approval-save')
    expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    expect(disabled('security-approval-save')).toBe(false)
    for (const bad of [{ status: '0' }, { status: '0', message: '' }, { status: '0', message: { name: 'X' } }]) {
      h.post.mockResolvedValueOnce(bad)
      await click('security-approval-save')
      expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    }
  })
})

describe('Authentication', () => {
  it('blocks by method: password for {1,3,4}, second factor for {2,3,4}, OTP when second > 1', async () => {
    await mountPage()
    expect($('security-auth-password')).not.toBeNull()
    expect($('security-auth-requirements')).not.toBeNull()
    expect($('security-auth-otp')).not.toBeNull()
    await choose('security-auth-method', '1')
    expect($('security-auth-second')).toBeNull()
    expect($('security-auth-otp')).toBeNull()
    await choose('security-auth-method', '2')
    expect($('security-auth-password')).toBeNull()
    await choose('security-auth-second', '1')
    expect($('security-auth-otp')).toBeNull()
    await choose('security-auth-method', '4')
    expect($('security-auth-password')).not.toBeNull()
    expect($('security-auth-second')).not.toBeNull()
    await click('security-auth-passcode-type-0')
    expect($('security-auth-requirements')).toBeNull()
  })

  it('"None" listed only when stored, with the hint (ruling §5.8-6)', async () => {
    const first = await mountPage()
    const opts = () => [...($('security-auth-method') as HTMLSelectElement).options].map((o) => o.value)
    expect(opts()).toEqual(['1', '2', '3', '4'])
    expect($('security-auth-none-hint')).toBeNull()
    first.unmount()
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), clientauthtype: 0 })
    await mountPage()
    expect(opts()).toEqual(['0', '1', '2', '3', '4'])
    expect($('security-auth-none-hint')!.textContent).toContain('Saving stores Password only')
  })

  it('validation: length 6–18, expiration integer 0–9998 (ruling §5.8-8)', async () => {
    await mountPage()
    await typeIn('security-auth-minchars', 'abc')
    expect($('security-auth-minchars-error')!.textContent).toContain('Please enter a valid number')
    await typeIn('security-auth-minchars', '5')
    expect($('security-auth-minchars-error')!.textContent).toContain('Valid range: 6 - 18')
    await typeIn('security-auth-minchars', '19')
    expect($('security-auth-minchars-error')).not.toBeNull()
    await click('security-auth-save')
    expect(posted(AUTH)).toHaveLength(0)
    await typeIn('security-auth-minchars', '18')
    for (const bad of ['-1', '1.5', '9999', '']) {
      await typeIn('security-auth-expiration', bad)
      expect($('security-auth-expiration-error')!.textContent).toContain('Enter a whole number from 0 to 9998')
    }
    await click('security-auth-save')
    expect(posted(AUTH)).toHaveLength(0)
    await typeIn('security-auth-expiration', '9998')
    expect($('security-auth-expiration-error')).toBeNull()
    await click('security-auth-save')
    expect(posted(AUTH)).toEqual([{ passcodeType: '1', minChars: 18, expirationDays: '9998', clientauthtype: 3, secondauthmethod: 2, otptype: 0 }])
    expect(h.confirm).not.toHaveBeenCalled()
    expect(h.success).toHaveBeenCalledWith('Authentication type updated', { duration: 2000 })
    expect(h.get.mock.calls.filter((c) => c[0] === AUTH)).toHaveLength(2)
  })

  it('a passcode type change asks first with the old warning (ruling §5.8-4)', async () => {
    await mountPage()
    await click('security-auth-passcode-type-0')
    h.confirm.mockResolvedValueOnce(false)
    await click('security-auth-save')
    expect(h.confirm).toHaveBeenCalledTimes(1)
    expect(h.confirm.mock.calls[0]![0].description).toContain('will require all users to change their passwords')
    expect(posted(AUTH)).toHaveLength(0)
    h.confirm.mockResolvedValueOnce(true)
    await click('security-auth-save')
    expect(posted(AUTH)[0]).toMatchObject({ passcodeType: '0' })
  })

  it('hidden password block sends the stored values (minChars ≥ 6, expiration stored or "0") and never validates them (ruling §5.8-7)', async () => {
    replies[AUTH] = ok({ passcodeType: 0, passcodeMinChars: 4, passcodeExpirationDays: null, clientauthtype: 2, secondauthmethod: 1, otptype: 0, adminSecurityConfig: adminCfg() })
    await mountPage()
    expect($('security-auth-password')).toBeNull()
    await click('security-auth-save')
    expect(posted(AUTH)).toEqual([{ passcodeType: '0', minChars: 6, expirationDays: '0', clientauthtype: 2, secondauthmethod: 1, otptype: 0 }])
    expect(h.confirm).not.toHaveBeenCalled()
  })

  it('edits in a block that is then hidden are not sent (no confirm, stored passcode type)', async () => {
    await mountPage()
    await click('security-auth-passcode-type-0')
    await typeIn('security-auth-minchars', '2')
    await choose('security-auth-method', '2')
    await click('security-auth-save')
    expect(h.confirm).not.toHaveBeenCalled()
    expect(posted(AUTH)[0]).toEqual({ passcodeType: '1', minChars: 8, expirationDays: '30', clientauthtype: 2, secondauthmethod: 2, otptype: 0 })
  })

  it('a stored second factor outside 1–3 shows "Biometric or OTP" (3)', async () => {
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), secondauthmethod: 0 })
    await mountPage()
    expect(($('security-auth-second') as HTMLSelectElement).value).toBe('3')
  })

  it('saving Authentication keeps unsaved Admin edits, and vice versa (shared GET)', async () => {
    await mountPage()
    await typeIn('security-admin-minlength', '12')
    await typeIn('security-auth-minchars', '10')
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), passcodeMinChars: 10 })
    await click('security-auth-save')
    expect(h.get.mock.calls.filter((c) => c[0] === AUTH)).toHaveLength(2)
    expect(($('security-admin-minlength') as HTMLInputElement).value).toBe('12')
    await typeIn('security-auth-expiration', '45')
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), passcodeMinChars: 10, adminSecurityConfig: { ...adminCfg(), minLength: 12 } })
    await click('security-admin-save')
    expect(h.get.mock.calls.filter((c) => c[0] === AUTH)).toHaveLength(3)
    expect(($('security-auth-expiration') as HTMLInputElement).value).toBe('45')
    expect(($('security-admin-minlength') as HTMLInputElement).value).toBe('12')
  })

  it('save failure toasts "Error - <message>" and clears the spinner', async () => {
    await mountPage()
    h.post.mockResolvedValueOnce(fail)
    await click('security-auth-save')
    expect(h.error).toHaveBeenCalledWith('Error - bad', { duration: 2000 })
    expect(disabled('security-auth-save')).toBe(false)
    for (const bad of [{ status: '0' }, { status: '0', message: '' }, { status: '0', message: { name: 'X' } }]) {
      h.post.mockResolvedValueOnce(bad)
      await click('security-auth-save')
      expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    }
  })
})

describe('Admin authentication', () => {
  it('shows the server values as is (ruling §5.8-9) with the renamed timeout label', async () => {
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), adminSecurityConfig: { ...adminCfg(), minLength: '12', expireSeconds: 0, requiredCharacterTypes: 'x' } })
    await mountPage()
    expect(($('security-admin-minlength') as HTMLInputElement).value).toBe('12')
    expect(($('security-admin-expire') as HTMLInputElement).value).toBe('0')
    expect($('security-admin-expire-error')!.textContent).toContain('Enter a whole number from 60 to 86400')
    expect($('security-admin')!.textContent).toContain('Admin console session timeout (seconds)')
    expect($('security-admin-chartype-uppercase')!.getAttribute('data-state')).toBe('unchecked')
  })

  it('sends only the nine known keys as numbers/booleans (ruling §5.8-11)', async () => {
    replies[AUTH] = ok({ ...(defaults()[AUTH] as object), adminSecurityConfig: { ...adminCfg(), passwordHistoryMonths: '3', bogus: 'x' } })
    await mountPage()
    await click('security-admin-chartype-special')
    await click('security-admin-onelogin')
    await typeIn('security-admin-maxattempts', '5')
    await click('security-admin-save')
    expect(posted('api/security/adminAuthentication')).toEqual([{
      adminSecurityConfig: {
        minLength: 9,
        requiredCharacterTypes: ['uppercase', 'lowercase', 'number'],
        avoidUserId: true,
        noRepeatedChars: true,
        noSequentialChars: true,
        passwordHistoryMonths: 3,
        maxLoginAttempts: 5,
        expireSeconds: 600,
        oneLoginPerUser: true,
      },
    }])
    expect(h.success).toHaveBeenCalledWith('Admin authentication settings updated', { duration: 2000 })
    expect(h.get.mock.calls.filter((c) => c[0] === AUTH)).toHaveLength(2)
  })

  it.each([
    ['security-admin-minlength', '5', '6 to 64'],
    ['security-admin-minlength', '65', '6 to 64'],
    ['security-admin-history', '121', '0 to 120'],
    ['security-admin-history', '-1', '0 to 120'],
    ['security-admin-maxattempts', '0', '1 to 100'],
    ['security-admin-maxattempts', '101', '1 to 100'],
    ['security-admin-expire', '59', '60 to 86400'],
    ['security-admin-expire', '86401', '60 to 86400'],
    ['security-admin-expire', '600.5', '60 to 86400'],
  ])('%s = %s is refused', async (sel, v, range) => {
    await mountPage()
    await typeIn(sel, v)
    expect($(`${sel}-error`)!.textContent).toContain(range)
    await click('security-admin-save')
    expect(posted('api/security/adminAuthentication')).toHaveLength(0)
  })

  it('no adminSecurityConfig in the reply → Save disabled', async () => {
    replies[AUTH] = ok({ passcodeType: 1, passcodeMinChars: 8, passcodeExpirationDays: 0, clientauthtype: 1 })
    await mountPage()
    expect(disabled('security-admin-save')).toBe(true)
    expect(disabled('security-auth-save')).toBe(false)
  })

  it('failure toasts "Error - <message>"', async () => {
    await mountPage()
    h.post.mockResolvedValueOnce(fail)
    await click('security-admin-save')
    expect(h.error).toHaveBeenCalledWith('Error - bad', { duration: 2000 })
    for (const bad of [{ status: '0' }, { status: '0', message: '' }, { status: '0', message: { name: 'X' } }]) {
      h.post.mockResolvedValueOnce(bad)
      await click('security-admin-save')
      expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    }
  })
})

describe('Device rules', () => {
  const titles = () => $$('security-rules-table-row').map((r) => r.querySelectorAll('td')[0]!.textContent?.trim())

  it('lists rules and searches', async () => {
    await mountPage()
    expect(titles()).toEqual(['Emulators', 'Old'])
    await typeIn('security-rules-search', 'galaxy')
    await new Promise((r) => setTimeout(r, 350))
    await flushPromises()
    expect(titles()).toEqual(['Old'])
  })

  it('new rule: both fields required, hint, Cancel, failure stays open, success closes and reloads', async () => {
    await mountPage()
    await click('security-rules-new')
    expect($('security-rules-dialog')!.textContent).toContain('Add Rule')
    expect($('security-rules-filter-hint')!.textContent).toContain('Blocks devices whose name or IMEI contains this text (case-insensitive)')
    await click('security-rules-save')
    expect(h.put).not.toHaveBeenCalled()
    expect($('security-rules-title-error')!.textContent).toContain('Field is required')
    expect($('security-rules-filter-error')!.textContent).toContain('Field is required')
    await typeIn('security-rules-title', 'Pixel')
    await typeIn('security-rules-filter', 'pixel')
    h.put.mockResolvedValueOnce(fail)
    await click('security-rules-save')
    expect(h.error).toHaveBeenCalledWith('Error - bad', { duration: 2000 })
    expect($('security-rules-dialog')).not.toBeNull()
    h.put.mockResolvedValueOnce({ status: '0', message: '' })
    await click('security-rules-save')
    expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
    await click('security-rules-save')
    expect(h.put).toHaveBeenLastCalledWith(RULES, { ruleName: 'Pixel', filterName: 'pixel' })
    expect(h.success).toHaveBeenCalledWith('Device rule was added', { duration: 2000 })
    expect($('security-rules-dialog')).toBeNull()
    expect(h.get.mock.calls.filter((c) => c[0] === RULES)).toHaveLength(2)
    await click('security-rules-new')
    expect(($('security-rules-title') as HTMLInputElement).value).toBe('')
    await click('security-rules-cancel')
    expect($('security-rules-dialog')).toBeNull()
  })

  it('delete asks first (ruling §5.8-14) and sends all three fields', async () => {
    await mountPage()
    h.confirm.mockResolvedValueOnce(false)
    $$('security-rules-delete')[0]!.click()
    await flushPromises()
    expect(h.confirm.mock.calls[0]![0].description).toContain('Emulators')
    expect(h.del).not.toHaveBeenCalled()
    h.confirm.mockResolvedValueOnce(true)
    $$('security-rules-delete')[0]!.click()
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith(RULES, { data: { ruleid: 1, ruleName: 'Emulators', filterName: 'sdk' } })
    expect(h.success).toHaveBeenCalledWith('Device rule was deleted', { duration: 2000 })
    h.confirm.mockResolvedValueOnce(true)
    h.del.mockResolvedValueOnce(fail)
    $$('security-rules-delete')[0]!.click()
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error - bad', { duration: 2000 })
    h.confirm.mockResolvedValueOnce(true)
    h.del.mockResolvedValueOnce({ status: '0', message: { name: 'X' } })
    $$('security-rules-delete')[0]!.click()
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('Error', { duration: 2000 })
  })

  it('a second delete while one is in flight sends nothing', async () => {
    await mountPage()
    h.confirm.mockResolvedValue(true)
    let done: (v: unknown) => void = () => {}
    h.del.mockImplementationOnce(() => new Promise((r) => (done = r)))
    $$('security-rules-delete')[0]!.click()
    await flushPromises()
    expect(($$('security-rules-delete')[1] as HTMLButtonElement).disabled).toBe(true)
    $$('security-rules-delete')[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(h.del).toHaveBeenCalledTimes(1)
    done({ status: 1 })
    await flushPromises()
    expect(($$('security-rules-delete')[1] as HTMLButtonElement).disabled).toBe(false)
  })
})
