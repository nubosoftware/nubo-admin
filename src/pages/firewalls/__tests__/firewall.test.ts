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

import FirewallPage from '@/pages/firewalls/FirewallPage.vue'
import FirewallRulesTab from '@/pages/firewalls/FirewallRulesTab.vue'
import { isNewRule } from '@/api/firewalls'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
const ok = (o: object = {}) => ({ status: '1', ...o })
const fail = { status: '0', message: 'bad' }
const body = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const bodyAll = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${sel}"]`)]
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

const fw = (o: object = {}) =>
  ok({
    firewall_name: 'Office',
    rules: [
      { rule_id: 1, destination: '10.0.0.0/24', prot: 'tcp', dport: '443', description: 'web' },
      { rule_id: 2, destination: '1.1.1.1', prot: 'udp', dport: '0', description: '' },
    ],
    users: [{ email: 'a@nubo0.com', user: { firstname: 'Ann', lastname: 'Adler' } }],
    groups: [{ groupname: 'Sales', addomain: '' }, { groupname: 'Eng', addomain: 'corp.local' }],
    ...o,
  })

describe('isNewRule', () => {
  it('undefined, null and empty rule_id are new; 0 and ids are not', () => {
    const r = { destination: 'x', prot: 'tcp', dport: '1' }
    expect(isNewRule(r)).toBe(true)
    expect(isNewRule({ ...r, rule_id: null as unknown as string })).toBe(true)
    expect(isNewRule({ ...r, rule_id: '' })).toBe(true)
    expect(isNewRule({ ...r, rule_id: 0 })).toBe(false)
    expect(isNewRule({ ...r, rule_id: '5' })).toBe(false)
  })
})

