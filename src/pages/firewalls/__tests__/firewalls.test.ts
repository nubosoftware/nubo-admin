import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  route: { params: {} as Record<string, string> },
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  h.route = reactive(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.push }) }
})
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import FirewallsPage from '@/pages/firewalls/FirewallsPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const ok = (o: object = {}) => ({ status: '1', ...o })
const fail = { status: '0', message: 'bad' }
const body = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const typeIn = async (sel: string, v: string) => {
  const el = body(sel) as HTMLInputElement
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

function setup(enterprise = true, params: Record<string, string> = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = enterprise ? 'enterprise' : 'standard'
  s.productName = 'Nubo'
  h.route.params = params
  return pinia
}
const mountPage = (comp: object, pinia: ReturnType<typeof createPinia>) =>
  mount(comp, { attachTo: document.body, global: { plugins: [pinia, i18n] } })

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('FirewallsPage', () => {
  beforeEach(() => { h.get.mockResolvedValue(ok({ results: [{ firewall_id: 7, firewall_name: 'Office' }, { firewall_id: 8, firewall_name: 'Lab' }] })) })

  it('non-enterprise: EmptyState, no API call', async () => {
    const w = mountPage(FirewallsPage, setup(false))
    await flushPromises()
    expect(w.text()).toContain('Available in the Enterprise edition')
    expect(h.get).not.toHaveBeenCalled()
  })

  it('lists, opens a row, breadcrumbs', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    const rows = w.findAll('[data-test="firewalls-table-row"]')
    expect(rows.map((r) => r.findAll('td')[0]!.text())).toEqual(['Office', 'Lab'])
    await rows[0]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Firewall/7')
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Firewalls'])
  })

  it('add: name required, success navigates, failure status toasts error', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    await w.find('[data-test="firewalls-new"]').trigger('click')
    await flushPromises()
    body('firewalls-add-save')!.click()
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(body('firewalls-add-name-error')!.textContent).toContain('Field is required')
    await typeIn('firewalls-add-name', 'DMZ')
    h.put.mockResolvedValueOnce(fail)
    body('firewalls-add-save')!.click()
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.push).not.toHaveBeenCalled()
    h.put.mockResolvedValueOnce(ok({ firewall: { firewall_id: 9 } }))
    body('firewalls-add-save')!.click()
    await flushPromises()
    expect(h.put).toHaveBeenLastCalledWith('api/firewall', { firewall_name: 'DMZ' })
    expect(h.success).toHaveBeenCalledWith('Firewall Added', expect.anything())
    expect(h.push).toHaveBeenCalledWith('/Firewall/9')
  })

  it('add: a success reply without firewall_id toasts Error, does not navigate, reloads the list', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    await w.find('[data-test="firewalls-new"]').trigger('click')
    await flushPromises()
    await typeIn('firewalls-add-name', 'DMZ')
    const lists = h.get.mock.calls.length
    h.put.mockResolvedValueOnce(ok({}))
    body('firewalls-add-save')!.click()
    await flushPromises()
    expect(h.push).not.toHaveBeenCalled()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    expect(h.get.mock.calls.length).toBeGreaterThan(lists)
  })

  it('delete: confirm text has no literal \\n; status checked', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValueOnce(fail)
    await w.findAll('[data-test^="firewalls-delete-"]')[0]!.trigger('click')
    await flushPromises()
    const opts = h.confirm.mock.calls[0]![0]
    expect(opts.description).not.toContain('\\n')
    expect(opts.description).toContain('All rules will be deleted')
    expect(h.del).toHaveBeenCalledWith('api/firewall/7')
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    h.del.mockResolvedValueOnce(ok())
    await w.findAll('[data-test^="firewalls-delete-"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.success).toHaveBeenCalledWith('Firewall removed', expect.anything())
    expect(h.get).toHaveBeenCalledTimes(2)
  })

  it('list failure (status 0 or network) shows an error state with Retry, never /Login', async () => {
    h.get.mockResolvedValueOnce(fail)
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    expect(w.find('[data-test="firewalls-error"]').exists()).toBe(true)
    h.get.mockRejectedValueOnce(new AxiosError('Network Error'))
    await w.find('[data-test="firewalls-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="firewalls-error"]').exists()).toBe(true)
    await w.find('[data-test="firewalls-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="firewalls-error"]').exists()).toBe(false)
    expect(w.findAll('[data-test="firewalls-table-row"]')).toHaveLength(2)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('per-row delete hooks are unique (suffixed with the firewall id); the add dialog Cancel has a hook', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    expect(w.findAll('[data-test^="firewalls-delete-"]').map((b) => b.attributes('data-test'))).toEqual(['firewalls-delete-7', 'firewalls-delete-8'])
    h.confirm.mockResolvedValue(false)
    await w.find('[data-test="firewalls-delete-8"]').trigger('click')
    expect(h.confirm).toHaveBeenCalledTimes(1)
    await w.find('[data-test="firewalls-new"]').trigger('click')
    await flushPromises()
    expect(body('firewalls-add-dialog')).not.toBeNull()
    body('firewalls-add-cancel')!.click()
    await flushPromises()
    expect(body('firewalls-add-dialog')).toBeNull()
    expect(h.put).not.toHaveBeenCalled()
  })

  it('loads once the enterprise flag turns true after mount', async () => {
    const pinia = setup(false)
    const w = mountPage(FirewallsPage, pinia)
    await flushPromises()
    expect(h.get).not.toHaveBeenCalled()
    useSessionStore().edition = 'enterprise'
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/firewall')
    expect(w.findAll('[data-test="firewalls-table-row"]')).toHaveLength(2)
  })

  it('network error on delete toasts Error', async () => {
    const w = mountPage(FirewallsPage, setup())
    await flushPromises()
    h.confirm.mockResolvedValue(true)
    h.del.mockRejectedValueOnce(new AxiosError('Network Error'))
    await w.findAll('[data-test^="firewalls-delete-"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
  })
})
