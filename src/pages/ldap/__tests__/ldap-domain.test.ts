import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  route: { params: {} as Record<string, string> },
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.replace }) }
})
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))

import LdapDomainPage from '@/pages/ldap/LdapDomainPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const httpError = (status: number) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data: '', headers: {}, config: { headers: new AxiosHeaders() } })
const ROW = { domain: 'org.com', addomain: 'corp.local', basedn: 'DC=corp,DC=local', connectionurl: 'ldaps://[2001:db8::1]:3269', username: 'binder', password: '********' }
const OUS = [
  { ouName: 'corp', level: 0, key: 'DC=corp,DC=local' },
  { ouName: 'Sales', level: 1, key: 'OU=Sales,DC=corp,DC=local', checked: true },
  { ouName: 'IT', level: 1, key: 'OU=IT,DC=corp,DC=local' },
]

/** GET router: list vs. OUs by URL. */
function serve(list: unknown = { status: 1, ldapDomains: [ROW] }, ous: unknown = { status: 1, ousList: OUS }) {
  h.get.mockImplementation((url: string) => {
    const v = url === 'api/ldap' ? list : ous
    return v instanceof Error ? Promise.reject(v) : Promise.resolve(v)
  })
}

function mountPage(addomain: string, enterprise = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = enterprise ? 'enterprise' : 'standard'
  s.productName = 'Nubo'
  h.route.params = { addomain }
  return mount(LdapDomainPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
}
const q = (w: VueWrapper, id: string) => w.find(`[data-test="${id}"]`)
const input = (w: VueWrapper, id: string) => q(w, id).element as HTMLInputElement
async function type(w: VueWrapper, id: string, v: string) {
  await q(w, id).setValue(v)
  await flushPromises()
}
async function pickType(w: VueWrapper, v: string) {
  await q(w, 'ldap-domain-type').setValue(v)
  await flushPromises()
}
async function save(w: VueWrapper) {
  await q(w, 'ldap-domain-save').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.replace, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  serve()
})

describe('LdapDomainPage — gate and load', () => {
  it('non-enterprise: edition EmptyState, no API call (edit and create)', async () => {
    let w = mountPage('corp.local', false)
    await flushPromises()
    expect(q(w, 'ldap-domain-gate-edition').exists()).toBe(true)
    w.unmount()
    w = mountPage('CREATELDAP', false)
    await flushPromises()
    expect(q(w, 'ldap-domain-gate-edition').exists()).toBe(true)
    expect(h.get).not.toHaveBeenCalled()
  })

  it('404 → module missing; 403 → permission; no /Login', async () => {
    serve(httpError(404))
    let w = mountPage('corp.local')
    await flushPromises()
    expect(q(w, 'ldap-domain-gate-missing').exists()).toBe(true)
    w.unmount()
    serve(httpError(403))
    w = mountPage('corp.local')
    await flushPromises()
    expect(q(w, 'ldap-domain-gate-forbidden').exists()).toBe(true)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('edit: fills from the list (IPv6 URL parsed with new URL, §3.8-11), password empty with the re-enter placeholder (§3.8-3)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/ldap')
    expect(h.get).toHaveBeenCalledWith('api/ldap/corp.local')
    expect(input(w, 'ldap-domain-domain').value).toBe('corp.local')
    expect(input(w, 'ldap-domain-domain').readOnly).toBe(true)
    expect(input(w, 'ldap-domain-host').value).toBe('[2001:db8::1]')
    expect(input(w, 'ldap-domain-port').value).toBe('3269')
    expect((q(w, 'ldap-domain-type').element as HTMLSelectElement).value).toBe('ldaps://')
    expect(input(w, 'ldap-domain-user').value).toBe('binder')
    expect(input(w, 'ldap-domain-basedn').value).toBe('DC=corp,DC=local')
    expect(input(w, 'ldap-domain-password').value).toBe('')
    expect(input(w, 'ldap-domain-password').placeholder).toBe('Re-enter the password to save')
    expect(q(w, 'ldap-domain-title').text()).toContain('corp.local')
    expect(useUiStore().breadcrumbs.map((b) => [b.title, b.to])).toEqual([['Nubo', '/'], ['LDAP', '/LDAP'], ['corp.local', '/LDAP/corp.local']])
  })

  it('domain missing from the list → not-found state; network error → error state with Retry', async () => {
    serve({ status: 1, ldapDomains: [] })
    let w = mountPage('other.local')
    await flushPromises()
    expect(q(w, 'ldap-domain-notfound').exists()).toBe(true)
    expect(q(w, 'ldap-domain-save').exists()).toBe(false)
    w.unmount()
    serve(new AxiosError('Network Error'))
    w = mountPage('corp.local')
    await flushPromises()
    expect(q(w, 'ldap-domain-error').exists()).toBe(true)
    serve()
    await q(w, 'ldap-domain-retry').trigger('click')
    await flushPromises()
    expect(input(w, 'ldap-domain-host').value).toBe('[2001:db8::1]')
  })

  it('ignores a stale response after the route param changes', async () => {
    let resolveOld: (v: unknown) => void = () => {}
    h.get.mockImplementationOnce(() => new Promise((r) => (resolveOld = r)))
    const w = mountPage('old.local')
    await flushPromises()
    serve({ status: 1, ldapDomains: [ROW] })
    h.route.params = { addomain: 'corp.local' }
    await flushPromises()
    resolveOld({ status: 1, ldapDomains: [{ ...ROW, addomain: 'old.local', username: 'stale' }] })
    await flushPromises()
    expect(input(w, 'ldap-domain-user').value).toBe('binder')
  })
})