describe('FirewallPage', () => {
  beforeEach(() => { h.get.mockResolvedValue(fw()) })
  const mountFw = () => mountPage(FirewallPage, setup(true, { firewall_id: '7' }))
  const tab = async (w: ReturnType<typeof mountFw>, name: string) => {
    await w.find(`[data-test="firewall-tab-${name}"]`).trigger('click')
    await flushPromises()
  }

  it('non-enterprise: EmptyState, no API call', async () => {
    const w = mountPage(FirewallPage, setup(false, { firewall_id: '7' }))
    await flushPromises()
    expect(w.text()).toContain('Available in the Enterprise edition')
    expect(h.get).not.toHaveBeenCalled()
  })

  it('loads, title, breadcrumbs, 4 tabs, persists tab under page_data_Firewall', async () => {
    const w = mountFw()
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/firewall/7')
    expect(w.find('h1').text()).toBe('Office')
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(['Nubo', 'Firewalls', 'Office'])
    expect(['details', 'rules', 'profiles', 'groups'].every((n) => w.find(`[data-test="firewall-tab-${n}"]`).exists())).toBe(true)
    await tab(w, 'rules')
    expect(JSON.parse(localStorage.getItem('page_data_Firewall')!).tab).toBe('rules')
    expect(localStorage.getItem('page_data_AppDetails')).toBeNull()
  })

  it('rename: status checked', async () => {
    const w = mountFw()
    await flushPromises()
    await w.find('[data-test="firewall-name"]').setValue('Renamed')
    h.post.mockResolvedValueOnce(fail)
    await w.find('[data-test="firewall-name-save"]').trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    h.post.mockResolvedValueOnce(ok())
    await w.find('[data-test="firewall-name-save"]').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenLastCalledWith('api/firewall/7', { firewall_name: 'Renamed' })
    expect(h.success).toHaveBeenCalledWith('Saved', expect.anything())
  })

  it('rules table shows All for port 0', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    const rows = w.findAll('[data-test="firewall-rules-table-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[1]!.text()).toContain('All')
    expect(rows[0]!.text()).toContain('443')
  })

  it('edit: title "Edit rule", description kept, POST with rule_id; Add clears', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    await w.findAll('[data-test^="firewall-rule-edit-"]')[0]!.trigger('click')
    await flushPromises()
    expect(body('firewall-rule-dialog')!.textContent).toContain('Edit rule')
    expect((body('firewall-rule-description') as HTMLInputElement).value).toBe('web')
    expect((body('firewall-rule-destination') as HTMLInputElement).value).toBe('10.0.0.0/24')
    h.post.mockResolvedValueOnce(ok())
    await typeIn('firewall-rule-port', '8443')
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/firewall/7/rule', { rule_id: 1, destination: '10.0.0.0/24', prot: 'tcp', dport: '8443', description: 'web' })
    expect(h.success).toHaveBeenCalledWith('Updated', expect.anything())
    expect(body('firewall-rule-dialog')).toBeNull()
    await w.find('[data-test="firewall-rule-add"]').trigger('click')
    await flushPromises()
    expect(body('firewall-rule-dialog')!.textContent).toContain('Add Outbound Rule')
    expect((body('firewall-rule-description') as HTMLInputElement).value).toBe('')
    expect((body('firewall-rule-destination') as HTMLInputElement).value).toBe('')
    expect((body('firewall-rule-port') as HTMLInputElement).value).toBe('')
  })

  it('add rule: validation, preset normalised, All -> 0, ICMP -> 0, failure keeps dialog', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    await w.find('[data-test="firewall-rule-add"]').trigger('click')
    await flushPromises()
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(body('firewall-rule-destination-error')).not.toBeNull()
    await typeIn('firewall-rule-destination', '300.1.1.1')
    await typeIn('firewall-rule-port', '65536')
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(body('firewall-rule-destination-error')!.textContent).toContain('IP address is not valid')
    expect(body('firewall-rule-port-error')!.textContent).toContain('Port number is not valid')
    await typeIn('firewall-rule-destination', '8.8.8.8')
    await typeIn('firewall-rule-port', '80 (HTTP)')
    h.put.mockResolvedValueOnce(fail)
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.put).toHaveBeenLastCalledWith('api/firewall/7/rule', { destination: '8.8.8.8', prot: 'tcp', dport: '80', description: '' })
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    expect(body('firewall-rule-dialog')).not.toBeNull()
    // ICMP -> port 0, no port needed
    const sel = body('firewall-rule-prot') as HTMLSelectElement
    sel.value = 'icmp'
    sel.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body('firewall-rule-port')).toBeNull()
    h.put.mockResolvedValueOnce(ok())
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.put).toHaveBeenLastCalledWith('api/firewall/7/rule', { destination: '8.8.8.8', prot: 'icmp', dport: '0', description: '' })
    expect(h.success).toHaveBeenCalledWith('Added', expect.anything())
  })

  it('per-row hooks are unique: rules by rule_id, users by email, groups by name|domain', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    const hooks = (prefix: string) => w.findAll(`[data-test^="${prefix}"]`).map((b) => b.attributes('data-test'))
    expect(hooks('firewall-rule-edit-')).toEqual(['firewall-rule-edit-1', 'firewall-rule-edit-2'])
    expect(hooks('firewall-rule-delete-')).toEqual(['firewall-rule-delete-1', 'firewall-rule-delete-2'])
    await tab(w, 'profiles')
    expect(hooks('firewall-user-delete-')).toEqual(['firewall-user-delete-a@nubo0.com'])
    await tab(w, 'groups')
    expect(hooks('firewall-group-delete-')).toEqual(['firewall-group-delete-Sales|', 'firewall-group-delete-Eng|corp.local'])
  })

  it('a rule with an empty rule_id is saved with PUT and toasts "Added" (one isNewRule for both)', async () => {
    h.get.mockResolvedValue(fw({ rules: [{ rule_id: '', destination: '9.9.9.9', prot: 'tcp', dport: '22', description: '' }] }))
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    await w.find('[data-test^="firewall-rule-edit-"]').trigger('click')
    await flushPromises()
    h.put.mockResolvedValueOnce(ok())
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.post).not.toHaveBeenCalled()
    expect(h.put).toHaveBeenCalledWith('api/firewall/7/rule', expect.objectContaining({ destination: '9.9.9.9' }))
    expect(h.success).toHaveBeenCalledWith('Added', expect.anything())
  })

  it('loads once the enterprise flag turns true after mount', async () => {
    const w = mountPage(FirewallPage, setup(false, { firewall_id: '7' }))
    await flushPromises()
    expect(h.get).not.toHaveBeenCalled()
    useSessionStore().edition = 'enterprise'
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/firewall/7')
    expect(w.text()).toContain('Office')
  })

  it('rule delete (no confirm) checks status', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    h.del.mockResolvedValueOnce(fail)
    await w.findAll('[data-test^="firewall-rule-delete-"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/firewall/7/rule', { data: { rule_id: 2 } })
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    h.del.mockResolvedValueOnce(ok())
    await w.findAll('[data-test^="firewall-rule-delete-"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.success).toHaveBeenCalledWith('Removed', expect.anything())
  })

  it('profiles: remove, and assign reports "x of y added" continuing past failures', async () => {
    h.post.mockImplementation(async (url: string) =>
      url === 'api/profiles'
        ? ok({ profiles: [{ email: 'a@nubo0.com', firstName: 'Ann', lastName: 'Adler' }, { email: 'b@nubo0.com', firstName: 'B', lastName: 'B' }, { email: 'c@nubo0.com', firstName: 'C', lastName: 'C' }], totalItems: 3 })
        : ok(),
    )
    const w = mountFw()
    await flushPromises()
    await tab(w, 'profiles')
    expect(w.text()).toContain('Adler')
    h.del.mockResolvedValueOnce(ok())
    await w.find('[data-test^="firewall-user-delete-"]').trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/firewall/7/user', { data: { email: 'a@nubo0.com' } })
    await w.find('[data-test="firewall-assign-profiles"]').trigger('click')
    await flushPromises()
    const boxes = bodyAll('addprofiles-table-select')
    expect(boxes[0]!.hasAttribute('disabled')).toBe(true) // already assigned
    boxes[1]!.click()
    await flushPromises()
    boxes[2]!.click()
    await flushPromises()
    h.put.mockResolvedValueOnce(fail).mockResolvedValueOnce(ok())
    body('addprofiles-assign')!.click()
    await flushPromises()
    expect(h.put.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ['api/firewall/7/user', { email: 'b@nubo0.com' }],
      ['api/firewall/7/user', { email: 'c@nubo0.com' }],
    ])
    expect(h.error).toHaveBeenCalledWith('1 of 2 added', expect.anything())
  })

  it('groups: labels, assign on row click, remove sends addomain', async () => {
    h.get.mockImplementation(async (url: string) =>
      url === 'api/groups' ? ok({ groups: [{ groupName: 'Ops', adDomain: '' }] }) : fw(),
    )
    const w = mountFw()
    await flushPromises()
    await tab(w, 'groups')
    const rows = w.findAll('[data-test="firewall-groups-table-row"]')
    expect(rows.map((r) => r.findAll('td')[1]!.text())).toEqual(['Manual', 'Active Directory'])
    h.del.mockResolvedValueOnce(ok())
    await w.findAll('[data-test^="firewall-group-delete-"]')[1]!.trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/firewall/7/group', { data: { groupname: 'Eng', addomain: 'corp.local' } })
    await w.find('[data-test="firewall-assign-groups"]').trigger('click')
    await flushPromises()
    h.put.mockResolvedValueOnce(fail)
    h.success.mockClear()
    const loadsBefore = h.get.mock.calls.filter((c) => c[0] === 'api/firewall/7').length
    bodyAll('firewall-groupdlg-table-row')[0]!.click()
    await flushPromises()
    // status 0 on group add: Error, never "Added", no reload, dialog stays open
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
    expect(h.success).not.toHaveBeenCalled()
    expect(h.get.mock.calls.filter((c) => c[0] === 'api/firewall/7').length).toBe(loadsBefore)
    expect(body('firewall-groups-dialog')).not.toBeNull()
    h.put.mockResolvedValueOnce(ok())
    bodyAll('firewall-groupdlg-table-row')[0]!.click()
    await flushPromises()
    expect(h.put).toHaveBeenLastCalledWith('api/firewall/7/group', { groupname: 'Ops', addomain: '' })
    expect(h.success).toHaveBeenCalledWith('Added', expect.anything())
  })

  it('add rule, assign profiles and add group stay disabled until the first load succeeded', async () => {
    let resolve!: (v: unknown) => void
    h.get.mockImplementationOnce(() => new Promise((r) => (resolve = r)))
    const w = mountFw()
    await flushPromises()
    const btn = (sel: string) => w.find(`[data-test="${sel}"]`).attributes('disabled')
    await tab(w, 'rules')
    expect(btn('firewall-rule-add')).toBeDefined()
    await tab(w, 'profiles')
    expect(btn('firewall-assign-profiles')).toBeDefined()
    await tab(w, 'groups')
    expect(btn('firewall-assign-groups')).toBeDefined()
    resolve(fw())
    await flushPromises()
    expect(btn('firewall-assign-groups')).toBeUndefined()
    await tab(w, 'profiles')
    expect(btn('firewall-assign-profiles')).toBeUndefined()
    await tab(w, 'rules')
    expect(btn('firewall-rule-add')).toBeUndefined()
  })

  it('first load status 0 (not found): EmptyState with link back, no /Login', async () => {
    h.get.mockResolvedValue({ status: '0', message: 'Firewall not found!' })
    const w = mountFw()
    await flushPromises()
    expect(w.find('[data-test="firewall-notfound"]').exists()).toBe(true)
    expect(w.find('[data-test="firewall-header"]').exists()).toBe(false)
    await w.find('[data-test="firewall-back"]').trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Firewalls')
    expect(h.push).not.toHaveBeenCalledWith('/Login')
  })

  it('first load network error: error state, Retry loads', async () => {
    h.get.mockRejectedValueOnce(new AxiosError('Network Error'))
    const w = mountFw()
    await flushPromises()
    expect(w.find('[data-test="firewall-error"]').exists()).toBe(true)
    await w.find('[data-test="firewall-retry"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="firewall-error"]').exists()).toBe(false)
    expect(w.find('h1').text()).toBe('Office')
  })

  it('an older in-flight response cannot overwrite the reload after a mutation', async () => {
    vi.useFakeTimers()
    const w = mountFw()
    await vi.advanceTimersByTimeAsync(0)
    await tab(w, 'rules')
    let release!: (v: unknown) => void
    h.get.mockImplementationOnce(() => new Promise((r) => (release = r))) // a poll in flight
    await w.find('[data-test="firewall-tab-details"]').trigger('click')
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.get).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
    await tab(w, 'rules')
    h.del.mockResolvedValueOnce(ok())
    h.get.mockResolvedValueOnce(fw({ rules: [] })) // reload after the mutation
    await w.findAll('[data-test^="firewall-rule-delete-"]')[0]!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-test="firewall-rules-table-row"]')).toHaveLength(0)
    release(fw()) // stale response (2 rules) arrives late
    await flushPromises()
    expect(w.findAll('[data-test="firewall-rules-table-row"]')).toHaveLength(0)
  })

  it('an older first load failing late does not flash the error state over a newer one', async () => {
    let rejectOld!: (e: unknown) => void
    let resolveNew!: (v: unknown) => void
    h.get.mockImplementationOnce(() => new Promise((_r, j) => (rejectOld = j))) // slow first load
    const w = mountFw()
    await flushPromises()
    // A newer request while the first load is pending (the UI keeps Add disabled until loaded, so drive the tab's
    // event directly): its mutation reloads.
    await tab(w, 'rules')
    w.findComponent(FirewallRulesTab).vm.$emit('add')
    await flushPromises()
    await typeIn('firewall-rule-destination', '8.8.8.8')
    await typeIn('firewall-rule-port', '443')
    h.put.mockResolvedValueOnce(ok())
    h.get.mockImplementationOnce(() => new Promise((r) => (resolveNew = r)))
    body('firewall-rule-save')!.click()
    await flushPromises()
    expect(h.get).toHaveBeenCalledTimes(2)
    rejectOld(new AxiosError('Network Error'))
    await flushPromises()
    expect(w.find('[data-test="firewall-error"]').exists()).toBe(false)
    resolveNew(fw())
    await flushPromises()
    expect(w.find('h1').text()).toBe('Office')
  })

  it('network error on a mutation toasts Error', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'rules')
    h.del.mockRejectedValueOnce(new AxiosError('Network Error'))
    await w.findAll('[data-test^="firewall-rule-delete-"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error', expect.anything())
  })

  it('status 0 on profile and group removal toasts Error, not Removed', async () => {
    const w = mountFw()
    await flushPromises()
    await tab(w, 'profiles')
    h.del.mockResolvedValueOnce(fail)
    await w.find('[data-test^="firewall-user-delete-"]').trigger('click')
    await flushPromises()
    await tab(w, 'groups')
    h.del.mockResolvedValueOnce(fail)
    await w.findAll('[data-test^="firewall-group-delete-"]')[0]!.trigger('click')
    await flushPromises()
    expect(h.error).toHaveBeenCalledTimes(2)
    expect(h.success).not.toHaveBeenCalled()
  })

  describe('polling', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('every 5 s; paused while a dialog is open; network error keeps data, no /Login', async () => {
      const w = mountFw()
      await vi.advanceTimersByTimeAsync(0)
      expect(h.get).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(5000)
      expect(h.get).toHaveBeenCalledTimes(2)
      await w.find('[data-test="firewall-tab-rules"]').trigger('click')
      await w.find('[data-test="firewall-rule-add"]').trigger('click')
      await vi.advanceTimersByTimeAsync(20000)
      expect(h.get).toHaveBeenCalledTimes(2)
      document.querySelector<HTMLElement>('[data-test="firewall-rule-cancel"]')!.click()
      await vi.advanceTimersByTimeAsync(10000)
      expect(h.get.mock.calls.length).toBeGreaterThan(2)
      const before = h.get.mock.calls.length
      h.get.mockImplementation(() => Promise.reject(new AxiosError('Network Error')))
      await vi.advanceTimersByTimeAsync(40000)
      expect(h.get.mock.calls.length).toBeGreaterThan(before)
      expect(h.push).not.toHaveBeenCalled()
      expect(w.find('h1').text()).toBe('Office')
    })
  })
})
