import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const listProfiles = vi.fn()
const listOnlineProfiles = vi.fn()
const listApprovals = vi.fn()
const approve = vi.fn()
vi.mock('@/api/profiles', () => ({
  listProfiles: (...a: unknown[]) => listProfiles(...a),
  listOnlineProfiles: (...a: unknown[]) => listOnlineProfiles(...a),
}))
vi.mock('@/api/approvals', () => ({
  listApprovals: (...a: unknown[]) => listApprovals(...a),
  approve: (...a: unknown[]) => approve(...a),
}))
const push = vi.fn()
const route = { name: 'Profiles', fullPath: '/Profiles', path: '/Profiles', params: {} }
vi.mock('vue-router', () => ({ useRouter: () => ({ push }), useRoute: () => route }))
const toastError = vi.fn()
vi.mock('vue-sonner', () => ({ toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a) }) }))

import ProfilesPage from '@/pages/profiles/ProfilesPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

const rows = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => ({
    email: `u${from + i}@nubo0.com`, firstName: `F${from + i}`, lastName: `L${from + i}`, isActive: 1,
    isOnline: i === 0 ? 1 : 0, isAdmin: i === 1 ? 1 : 0,
  }))

async function mountPage(perms: Record<string, string> = { '/profiles': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  const w = mount(ProfilesPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of [listProfiles, listOnlineProfiles, listApprovals, approve, push, toastError]) m.mockReset()
  listProfiles.mockResolvedValue({ status: 1, profiles: rows(3), totalItems: 57 })
  listOnlineProfiles.mockResolvedValue({
    status: 1,
    profiles: [{ email: 'o@nubo0.com', firstname: 'On', lastname: 'Line', user_devices: [
      { devicename: 'Pixel', imei: 'IMEI1', gateway: 'gw1', platform: 'p1', localid: '7' }] }],
  })
  listApprovals.mockResolvedValue({
    status: 1,
    profiles: [
      { firstName: 'Ann', lastName: 'Lee', email: 'ann@nubo0.com', devices: [
        { deviceid: 'D1', devicetype: 'Android', type: 'activate' },
        { deviceid: 'D1', devicetype: 'Android', type: 'reset otp' },
        { deviceid: 'D2', devicetype: 'iOS', type: 'unlock passcode' }] },
    ],
  })
})
afterEach(() => vi.useRealTimers())