describe('LdapDomainPage — Setup save', () => {
  it('password is required on every save (mask never sent)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await save(w)
    expect(h.put).not.toHaveBeenCalled()
    expect(q(w, 'ldap-domain-password-error').text()).toBe('Password is required')
  })

  it.each([
    ['ldaps://', '636'],
    ['ldap://', '389'],
  ])('Connection Type %s is sent as SSL with port %s (§3.8-1, §3.8-2)', async (type, port) => {
    const w = mountPage('corp.local')
    await flushPromises()
    await pickType(w, type === 'ldaps://' ? 'ldap://' : 'ldaps://')
    await pickType(w, type)
    expect(input(w, 'ldap-domain-port').value).toBe(port)
    expect(input(w, 'ldap-domain-port').disabled).toBe(false)
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.put).toHaveBeenCalledWith('api/ldap/corp.local', {
      host: '[2001:db8::1]', user: 'binder', password: 'secret', port, baseDN: 'DC=corp,DC=local', sync: true, SSL: type,
    })
  })

  it('Automatic disables the port and sends SSL "auto" (§3.8-1, §3.8-2)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await pickType(w, 'ldaps://')
    await pickType(w, 'auto')
    expect(input(w, 'ldap-domain-port').disabled).toBe(true)
    // GAP-B20: empty with a placeholder, not the last number (636 would read as LDAPS)
    expect(input(w, 'ldap-domain-port').value).toBe('')
    expect(input(w, 'ldap-domain-port').placeholder).toBe('Automatic')
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: 1 })
    await save(w)
    // the stored port is still what is sent (unchanged save behaviour)
    expect(h.put.mock.calls[0]![1]).toMatchObject({ SSL: 'auto', port: '636' })
    await pickType(w, 'ldap://')
    expect(input(w, 'ldap-domain-port').value).toBe('389')
    expect(input(w, 'ldap-domain-port').placeholder).toBe('')
  })

  it('port must be a number (when not automatic)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await type_(w, 'ldap-domain-port', '63a')
    await type_(w, 'ldap-domain-password', 'secret')
    await save(w)
    expect(h.put).not.toHaveBeenCalled()
    expect(q(w, 'ldap-domain-port-error').text()).toBe('Port must be a number')
  })

  it('success: "Saved", reloads, password cleared again', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: '1' })
    const before = h.get.mock.calls.length
    await save(w)
    expect(h.success).toHaveBeenCalledWith('Saved', expect.objectContaining({ duration: 2000 }))
    expect(h.get.mock.calls.length).toBe(before + 2)
    // The form stays on screen while the page reloads (no flicker to the spinner).
    expect(q(w, 'ldap-domain-setup').exists()).toBe(true)
    expect(q(w, 'ldap-domain-loading').exists()).toBe(false)
    expect(input(w, 'ldap-domain-password').value).toBe('')
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('reload after a successful save keeps the form in the DOM while pending', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: 1 })
    h.get.mockImplementation(() => new Promise(() => {}))
    await save(w)
    expect(q(w, 'ldap-domain-setup').exists()).toBe(true)
    expect(q(w, 'ldap-domain-loading').exists()).toBe(false)
  })

  it('breadcrumbs follow the product name', async () => {
    mountPage('corp.local')
    await flushPromises()
    useSessionStore().productName = 'Acme'
    await flushPromises()
    expect(useUiStore().breadcrumbs[0]!.title).toBe('Acme')
  })

  it('server messages: {name,message} and string; network error clears the spinner (§3.8-5)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: 0, message: { name: 'InvalidCredentialsError', message: 'bad bind' } })
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error: InvalidCredentialsError - bad bind', expect.anything())
    await type_(w, 'ldap-domain-password', 'secret')
    h.put.mockResolvedValueOnce({ status: 0, message: 'Failed to connect to server' })
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error: Failed to connect to server', expect.anything())
    h.put.mockRejectedValueOnce(new AxiosError('Network Error'))
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
    expect(q(w, 'ldap-domain-save').attributes('disabled')).toBeUndefined()
    expect(q(w, 'ldap-domain-save-progress').exists()).toBe(false)
  })

  it('long PUT shows progress with "This can take up to a minute" and blocks a second save', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await type_(w, 'ldap-domain-password', 'secret')
    let done: (v: unknown) => void = () => {}
    h.put.mockImplementationOnce(() => new Promise((r) => (done = r)))
    await save(w)
    expect(q(w, 'ldap-domain-save-progress').text()).toContain('This can take up to a minute')
    expect(q(w, 'ldap-domain-save').attributes('disabled')).toBeDefined()
    done({ status: 1 })
    await flushPromises()
    expect(q(w, 'ldap-domain-save-progress').exists()).toBe(false)
  })
})

