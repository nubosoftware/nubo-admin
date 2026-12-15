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
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: {} }), useRouter: () => ({ push: h.push, replace: h.push }) }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import ExchangePage from '@/pages/exchange/ExchangePage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const httpError = (status: number) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data: '', headers: {}, config: { headers: new AxiosHeaders() } })
const GROUPS = { status: 1, groups: [{ groupName: 'Sales', adDomain: 'corp.local' }, { groupName: 'Local' }] }
const CONFIGURED = {
  status: 1,
  serverUrl: 'https://mail.corp.local:8443',
  port: '443',
  sslType: '1',
  groupFilterMode: 'include',
  groupFilterGroups: ['Sales#corp.local', 'Gone#old.local'],
}

function serve(email: unknown = CONFIGURED, groups: unknown = GROUPS) {
  h.get.mockImplementation((url: string) => {
    const v = url === 'api/email' ? email : groups
    return v instanceof Error ? Promise.reject(v) : Promise.resolve(v)
  })
}
function mountPage(enterprise = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = enterprise ? 'enterprise' : 'standard'
  s.productName = 'Nubo'
  return mount(ExchangePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
}
const q = (w: VueWrapper, id: string) => w.find(`[data-test="${id}"]`)
const input = (w: VueWrapper, id: string) => q(w, id).element as HTMLInputElement
async function save(w: VueWrapper) {
  await q(w, 'exchange-save').trigger('click')
  await flushPromises()
}
const chips = (w: VueWrapper) => w.findAll('[data-test="exchange-groups-chip-label"]').map((c) => c.text())

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset()
  document.body.innerHTML = ''
  serve()
})