describe('Profiles list tab', () => {
  it('loads with toServerQuery body (page size 10) and shows badges', async () => {
    const w = await mountPage()
    expect(listProfiles).toHaveBeenCalledTimes(1)
    expect(listProfiles).toHaveBeenCalledWith({ offset: 0, limit: 10, sortBy: [], sortDesc: [], search: '' })
    const r = w.findAll('[data-test="profiles-row"]')
    expect(r).toHaveLength(3)
    expect(r[0]!.text()).toContain('Online')
    expect(r[1]!.text()).toContain('Admin')
    expect(r[0]!.text()).toContain('Yes')
  })

  it('requests on page and sort change', async () => {
    const w = await mountPage()
    await w.find('[data-test="profiles-next"]').trigger('click')
    await flushPromises()
    expect(listProfiles).toHaveBeenLastCalledWith({ offset: 10, limit: 10, sortBy: [], sortDesc: [], search: '' })
    await w.find('[data-test="profiles-sort-email"]').trigger('click')
    await flushPromises()
    expect(listProfiles).toHaveBeenLastCalledWith({ offset: 0, limit: 10, sortBy: ['email'], sortDesc: [false], search: '' })
  })

  it('search resets to page 1 after the debounce', async () => {
    const w = await mountPage()
    await w.find('[data-test="profiles-next"]').trigger('click')
    await flushPromises()
    vi.useFakeTimers()
    await w.find('[data-test="profiles-search"]').setValue('doe')
    vi.advanceTimersByTime(300)
    vi.useRealTimers()
    await flushPromises()
    expect(listProfiles).toHaveBeenLastCalledWith({ offset: 0, limit: 10, sortBy: [], sortDesc: [], search: 'doe' })
  })

  it('server search: a 1-character query is not sent (old admin: 0 or 2+), "do" -> "d" clears it', async () => {
    const w = await mountPage()
    vi.useFakeTimers()
    await w.find('[data-test="profiles-search"]').setValue('d')
    vi.advanceTimersByTime(300)
    expect(listProfiles).not.toHaveBeenCalledWith(expect.objectContaining({ search: 'd' }))
    await w.find('[data-test="profiles-search"]').setValue('do')
    vi.advanceTimersByTime(300)
    await w.find('[data-test="profiles-search"]').setValue('d')
    vi.advanceTimersByTime(300)
    vi.useRealTimers()
    await flushPromises()
    expect(listProfiles).toHaveBeenCalledWith(expect.objectContaining({ search: 'do' }))
    expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ search: '' }))
  })

  it('a restored search keeps the restored page and fires one request', async () => {
    localStorage.setItem('page_data_ProfilesPage', JSON.stringify({ search: 'doe', options: { itemsPerPage: 25, page: 3 } }))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const w = await mountPage()
    vi.advanceTimersByTime(1000)
    await flushPromises()
    expect(listProfiles).toHaveBeenCalledTimes(1)
    expect(listProfiles).toHaveBeenCalledWith({ offset: 50, limit: 25, sortBy: [], sortDesc: [], search: 'doe' })
    expect((w.find('[data-test="profiles-search"]').element as HTMLInputElement).value).toBe('doe')
  })

  it('a stale page beyond the data moves to the last valid page', async () => {
    localStorage.setItem('page_data_ProfilesPage', JSON.stringify({ options: { itemsPerPage: 25, page: 9 } }))
    listProfiles.mockImplementation(async (q: { offset: number }) =>
      q.offset >= 30 ? { status: 1, profiles: [], totalItems: 30 } : { status: 1, profiles: rows(3), totalItems: 30 })
    const w = await mountPage()
    expect(listProfiles).toHaveBeenCalledTimes(2)
    expect(listProfiles).toHaveBeenLastCalledWith({ offset: 25, limit: 25, sortBy: [], sortDesc: [], search: '' })
    expect(w.findAll('[data-test="profiles-row"]')).toHaveLength(3)
    expect(JSON.parse(localStorage.getItem('page_data_ProfilesPage')!).options.page).toBe(2)
  })

  it('sanitises legacy page state and opens the saved tab', async () => {
    localStorage.setItem('page_data_ProfilesPage', JSON.stringify({ options: { itemsPerPage: 5, page: 9 }, tab: 2 }))
    const w = await mountPage()
    expect(listApprovals).toHaveBeenCalledTimes(1)
    expect(listProfiles).not.toHaveBeenCalled()
    expect(w.find('[data-test="profiles-tab-approvals"]').attributes('aria-selected')).toBe('true')
    await w.find('[data-test="profiles-tab-list"]').trigger('click')
    await flushPromises()
    expect(listProfiles).toHaveBeenCalledWith({ offset: 0, limit: 10, sortBy: [], sortDesc: [], search: '' })
    const saved = JSON.parse(localStorage.getItem('page_data_ProfilesPage')!)
    expect(saved.options.itemsPerPage).toBe(10)
    expect(saved.options.page).toBe(1)
  })

  it('empty normalised result shows empty text', async () => {
    listProfiles.mockResolvedValue({ status: 1, profiles: [], totalItems: 0 })
    const w = await mountPage()
    expect(w.find('[data-test="profiles-empty"]').exists()).toBe(true)
  })

  it('New Profile needs /profiles w and navigates', async () => {
    const ro = await mountPage({ '/profiles': 'r' })
    expect(ro.find('[data-test="profiles-new"]').exists()).toBe(false)
    const w = await mountPage()
    await w.find('[data-test="profiles-new"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/Profile/')
  })

  it('row click goes to the encoded profile url', async () => {
    listProfiles.mockResolvedValue({ status: 1, profiles: [{ email: 'a+b@nubo0.com', firstName: 'A', lastName: 'B', isActive: 1 }], totalItems: 1 })
    const w = await mountPage()
    await w.find('[data-test="profiles-row"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/Profile/a%2Bb%40nubo0.com')
  })

  it('status != 1 goes to /Login', async () => {
    listProfiles.mockResolvedValue({ status: 0, profiles: [], totalItems: 0 })
    await mountPage()
    expect(push).toHaveBeenCalledWith('/Login')
  })

  it('Export CSV fetches all rows of the current search and builds quoted csv', async () => {
    const createObjectURL = vi.fn(() => 'blob:x')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const w = await mountPage()
    listProfiles.mockResolvedValueOnce({ status: 1, profiles: [{ email: 'd@nubo0.com', firstName: 'J', lastName: 'Doe, J', isActive: 1 }], totalItems: 57 })
    await w.find('[data-test="profiles-export"]').trigger('click')
    await flushPromises()
    expect(listProfiles).toHaveBeenLastCalledWith({ offset: 0, limit: 57, sortBy: [], sortDesc: [], search: '' })
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    const text = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(blob) })
    click.mockRestore()
    expect(text).toContain('Last Name,First Name,Email,Enabled\r\n"Doe, J",J,d@nubo0.com,Yes')
  })
})

describe('Online tab', () => {
  it('loads on activation, shows count, expands devices with 5 columns, row click navigates', async () => {
    const w = await mountPage()
    await w.find('[data-test="profiles-tab-online"]').trigger('click')
    await flushPromises()
    expect(listOnlineProfiles).toHaveBeenCalledTimes(1)
    expect(w.find('[data-test="profiles-tab-online"]').text()).toContain('1')
    await w.find('[data-test="profiles-online-expand"]').trigger('click')
    const heads = w.findAll('[data-test^="profiles-online-devices"] thead th')
    expect(heads.map((h) => h.text())).toEqual(['Device Name', 'Device ID', 'Gateway', 'Platform', 'Local ID'])
    expect(w.text()).toContain('IMEI1')
    await w.find('[data-test="profiles-online-row"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/Profile/o%40nubo0.com')
  })
})