describe('LdapDomainPage — create mode', () => {
  it('defaults: auto, port 389 disabled; no OU load; Base DN follows the domain until edited by hand', async () => {
    const w = mountPage('CREATELDAP')
    await flushPromises()
    expect(h.get).not.toHaveBeenCalledWith(expect.stringMatching(/^api\/ldap\/.+/))
    expect((q(w, 'ldap-domain-type').element as HTMLSelectElement).value).toBe('auto')
    expect(input(w, 'ldap-domain-port').value).toBe('')
    expect(input(w, 'ldap-domain-port').placeholder).toBe('Automatic')
    expect(input(w, 'ldap-domain-port').disabled).toBe(true)
    expect(input(w, 'ldap-domain-domain').readOnly).toBe(false)
    expect(input(w, 'ldap-domain-password').placeholder).toBe('')
    await type_(w, 'ldap-domain-domain', 'corp.example.com')
    expect(input(w, 'ldap-domain-basedn').value).toBe('DC=corp,DC=example,DC=com')
    await type_(w, 'ldap-domain-basedn', 'OU=Staff,DC=corp')
    await type_(w, 'ldap-domain-domain', 'corp.example.org')
    expect(input(w, 'ldap-domain-basedn').value).toBe('OU=Staff,DC=corp')
    expect(q(w, 'ldap-domain-tab-ous').exists()).toBe(false)
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'LDAP', 'Add LDAP Domain'])
  })

  async function fillCreate(w: VueWrapper, domain: string) {
    await type_(w, 'ldap-domain-domain', domain)
    await type_(w, 'ldap-domain-host', 'dc1')
    await type_(w, 'ldap-domain-user', 'binder')
    await type_(w, 'ldap-domain-password', 'secret')
  }

  it('refuses a domain already in the list (§3.8-8), case-insensitive, no PUT', async () => {
    const w = mountPage('CREATELDAP')
    await flushPromises()
    await fillCreate(w, 'CORP.local')
    await save(w)
    expect(h.get).toHaveBeenCalledWith('api/ldap')
    expect(h.put).not.toHaveBeenCalled()
    expect(q(w, 'ldap-domain-domain-error').text()).toBe('This LDAP domain already exists')
  })

  it('success → router.replace to the encoded domain, then the page loads it and breadcrumbs follow', async () => {
    serve({ status: '0', message: 'does not exist in database' })
    const w = mountPage('CREATELDAP')
    await flushPromises()
    await fillCreate(w, 'new/x.local')
    await pickType(w, 'ldaps://')
    h.put.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.put).toHaveBeenCalledWith('api/ldap/new%2Fx.local', {
      host: 'dc1', user: 'binder', password: 'secret', port: '636', baseDN: 'DC=new/x,DC=local', sync: true, SSL: 'ldaps://',
    })
    expect(h.success).toHaveBeenCalledWith('Saved', expect.anything())
    expect(h.replace).toHaveBeenCalledWith('/LDAP/new%2Fx.local')
    serve({ status: 1, ldapDomains: [{ ...ROW, addomain: 'new/x.local', connectionurl: 'ldaps://dc1:636' }] })
    h.route.params = { addomain: 'new/x.local' }
    await flushPromises()
    expect(input(w, 'ldap-domain-domain').readOnly).toBe(true)
    expect(input(w, 'ldap-domain-host').value).toBe('dc1')
    expect(useUiStore().breadcrumbs.map((b) => [b.title, b.to])[2]).toEqual(['new/x.local', '/LDAP/new%2Fx.local'])
  })

  it('required fields', async () => {
    const w = mountPage('CREATELDAP')
    await flushPromises()
    await save(w)
    expect(h.put).not.toHaveBeenCalled()
    for (const f of ['domain', 'host', 'user', 'basedn']) expect(q(w, `ldap-domain-${f}-error`).text()).toBe('Required')
    expect(q(w, 'ldap-domain-password-error').text()).toBe('Password is required')
  })
})

