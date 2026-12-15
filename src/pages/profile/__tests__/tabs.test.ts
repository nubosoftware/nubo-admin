import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  route: { params: { id: '' } } as { params: { id: string } },
  confirm: vi.fn(),
}))
vi.mock('@/api/client', () => ({
  api: {
    get: (...a: unknown[]) => h.get(...a),
    post: (...a: unknown[]) => h.post(...a),
    put: (...a: unknown[]) => h.put(...a),
    del: (...a: unknown[]) => h.del(...a),
  },
}))
vi.mock('vue-router', async () => {
  const { reactive: r } = await import('vue')
  h.route = r(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: h.push, replace: h.replace }) }
})
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import ProfilePage from '@/pages/profile/ProfilePage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'
import { toast } from 'vue-sonner'

const ok = { status: 1 }
const EMAIL = 'a+b@x.com'
const E = 'a%2Bb%40x.com'

const profileReply = {
  status: 1,
  details: {
    firstname: 'Ann',
    lastname: 'Lee',
    isActive: true,
    lastActivityTime: '2026-01-02T03:04:05Z',
    dataCenter: 'dc1',
    storageUsage: '5',
    subscriptionUpdateDate: '',
  },
  apps: [
    { appName: 'Bravo', packageName: 'p.b', privateApp: 1, imageUrl: 'http://x/b.png' },
    { appName: 'Alpha', packageName: 'p.a', privateApp: 0, imageUrl: 'http://x/a.png' },
  ],
  devices: [
    { deviceName: 'D1', IMEI: 'i1', isOnline: 1, isActive: 1, platform: 'android' },
    { deviceName: 'D2', IMEI: 'i2', isOnline: 0, isActive: 1 },
    { deviceName: 'D3', IMEI: 'i3', isOnline: 0, isActive: 0 },
  ],
  groups: [
    { groupName: 'All', adDomain: '' },
    { groupName: 'Mine', adDomain: '' },
    { groupName: 'Ops', adDomain: 'corp.com' },
  ],
}
const logs = [
  { Time: '2026-01-01T10:00:00Z', ComponentType: 'c', Message: 'older' },
  { Time: '2026-01-03T10:00:00Z', ComponentType: 'c', Message: 'newer' },
]

let w: VueWrapper
async function mountPage(perms: Record<string, string> = { '/profiles': 'rw', '/apps': 'i' }) {
  h.route.params.id = EMAIL
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  h.get.mockImplementation(async (url: string) => {
    if (url === 'api/logs') return { status: 1, logs }
    if (url.startsWith('api/storage/')) return { status: 1, data: { sizeGB: 0, sizeMB: 3, sizeKB: 0 } }
    if (url.startsWith('api/profiles/')) return structuredClone(profileReply)
    return ok
  })
  w = mount(ProfilePage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
}
const q = (sel: string) => w.find(`[data-test="${sel}"]`)
const all = (sel: string) => w.findAll(`[data-test="${sel}"]`)
async function openTab(t: string) {
  await q(`profile-tab-${t}`).trigger('click')
  await flushPromises()
}
const calls = (m: ReturnType<typeof vi.fn>, url: string) => m.mock.calls.filter((c) => c[0] === url)

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.push, h.replace, h.confirm]) f.mockReset()
  document.body.innerHTML = ''
})
afterEach(() => w?.unmount())