describe('Approvals tab', () => {
  async function openApprovals(perms?: Record<string, string>) {
    const w = await mountPage(perms)
    await w.find('[data-test="profiles-tab-approvals"]').trigger('click')
    await flushPromises()
    return w
  }

  it('groups by profile with type labels and count', async () => {
    const w = await openApprovals()
    expect(w.findAll('[data-test="profiles-approvals-group"]')).toHaveLength(1)
    expect(w.find('[data-test="profiles-approvals-group"]').text()).toContain('Ann Lee ann@nubo0.com')
    expect(w.text()).toContain('Activate Device')
    expect(w.text()).toContain('Reset OTP Code')
    expect(w.text()).toContain('Unlock Device')
    expect(w.find('[data-test="profiles-tab-approvals"]').text()).toContain('3')
  })

  it('single approve removes only that row (same device, other type stays)', async () => {
    approve.mockResolvedValue({ status: '1' })
    const w = await openApprovals()
    await w.findAll('[data-test="approvals-approve"]')[0]!.trigger('click')
    await flushPromises()
    expect(approve).toHaveBeenCalledWith('ann@nubo0.com', 'D1', 'activate', true)
    expect(w.findAll('[data-test="profiles-approvals-row"]')).toHaveLength(2)
    expect(w.text()).not.toContain('Activate Device')
    expect(w.text()).toContain('Reset OTP Code')
  })

  it('failure keeps the row and toasts Error', async () => {
    approve.mockResolvedValue({ status: 0 })
    const w = await openApprovals()
    await w.findAll('[data-test="approvals-disapprove"]')[0]!.trigger('click')
    await flushPromises()
    expect(approve).toHaveBeenCalledWith('ann@nubo0.com', 'D1', 'activate', false)
    expect(w.findAll('[data-test="profiles-approvals-row"]')).toHaveLength(3)
    expect(toastError).toHaveBeenCalledWith('Error', expect.anything())
    approve.mockRejectedValue(new Error('x'))
    await w.findAll('[data-test="approvals-approve"]')[0]!.trigger('click')
    await flushPromises()
    expect(toastError).toHaveBeenCalledTimes(2)
  })

  it('bulk approve fires one request per selected row and clears selection', async () => {
    approve.mockResolvedValue({ status: 1 })
    const w = await openApprovals()
    expect(w.find('[data-test="approvals-approve-selected"]').exists()).toBe(false)
    const boxes = w.findAll('[data-test="profiles-approvals-select"]')
    await boxes[0]!.trigger('click')
    await boxes[2]!.trigger('click')
    await w.find('[data-test="approvals-approve-selected"]').trigger('click')
    await flushPromises()
    expect(approve).toHaveBeenCalledTimes(2)
    expect(w.findAll('[data-test="profiles-approvals-row"]')).toHaveLength(1)
    expect(w.find('[data-test="approvals-approve-selected"]').exists()).toBe(false)
  })

  it('read-only users get no approve actions', async () => {
    const w = await openApprovals({ '/profiles': 'r' })
    expect(w.find('[data-test="approvals-approve"]').exists()).toBe(false)
  })
})

describe('Profiles chat context', () => {
  it('page + list sections from the loaded page', async () => {
    const w = await mountPage()
    const secs = contextSections(route)
    expect(secs.page).toEqual({ view: 'list', tab: 'list', filters: { search: '' } })
    expect(secs.list.summary).toEqual({ total: 57, page: 1, itemsPerPage: 10, active: 3, inactive: 0, canCreate: true })
    expect(secs.list.items.kind).toBe('profile')
    expect(secs.list.items.total).toBe(57)
    expect(secs.list.items.sample[0]).toEqual({ email: 'u0@nubo0.com', firstName: 'F0', lastName: 'L0', isActive: true })
    expect(secs.online).toBeUndefined()
    expectNoPii(secs)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('online tab section has name/email/deviceCount and no device ids', async () => {
    const w = await mountPage()
    await w.find('[data-test="profiles-tab-online"]').trigger('click')
    await flushPromises()
    const secs = contextSections(route)
    expect(secs.page.tab).toBe('online')
    expect(secs.list).toBeUndefined()
    expect(secs.online.items.sample).toEqual([{ name: 'On Line', email: 'o@nubo0.com', deviceCount: 1 }])
    expectNoPii(secs, ['IMEI1', 'gw1'])
  })

  it('approvals tab section lists email/deviceType/approvalType and the selection, without device ids', async () => {
    const w = await mountPage()
    await w.find('[data-test="profiles-tab-approvals"]').trigger('click')
    await flushPromises()
    await w.findAll('[data-test="profiles-approvals-select"]')[0]!.trigger('click')
    const sec = contextSections(route).approvals
    expect(sec.summary).toEqual({ total: 3, selected: 1, canApprove: true })
    expect(sec.items.sample[0]).toEqual({ email: 'ann@nubo0.com', deviceType: 'Android', approvalType: 'activate' })
    expect(sec.selection).toEqual({ kind: 'profile', ids: ['ann@nubo0.com'] })
    expectNoPii(sec, ['D1', 'D2'])
  })
})