describe('LdapDomainPage — Organization Units', () => {
  it('tree from ousList, checked preselected; Save OUs posts keys and toasts the background sync (§3.8-6)', async () => {
    const w = mountPage('corp.local')
    await flushPromises()
    await q(w, 'ldap-domain-tab-ous').trigger('click')
    const nodes = w.findAll('[data-test="ldap-domain-ous-tree-node"]')
    expect(nodes.map((n) => n.text())).toEqual(['corp', 'Sales', 'IT'])
    expect(nodes.map((n) => n.attributes('aria-checked'))).toEqual(['false', 'true', 'false'])
    await nodes[2]!.find('[data-test="ldap-domain-ous-tree-check"]').trigger('click')
    h.post.mockResolvedValueOnce({ status: 1 })
    await q(w, 'ldap-domain-ous-save').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/ldap/corp.local', { orgUnits: ['OU=Sales,DC=corp,DC=local', 'OU=IT,DC=corp,DC=local'] })
    expect(h.success).toHaveBeenCalledWith('Saved. Synchronization started in the background.', expect.objectContaining({ duration: 2000 }))
  })

  it('Save OUs disabled with nothing selected; failure toasts and the button recovers (§3.8-5)', async () => {
    serve(undefined, { status: 1, ousList: OUS.map((o) => ({ ...o, checked: false })) })
    const w = mountPage('corp.local')
    await flushPromises()
    await q(w, 'ldap-domain-tab-ous').trigger('click')
    expect(q(w, 'ldap-domain-ous-save').attributes('disabled')).toBeDefined()
    await w.findAll('[data-test="ldap-domain-ous-tree-check"]')[0]!.trigger('click')
    expect(q(w, 'ldap-domain-ous-save').attributes('disabled')).toBeUndefined()
    h.post.mockResolvedValueOnce({ status: 0, message: 'could not connect to LDAP' })
    await q(w, 'ldap-domain-ous-save').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('Error: could not connect to LDAP', expect.anything())
    h.post.mockRejectedValueOnce(new AxiosError('Network Error'))
    await q(w, 'ldap-domain-ous-save').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
    expect(q(w, 'ldap-domain-ous-save').attributes('disabled')).toBeUndefined()
  })

  it('OU load failure shows the message in the tab (no tree, no Save OUs); loading state while pending', async () => {
    serve(undefined, { status: 0, message: 'could not connect to LDAP server' })
    const w = mountPage('corp.local')
    await flushPromises()
    await q(w, 'ldap-domain-tab-ous').trigger('click')
    expect(q(w, 'ldap-domain-ous-error').text()).toContain('could not connect to LDAP server')
    expect(q(w, 'ldap-domain-ous-save').exists()).toBe(false)
    w.unmount()
    h.get.mockImplementation((url: string) => (url === 'api/ldap' ? Promise.resolve({ status: 1, ldapDomains: [ROW] }) : new Promise(() => {})))
    const w2 = mountPage('corp.local')
    await flushPromises()
    await q(w2, 'ldap-domain-tab-ous').trigger('click')
    expect(q(w2, 'ldap-domain-ous-loading').exists()).toBe(true)
    // Setup stays usable while the slow OU bind runs.
    await q(w2, 'ldap-domain-tab-setup').trigger('click')
    expect(q(w2, 'ldap-domain-save').attributes('disabled')).toBeUndefined()
  })

  it('no OU roots → empty state', async () => {
    serve(undefined, { status: 1, ousList: [] })
    const w = mountPage('corp.local')
    await flushPromises()
    await q(w, 'ldap-domain-tab-ous').trigger('click')
    expect(q(w, 'ldap-domain-ous-empty').exists()).toBe(true)
  })
})

// `type` is shadowed inside it.each; keep one helper name for both.
const type_ = type
