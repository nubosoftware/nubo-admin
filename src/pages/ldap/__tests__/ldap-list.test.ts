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
  replace: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: {} }), useRouter: () => ({ push: h.push, replace: h.replace }) }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import LdapPage from '@/pages/ldap/LdapPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const httpError = (status: number) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data: '', headers: {}, config: { headers: new AxiosHeaders() } })
const ROWS = [
  { domain: 'org.com', addomain: 'corp.local', basedn: 'DC=corp,DC=local', connectionurl: 'ldaps://dc1:636', username: 'u', password: '********' },
  { domain: 'org.com', addomain: 'a/b#c.local', basedn: 'DC=a', connectionurl: 'ldap://dc2:389', username: 'u', password: '********' },
]

function mountPage(enterprise = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = enterprise ? 'enterprise' : 'standard'
  s.productName = 'Nubo'
  return mount(LdapPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
}

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset()
  document.body.innerHTML = ''
  h.get.mockResolvedValue({ status: 1, ldapDomains: ROWS })
})

describe('LdapPage', () => {
  it('non-enterprise: edition EmptyState and no API call', async () => {
    const w = mountPage(false)
    await flushPromises()
    expect(w.find('[data-test="ldap-gate-edition"]').exists()).toBe(true)
    expect(h.get).not.toHaveBeenCalled()
  })

  it('404 → module missing; 403 → permission state', async () => {
    h.get.mockRejectedValueOnce(httpError(404))
    let w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="ldap-gate-missing"]').exists()).toBe(true)
    w.unmount()
    h.get.mockRejectedValueOnce(httpError(403))
    w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="ldap-gate-forbidden"]').exists()).toBe(true)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('lists rows (domain, URL, base DN), breadcrumbs, status 0 = empty list', async () => {
    const w = mountPage()
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/ldap')
    const rows = w.findAll('[data-test="ldap-table-row"]')
    expect(rows.map((r) => r.findAll('td').slice(0, 3).map((c) => c.text()))).toEqual([
      ['corp.local', 'ldaps://dc1:636', 'DC=corp,DC=local'],
      ['a/b#c.local', 'ldap://dc2:389', 'DC=a'],
    ])
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'LDAP'])
    w.unmount()
    h.get.mockResolvedValueOnce({ status: '0', message: 'does not exist in database' })
    const w2 = mountPage()
    await flushPromises()
    expect(w2.findAll('[data-test="ldap-table-row"]')).toHaveLength(0)
    expect(w2.find('[data-test="ldap-error"]').exists()).toBe(false)
  })

  it('network error → error state with Retry, never /Login', async () => {
    h.get.mockRejectedValueOnce(new AxiosError('Network Error'))
    const w = mountPage()
    await flushPromises()
    expect(w.find('[data-test="ldap-error"]').exists()).toBe(true)
    await w.find('[data-test="ldap-retry"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-test="ldap-table-row"]')).toHaveLength(2)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('add goes to the CREATELDAP sentinel (§2.8-5); edit links are encoded (§2.8-2)', async () => {
    const w = mountPage()
    await flushPromises()
    await w.find('[data-test="ldap-add"]').trigger('click')
    expect(h.push).toHaveBeenLastCalledWith('/LDAP/CREATELDAP')
    await w.findAll('[data-test="ldap-edit"]')[1]!.trigger('click')
    expect(h.push).toHaveBeenLastCalledWith('/LDAP/a%2Fb%23c.local')
  })

  it('delete: confirm says synced data is kept; "Deleted" toast + reload; failure shows the message (§2.8-1)', async () => {
    const w = mountPage()
    await flushPromises()
    h.confirm.mockResolvedValueOnce(false)
    await w.findAll('[data-test="ldap-delete"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.confirm.mock.calls[0]![0]).toMatchObject({
      title: 'Delete a/b#c.local LDAP Domain?',
      description: 'Synced users and groups are kept.',
      destructive: true,
    })
    expect(h.del).not.toHaveBeenCalled()

    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValueOnce({ status: 0, message: 'nope' })
    await w.findAll('[data-test="ldap-delete"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/ldap/a%2Fb%23c.local')
    expect(h.error).toHaveBeenCalledWith('Error: nope', expect.objectContaining({ duration: 2000 }))
    expect(h.success).not.toHaveBeenCalled()

    h.del.mockResolvedValueOnce({ status: 1 })
    await w.findAll('[data-test="ldap-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.success).toHaveBeenCalledWith('Deleted', expect.objectContaining({ duration: 2000 }))
    expect(h.get).toHaveBeenCalledTimes(2)

    h.del.mockRejectedValueOnce(new AxiosError('Network Error'))
    await w.findAll('[data-test="ldap-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
  })

  it('GAP-B19: delete failing with an HTTP error keeps the server message; no message → "Error"', async () => {
    const w = mountPage()
    await flushPromises()
    h.confirm.mockResolvedValue(true)
    const withData = (data: unknown) =>
      new AxiosError('x', 'ERR', undefined, undefined, { status: 500, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } })
    h.del.mockRejectedValueOnce(withData({ status: 0, message: 'LDAP domain is in use' }))
    await w.findAll('[data-test="ldap-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('LDAP domain is in use', expect.objectContaining({ duration: 2000 }))
    h.del.mockRejectedValueOnce(httpError(403))
    await w.findAll('[data-test="ldap-delete"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
  })
})
