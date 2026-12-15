import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import MockAdapter from 'axios-mock-adapter'
import { http } from '@/api/client'
import * as dashboard from '@/api/dashboard'
import * as profiles from '@/api/profiles'
import * as approvals from '@/api/approvals'
import * as storage from '@/api/storage'
import * as devices from '@/api/devices'
import * as apps from '@/api/apps'
import * as groups from '@/api/groups'
import * as admins from '@/api/admins'
import * as orgs from '@/api/orgs'
import * as logs from '@/api/logs'
import * as notifications from '@/api/notifications'

let mock: MockAdapter
interface Seen { method?: string; url?: string; data?: unknown; params?: unknown }
let seen: Seen

beforeEach(() => {
  setActivePinia(createPinia())
  mock = new MockAdapter(http)
  seen = {}
  mock.onAny().reply((cfg) => {
    seen = { method: cfg.method, url: cfg.url, data: cfg.data ? JSON.parse(cfg.data) : undefined, params: cfg.params }
    return [200, { status: '1' }]
  })
})

const q = { offset: 10, limit: 10, sortBy: ['email'], sortDesc: [true], search: 'ab' }
const E = 'a+b@x.com'
const EE = encodeURIComponent(E)

type Case = [string, () => Promise<unknown>, Seen]
const cases: Case[] = [
  ['getDashboard', () => dashboard.getDashboard(), { method: 'get', url: 'api/dashboard' }],
  ['listProfiles', () => profiles.listProfiles(q), { method: 'post', url: 'api/profiles', data: q }],
  ['listProfiles admin N', () => profiles.listProfiles({ ...q, adminFilter: 'N' }), { method: 'post', url: 'api/profiles', data: { ...q, adminFilter: 'N' } }],
  ['listOnlineProfiles', () => profiles.listOnlineProfiles(), { method: 'get', url: 'api/onlineProfiles' }],
  ['getProfile', () => profiles.getProfile(E), { method: 'get', url: `api/profiles/${EE}` }],
  ['createProfile', () => profiles.createProfile(E, { first: 'a' }), { method: 'put', url: `api/profiles/${EE}`, data: { first: 'a' } }],
  ['updateProfile', () => profiles.updateProfile(E, { first: 'a' }), { method: 'post', url: `api/profiles/${EE}`, data: { first: 'a' } }],
  ['inviteProfile', () => profiles.inviteProfile(E), { method: 'put', url: `api/profiles/${EE}/invite` }],
  ['deleteProfile', () => profiles.deleteProfile(E), { method: 'delete', url: `api/profiles/${EE}` }],
  ['listApprovals', () => approvals.listApprovals(), { method: 'get', url: 'api/approvals' }],
  ['approve ok', () => approvals.approve(E, 'd/1', 'ty pe', true), { method: 'put', url: `api/approvals/${EE}/d%2F1/ty%20pe` }],
  ['approve not ok', () => approvals.approve(E, 'd1', 't', false), { method: 'delete', url: `api/approvals/${EE}/d1/t` }],
  ['getStorage', () => storage.getStorage(E), { method: 'get', url: `api/storage/${EE}` }],
  ['getStorage general', () => storage.getStorage(E, 'general'), { method: 'get', url: `api/storage/${EE}/general` }],
  ['getStorage imei', () => storage.getStorage(E, 'a/b'), { method: 'get', url: `api/storage/${EE}/a%2Fb` }],
  ['deleteStorage', () => storage.deleteStorage(E), { method: 'delete', url: `api/storage/${EE}` }],
  ['deleteStorage sub', () => storage.deleteStorage(E, 'general'), { method: 'delete', url: `api/storage/${EE}/general` }],
  ['deviceAction', () => devices.deviceAction(E, 'i/1', 'disable'), { method: 'post', url: `api/devices/${EE}/i%2F1`, data: { action: 'disable' } }],
  ['deleteDevice', () => devices.deleteDevice(E, 'i1'), { method: 'delete', url: `api/devices/${EE}/i1` }],
  ['addDevice', () => devices.addDevice(E, 'u1', 'Phone'), { method: 'put', url: `api/devices/${EE}/u1`, data: { devicename: 'Phone' } }],
  ['reinstallApp', () => apps.reinstallApp('com.a', E, true), { method: 'get', url: 'api/apps/com.a/install', params: { email: E, privateApp: 1, appStoreOnly: 0 } }],
  ['reinstallApp public', () => apps.reinstallApp('com.a', E, false), { method: 'get', url: 'api/apps/com.a/install', params: { email: E, privateApp: 0, appStoreOnly: 0 } }],
  ['deleteAppFromProfile', () => apps.deleteAppFromProfile('com.a', E), { method: 'get', url: 'api/apps/com.a/deleteFromProfiles', params: { email: E } }],
  ['sendTestNotification', () => notifications.sendTestNotification(E), {
    method: 'put', url: 'api/notifications',
    data: { email: E, titleText: 'Test', notifyTime: 'Test Notification', notifyLocation: 'Test Notification', appName: 'test', authKey: 'test' },
  }],
  ['getLogs', () => logs.getLogs({ u: E, mtype: 'important', limit: 200, s: 5 }), { method: 'get', url: 'api/logs', params: { u: E, mtype: 'important', limit: 200, s: 5 } }],
  ['listGroups', () => groups.listGroups(), { method: 'get', url: 'api/groups' }],
  ['getGroupMembers', () => groups.getGroupMembers('Sales/EU#corp.local'), { method: 'get', url: 'api/groups/Sales%2FEU%23corp.local' }],
  ['createGroup', () => groups.createGroup('G 1', ['a@x', 'b@x']), { method: 'put', url: 'api/groups/G%201/', data: { email: ['a@x', 'b@x'] } }],
  ['addGroupProfiles', () => groups.addGroupProfiles('G', ['a@x']), { method: 'post', url: 'api/groups/G/addProfiles', data: { email: ['a@x'] } }],
  ['deleteGroup', () => groups.deleteGroup('G#d'), { method: 'delete', url: 'api/groups/G%23d' }],
  ['listAdmins', () => admins.listAdmins(), { method: 'post', url: 'api/profiles', data: { adminFilter: 'Y' } }],
  ['getAdmin', () => admins.getAdmin(E), { method: 'get', url: `api/admins/${EE}` }],
  ['saveAdmin', () => admins.saveAdmin(E, { '/profiles': 'rw' }), { method: 'put', url: `api/admins/${EE}`, data: { permissions: '{"/profiles":"rw"}' } }],
  ['removeAdmin', () => admins.removeAdmin(E), { method: 'delete', url: `api/admins/${EE}` }],
  ['listOrgs', () => orgs.listOrgs(), { method: 'get', url: 'api/orgs' }],
  ['getOrg', () => orgs.getOrg('a b.com'), { method: 'get', url: 'api/orgs/a%20b.com' }],
  ['saveOrg', () => orgs.saveOrg('a.com', { maindomain: 'a.com', orgname: 'A' }), { method: 'post', url: 'api/orgs/a.com', data: { maindomain: 'a.com', orgname: 'A' } }],
  ['deleteOrg', () => orgs.deleteOrg('a.com'), { method: 'delete', url: 'api/orgs/a.com' }],
]