describe('ExchangePage', () => {
  it('non-enterprise: edition EmptyState and no API call', async () => {
    const w = mountPage(false)
    await flushPromises()
    expect(q(w, 'exchange-gate-edition').exists()).toBe(true)
    expect(h.get).not.toHaveBeenCalled()
  })

  it('404 → module missing; 403 → permission; unexpected status → error state (never /Login, §4.2)', async () => {
    serve(httpError(404))
    let w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-gate-missing').exists()).toBe(true)
    w.unmount()
    serve(httpError(403))
    w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-gate-forbidden').exists()).toBe(true)
    w.unmount()
    serve({ status: 2 })
    w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-error').exists()).toBe(true)
    serve()
    await q(w, 'exchange-retry').trigger('click')
    await flushPromises()
    expect(input(w, 'exchange-server').value).toBe('mail.corp.local')
    expect(h.push).not.toHaveBeenCalled()
  })

  it('configured: host without scheme, port from serverUrl (§4.8-1), SSL, mode, groups incl. unknown raw chip (§4.8-8); breadcrumbs', async () => {
    const w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-enabled').attributes('data-state')).toBe('checked')
    expect(input(w, 'exchange-server').value).toBe('mail.corp.local')
    expect(input(w, 'exchange-port').value).toBe('8443')
    expect(q(w, 'exchange-ssl').attributes('data-state')).toBe('checked')
    expect(input(w, 'exchange-mode-include').checked).toBe(true)
    await q(w, 'exchange-groups-toggle').trigger('mousedown')
    expect(chips(w)).toEqual(['Sales (corp.local)', 'Gone#old.local'])
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Exchange Setup'])
  })

  it('a non-443 port survives load → save (Review Focus 2); groups re-sent', async () => {
    const w = mountPage()
    await flushPromises()
    h.post.mockResolvedValueOnce({ status: 1, message: 'Updated exchange settings successfully' })
    await save(w)
    expect(h.post).toHaveBeenCalledWith('api/email', {
      serverUrl: 'mail.corp.local', port: '8443', sslType: '1', groupFilterMode: 'include', groupFilterGroups: ['Sales#corp.local', 'Gone#old.local'],
    })
    expect(h.success).toHaveBeenCalledWith('Saved', expect.objectContaining({ duration: 2000 }))
  })

  it('serverUrl without a port → 443; group options use name#adDomain values', async () => {
    serve({ ...CONFIGURED, serverUrl: 'https://mail.corp.local', sslType: '0', groupFilterMode: 'exclude', groupFilterGroups: [] })
    const w = mountPage()
    await flushPromises()
    expect(input(w, 'exchange-port').value).toBe('443')
    expect(q(w, 'exchange-ssl').attributes('data-state')).toBe('unchecked')
    await q(w, 'exchange-groups-toggle').trigger('mousedown')
    const opts = w.findAll('[data-test="exchange-groups-option"]')
    expect(opts.map((o) => o.text())).toEqual(['Sales (corp.local)', 'Local'])
    await opts[0]!.trigger('click')
    await opts[1]!.trigger('click')
    h.post.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.post.mock.calls[0]![1]).toMatchObject({ port: '443', sslType: '0', groupFilterMode: 'exclude', groupFilterGroups: ['Sales#corp.local', 'Local'] })
  })

  it('include needs at least one group (§4.8-5); exclude with none is allowed', async () => {
    serve({ ...CONFIGURED, groupFilterGroups: [] })
    const w = mountPage()
    await flushPromises()
    await save(w)
    expect(h.post).not.toHaveBeenCalled()
    expect(q(w, 'exchange-groups-error').text()).toBe('Select at least one group')
    await q(w, 'exchange-mode-exclude').setValue(true)
    h.post.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.post.mock.calls[0]![1]).toMatchObject({ groupFilterMode: 'exclude', groupFilterGroups: [] })
  })

  it('mode "all" hides the group picker and keeps the hidden group list (P9, GAP-B22)', async () => {
    const w = mountPage()
    await flushPromises()
    await q(w, 'exchange-mode-all').setValue(true)
    expect(q(w, 'exchange-groups-root').exists()).toBe(false)
    h.post.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.post.mock.calls[0]![1]).toMatchObject({ groupFilterMode: 'all', groupFilterGroups: ['Sales#corp.local', 'Gone#old.local'] })
  })

  it('server required, port numeric', async () => {
    serve({ status: 0 })
    const w = mountPage()
    await flushPromises()
    await q(w, 'exchange-enabled').trigger('click')
    await q(w, 'exchange-port').setValue('44x')
    await save(w)
    expect(h.post).not.toHaveBeenCalled()
    expect(q(w, 'exchange-server-error').text()).toBe('Required')
    expect(q(w, 'exchange-port-error').text()).toBe('Port must be a number')
  })

  it.each(['https://mail.corp', 'mail.corp:8443', 'mail.corp/owa', '2001:db8::1'])('Server %s → host-only field error, no POST', async (v) => {
    const w = mountPage()
    await flushPromises()
    await q(w, 'exchange-server').setValue(v)
    await save(w)
    expect(h.post).not.toHaveBeenCalled()
    expect(q(w, 'exchange-server-error').text()).toBe('Enter the host name only; put the port in Port')
  })

  it('Server accepts a bracketed IPv6 host', async () => {
    const w = mountPage()
    await flushPromises()
    await q(w, 'exchange-server').setValue('[2001:db8::1]')
    h.post.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.post.mock.calls[0]![1]).toMatchObject({ serverUrl: '[2001:db8::1]' })
  })

  it('server messages shown on failure (§4.8-3); network error → "Error"', async () => {
    const w = mountPage()
    await flushPromises()
    h.post.mockResolvedValueOnce({ status: 0, message: 'probably not an exchange server' })
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error: probably not an exchange server', expect.objectContaining({ duration: 2000 }))
    h.post.mockRejectedValueOnce(new AxiosError('Network Error'))
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
    expect(q(w, 'exchange-save').attributes('disabled')).toBeUndefined()
    // HTTP error with a JSON body: its message string, never axios's English text or an object.
    const withBody = (data: unknown) =>
      new AxiosError('Request failed with status code 500', 'ERR', undefined, undefined, { status: 500, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } })
    h.post.mockRejectedValueOnce(withBody({ status: 0, message: 'Exchange server unreachable' }))
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Exchange server unreachable', expect.anything())
    h.post.mockRejectedValueOnce(withBody({ status: 0, message: { name: 'X' } }))
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('Error', expect.anything())
  })

  it('Save disabled while saving, with progress (§4.8-7)', async () => {
    const w = mountPage()
    await flushPromises()
    let done: (v: unknown) => void = () => {}
    h.post.mockImplementationOnce(() => new Promise((r) => (done = r)))
    await save(w)
    expect(q(w, 'exchange-save').attributes('disabled')).toBeDefined()
    expect(q(w, 'exchange-save-progress').exists()).toBe(true)
    await save(w)
    expect(h.post).toHaveBeenCalledTimes(1)
    done({ status: 1 })
    await flushPromises()
    expect(q(w, 'exchange-save-progress').exists()).toBe(false)
  })

  it('switch off + Save asks first (§4.8-2): cancel keeps, confirm DELETEs; failure shows the message', async () => {
    const w = mountPage()
    await flushPromises()
    await q(w, 'exchange-enabled').trigger('click')
    expect(input(w, 'exchange-server').disabled).toBe(true)
    h.confirm.mockResolvedValueOnce(false)
    await save(w)
    expect(h.confirm.mock.calls[0]![0]).toMatchObject({
      description: 'Remove Exchange settings from all users? Their devices receive the change.',
      destructive: true,
    })
    expect(h.del).not.toHaveBeenCalled()
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValueOnce({ status: 0, message: 'db error' })
    await save(w)
    expect(h.del).toHaveBeenCalledWith('api/email')
    expect(h.error).toHaveBeenLastCalledWith('Error: db error', expect.anything())
    h.del.mockRejectedValueOnce(new AxiosError('Request failed', 'ERR', undefined, undefined, { status: 500, statusText: '', data: { message: 'delete failed' }, headers: {}, config: { headers: new AxiosHeaders() } }))
    await save(w)
    expect(h.error).toHaveBeenLastCalledWith('delete failed', expect.anything())
    h.del.mockResolvedValueOnce({ status: 1 })
    await save(w)
    expect(h.success).toHaveBeenCalledWith('Saved', expect.anything())
    // Now nothing is configured: another Save is a no-op without a confirm.
    h.confirm.mockClear()
    await save(w)
    expect(h.confirm).not.toHaveBeenCalled()
    expect(h.del).toHaveBeenCalledTimes(3)
  })

  it('not configured (status 0): off, fields disabled; Save → "Saved", no DELETE, no confirm', async () => {
    serve({ status: 0 })
    const w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-enabled').attributes('data-state')).toBe('unchecked')
    expect(input(w, 'exchange-port').value).toBe('443')
    expect(input(w, 'exchange-port').disabled).toBe(true)
    expect(q(w, 'exchange-mode-all').exists()).toBe(false)
    await save(w)
    expect(h.del).not.toHaveBeenCalled()
    expect(h.confirm).not.toHaveBeenCalled()
    expect(h.success).toHaveBeenCalledWith('Saved', expect.anything())
  })

  it('groups 403 → empty options silently; page still works', async () => {
    serve(CONFIGURED, httpError(403))
    const w = mountPage()
    await flushPromises()
    expect(q(w, 'exchange-gate-forbidden').exists()).toBe(false)
    expect(input(w, 'exchange-server').value).toBe('mail.corp.local')
    expect(w.findAll('[data-test="exchange-groups-option"]')).toHaveLength(0)
  })
})