describe('Activity tab', () => {
  it('shows details fields, loads logs (5 days, important, 200) on every open, newest first', async () => {
    await mountPage()
    await openTab('activity')
    const now = Math.floor(Date.now() / 1000)
    const [, opts] = calls(h.get, 'api/logs')[0]!
    expect(opts.params).toMatchObject({ u: EMAIL, mtype: 'important', limit: 200 })
    expect(Math.abs(opts.params.s - (now - 5 * 86400))).toBeLessThan(5)
    const rows = all('activity-logs-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('newer')
    expect(q('activity-dataCenter').text()).toBe('dc1')
    await openTab('details')
    await openTab('activity')
    expect(calls(h.get, 'api/logs')).toHaveLength(2)
  })
  it('notification test: Sent / Error, only with /profiles w', async () => {
    await mountPage()
    await openTab('activity')
    h.put.mockResolvedValue(ok)
    await q('activity-notify').trigger('click')
    await flushPromises()
    expect(h.put).toHaveBeenCalledWith('api/notifications', expect.objectContaining({ email: EMAIL, appName: 'test' }))
    expect(toast.success).toHaveBeenCalledWith('Notification Sent', expect.anything())
    h.put.mockResolvedValue({ status: 0 })
    await q('activity-notify').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Notification Error', expect.anything())
    w.unmount()
    await mountPage({ '/profiles': 'r' })
    await openTab('activity')
    expect(q('activity-notify').exists()).toBe(false)
  })
})

describe('Apps tab', () => {
  it('sorted by name; reinstall and delete visibility', async () => {
    await mountPage()
    await openTab('apps')
    const rows = all('apps-table-row')
    expect(rows[0]!.text()).toContain('Alpha')
    expect(rows[1]!.text()).toContain('Bravo')
    expect(all('apps-reinstall')).toHaveLength(2)
    expect(all('apps-delete')).toHaveLength(1)
    expect(rows[1]!.find('[data-test="apps-delete"]').exists()).toBe(true)
  })
  it('no /apps i: no actions', async () => {
    await mountPage({ '/profiles': 'rw' })
    await openTab('apps')
    expect(q('apps-reinstall').exists()).toBe(false)
    expect(q('apps-delete').exists()).toBe(false)
  })
  it('reinstall and delete call the state-changing GETs', async () => {
    await mountPage()
    await openTab('apps')
    await all('apps-reinstall')[1]!.trigger('click')
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith('api/apps/p.b/install', { params: { email: EMAIL, privateApp: 1, appStoreOnly: 0 } })
    expect(toast.success).toHaveBeenCalledWith('App re-installed', expect.anything())
    h.confirm.mockResolvedValue(true)
    await q('apps-delete').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Are you sure you want to delete Bravo?' }))
    expect(h.get).toHaveBeenCalledWith('api/apps/p.b/deleteFromProfiles', { params: { email: EMAIL } })
    expect(toast.success).toHaveBeenCalledWith('App deleted', expect.anything())
  })
})

describe('Devices tab', () => {
  it('action set per state', async () => {
    await mountPage()
    await openTab('devices')
    const [d1, d2, d3] = all('devices-table-row')
    const has = (r: typeof d1, a: string) => r!.find(`[data-test="devices-${a}"]`).exists()
    expect([has(d1, 'end-session'), has(d1, 'disable'), has(d1, 'enable'), has(d1, 'delete'), has(d1, 'reset')]).toEqual([true, false, false, false, true])
    expect([has(d2, 'end-session'), has(d2, 'disable'), has(d2, 'enable'), has(d2, 'delete'), has(d2, 'reset')]).toEqual([false, true, false, true, true])
    expect([has(d3, 'end-session'), has(d3, 'disable'), has(d3, 'enable'), has(d3, 'delete'), has(d3, 'reset')]).toEqual([false, false, true, true, true])
    expect(d1!.text()).toContain('Online')
    expect(d2!.text()).toContain('Offline')
    expect(d3!.text()).toContain('Disabled')
    expect(d3!.text()).not.toContain('Offline') // offline + disabled shows only Disabled
  })
  it('read-only admin: no actions, no Add Device', async () => {
    await mountPage({ '/profiles': 'r' })
    await openTab('devices')
    expect(q('devices-add').exists()).toBe(false)
    expect(q('devices-reset').exists()).toBe(false)
  })
  it('fetches per-device sizes on open and again after a reload', async () => {
    await mountPage()
    await openTab('devices')
    for (const i of ['i1', 'i2', 'i3']) expect(calls(h.get, `api/storage/${E}/${i}`)).toHaveLength(1)
    expect(all('devices-table-row')[0]!.text()).toContain('3.00 MB')
    h.post.mockResolvedValue(ok)
    await all('devices-table-row')[1]!.find('[data-test="devices-disable"]').trigger('click')
    await flushPromises()
    for (const i of ['i1', 'i2', 'i3']) expect(calls(h.get, `api/storage/${E}/${i}`)).toHaveLength(2)
  })
  it('end session, enable, and disable (status 0 counts as success: kept, inv 3.6-1)', async () => {
    await mountPage()
    await openTab('devices')
    h.post.mockResolvedValue(ok)
    await q('devices-end-session').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith(`api/devices/${E}/i1`, { action: 'endSession' })
    expect(toast.success).toHaveBeenCalledWith('Session closed', expect.anything())
    h.post.mockResolvedValue({ status: 0 })
    await q('devices-disable').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith(`api/devices/${E}/i2`, { action: 'disable' })
    expect(toast.success).toHaveBeenCalledWith('Device disabled', expect.anything())
    h.post.mockResolvedValue(ok)
    await q('devices-enable').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith(`api/devices/${E}/i3`, { action: 'enable' })
    expect(toast.success).toHaveBeenCalledWith('Device enabled', expect.anything())
  })
  it('delete device and reset data confirm first; delete ignores status (kept, inv 3.6-4)', async () => {
    await mountPage()
    await openTab('devices')
    h.confirm.mockResolvedValue(false)
    await all('devices-delete')[0]!.trigger('click')
    await flushPromises()
    expect(h.del).not.toHaveBeenCalled()
    h.confirm.mockResolvedValue(true)
    h.del.mockResolvedValue({ status: 0 })
    await all('devices-delete')[0]!.trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Are you sure you want to delete device?' }))
    expect(h.del).toHaveBeenCalledWith(`api/devices/${E}/i2`)
    expect(toast.success).toHaveBeenCalledWith('Deleted', expect.anything())
    h.del.mockResolvedValue(ok)
    await all('devices-reset')[0]!.trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Are you sure you want to reset data for this device?', confirmText: 'Reset Data' }),
    )
    expect(h.del).toHaveBeenLastCalledWith(`api/storage/${E}/i1`)
    expect(toast.success).toHaveBeenCalledWith('Device data reset successfully', expect.anything())
  })
  it('add device validates the unique id, then PUTs and closes', async () => {
    await mountPage()
    await openTab('devices')
    await q('devices-add').trigger('click')
    await flushPromises()
    const set = async (sel: string, v: string) => {
      const el = document.body.querySelector(`[data-test="${sel}"]`) as HTMLInputElement
      el.value = v
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const submit = async () => {
      ;(document.body.querySelector('[data-test="devices-add-save"]') as HTMLElement).click()
      await new Promise((r) => setTimeout(r, 30))
      await flushPromises()
    }
    await set('devices-add-name', 'Phone')
    await set('devices-add-uid', 'bad id!')
    await submit()
    expect(h.put).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Invalid ID')
    h.put.mockResolvedValue(ok)
    await set('devices-add-uid', 'AB:12-x')
    await submit()
    expect(h.put).toHaveBeenCalledWith(`api/devices/${E}/AB%3A12-x`, { devicename: 'Phone' })
    expect(toast.success).toHaveBeenCalledWith('Added', expect.anything())
    expect(document.body.querySelector('[data-test="devices-add-uid"]')).toBeNull()
  })
  it('add device: empty unique id says "Field is required"; Cancel (devices-add-cancel) closes', async () => {
    await mountPage()
    await openTab('devices')
    await q('devices-add').trigger('click')
    await flushPromises()
    ;(document.body.querySelector('[data-test="devices-add-save"]') as HTMLElement).click()
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()
    expect(h.put).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Field is required')
    expect(document.body.textContent).not.toContain('Invalid ID')
    ;(document.body.querySelector('[data-test="devices-add-cancel"]') as HTMLElement).click()
    await new Promise((r) => setTimeout(r, 30))
    await flushPromises()
    expect(document.body.querySelector('[data-test="devices-add-uid"]')).toBeNull()
  })
})

describe('Groups tab', () => {
  it('types and links to the group page', async () => {
    await mountPage()
    await openTab('groups')
    const rows = all('groups-table-row')
    expect(rows.map((r) => r.text())).toEqual([
      expect.stringContaining('Automatic'),
      expect.stringContaining('Manual'),
      expect.stringContaining('Active Directory'),
    ])
    await rows[2]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Group/Ops/corp.com')
    await rows[1]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Group/Mine')
  })
})

describe('Profile chat context', () => {
  const IMEIS = ['i1', 'i2', 'i3']
  it('page + details sections; unregistered on unmount', async () => {
    await mountPage()
    const secs = contextSections(h.route)
    expect(secs.page).toEqual({
      view: 'details',
      tab: 'details',
      summary: { email: EMAIL, name: 'Ann Lee', isActive: true, online: true, appCount: 2, deviceCount: 3, groupCount: 3, canEdit: true },
    })
    expect(secs.details.summary).toMatchObject({ firstName: 'Ann', lastName: 'Lee', email: EMAIL, isActive: true, canEdit: true })
    expect(secs.activity).toBeUndefined()
    expectNoPii(secs)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('activity: facts and the 3 newest logs', async () => {
    await mountPage()
    await openTab('activity')
    const secs = contextSections(h.route)
    expect(secs.page.tab).toBe('activity')
    expect(secs.details).toBeUndefined()
    expect(secs.activity.summary).toMatchObject({ dataCenter: 'dc1', storageUsage: '5' })
    expect(secs.activity.items.sample.map((l: { message: string }) => l.message)).toEqual(['newer', 'older'])
    expect(secs.activity.items.sample[0]).toEqual({ time: '2026-01-03T10:00:00Z', component: 'c', message: 'newer' })
  })

  it('apps: count and the first 3', async () => {
    await mountPage()
    await openTab('apps')
    const sec = contextSections(h.route).apps
    expect(sec.summary).toEqual({ appCount: 2, canInstall: true })
    expect(sec.items.sample).toEqual([{ name: 'Bravo', packageName: 'p.b' }, { name: 'Alpha', packageName: 'p.a' }])
  })

  it('devices: 3 devices without IMEI', async () => {
    await mountPage()
    await openTab('devices')
    const sec = contextSections(h.route).devices
    expect(sec.summary).toEqual({ deviceCount: 3, onlineDevices: 1, canEdit: true })
    expect(sec.items.sample).toHaveLength(3)
    expect(sec.items.sample[0]).toMatchObject({ name: 'D1', isOnline: true, isActive: true, platform: 'android' })
    expectNoPii(sec, IMEIS.map((i) => `"${i}"`))
  })

  it('groups: name and type', async () => {
    await mountPage()
    await openTab('groups')
    expect(contextSections(h.route).groups.items.sample).toEqual([
      { name: 'All', type: 'Automatic' },
      { name: 'Mine', type: 'Manual' },
      { name: 'Ops', type: 'Active Directory' },
    ])
  })
})