describe('api modules: exact method/URL/payload', () => {
  it.each(cases)('%s', async (_n, call, want) => {
    await call()
    expect(seen.method).toBe(want.method)
    expect(seen.url).toBe(want.url)
    expect(seen.data).toEqual(want.data)
    if (want.params) expect(seen.params).toEqual(want.params)
  })
})

describe('api modules: specifics', () => {
  it('listProfiles normalises a missing profiles/totalItems', async () => {
    mock.reset()
    mock.onPost('api/profiles').reply(200, { status: '1' })
    expect(await profiles.listProfiles(q)).toEqual({ status: '1', profiles: [], totalItems: 0 })
  })

  it('listProfiles keeps present rows', async () => {
    mock.reset()
    mock.onPost('api/profiles').reply(200, { status: '1', profiles: [{ email: 'a' }], totalItems: 7 })
    const r = await profiles.listProfiles(q)
    expect(r.profiles).toHaveLength(1)
    expect(r.totalItems).toBe(7)
  })

  it('listAdmins normalises a missing profiles list', async () => {
    mock.reset()
    mock.onPost('api/profiles').reply(200, { status: '1' })
    expect((await admins.listAdmins()).profiles).toEqual([])
  })

  it('groupParam', () => {
    expect(groups.groupParam('Sales')).toBe('Sales')
    expect(groups.groupParam('Sales/EU', 'corp.local')).toBe('Sales/EU#corp.local')
  })

  it('removeGroupProfiles repeats email= params', async () => {
    mock.reset()
    let url = ''
    mock.onGet(/api\/groups\/.*removeProfiles/).reply((cfg) => {
      url = http.getUri(cfg)
      return [200, { status: '1' }]
    })
    await groups.removeGroupProfiles('Sales/EU#corp.local', ['a@x.com', 'b@x.com'])
    expect(url).toContain('api/groups/Sales%2FEU%23corp.local/removeProfiles')
    expect(url).toContain('email=a%40x.com&email=b%40x.com')
  })

  it('saveAdmin stringifies the permissions', async () => {
    await admins.saveAdmin(E, { '@/': 'rw', '/x': 'r' })
    expect((seen.data as { permissions: string }).permissions).toBe(JSON.stringify({ '@/': 'rw', '/x': 'r' }))
  })
})
