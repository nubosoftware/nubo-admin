import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import MockAdapter from 'axios-mock-adapter'
import { http } from '@/api/client'
import { useSessionStore } from '@/stores/session'
import * as apps from '@/api/apps'
import * as appDetails from '@/api/appDetails'
import * as telephony from '@/api/telephony'
import * as recordings from '@/api/recordings'
import * as platforms from '@/api/platforms'
import * as firewalls from '@/api/firewalls'
import * as longOps from '@/api/longOperations'

let mock: MockAdapter
interface Seen { method?: string; url?: string; data?: unknown; params?: unknown; responseType?: string; query?: string }
let seen: Seen

beforeEach(() => {
  setActivePinia(createPinia())
  mock = new MockAdapter(http)
  seen = {}
  mock.onAny().reply((cfg) => {
    const ser = cfg.paramsSerializer as { serialize?: (p: unknown) => string } | undefined
    seen = {
      method: cfg.method, url: cfg.url, data: cfg.data ? JSON.parse(cfg.data) : undefined, params: cfg.params,
      responseType: cfg.responseType, query: ser?.serialize ? ser.serialize(cfg.params) : undefined,
    }
    return [200, { status: '1' }]
  })
})

const E = 'a+b@x.com'
const EE = encodeURIComponent(E)
const P = 'com.a/b c'
const PE = 'com.a%2Fb%20c'
const I = 'i/1'
const IE = 'i%2F1'
const q = { offset: 10, limit: 10, sortBy: ['user.lastname', 'email'], sortDesc: [true, false], search: 'ab' }

type Case = [string, () => Promise<unknown>, Seen]
const cases: Case[] = [
  // Apps
  ['listApps', () => apps.listApps(), { method: 'get', url: 'api/apps' }],
  ['deleteApp (body kept)', () => apps.deleteApp(P, true), { method: 'delete', url: `api/apps/${PE}`, data: { rebuildImage: true } }],
  ['deleteApp false', () => apps.deleteApp('com.a', false), { method: 'delete', url: 'api/apps/com.a', data: { rebuildImage: false } }],
  ['installUploadedApp', () => apps.installUploadedApp({ fileName: 'f.apk', packageName: 'p', appType: 'apk', rebuildImage: true }), { method: 'put', url: 'api/apps', data: { fileName: 'f.apk', packageName: 'p', appType: 'apk', rebuildImage: true } }],
  ['checkUploadStatus', () => apps.checkUploadStatus(P), { method: 'get', url: `api/apps/${PE}/checkUploadStatus` }],
  ['listDebs', () => apps.listDebs(), { method: 'get', url: 'api/apps/debs' }],
  ['buildWebApp', () => apps.buildWebApp({ appURL: 'https://x.y', appName: 'N', icLauncher: 'AAA' }), { method: 'put', url: 'api/apps/webapp', data: { appURL: 'https://x.y', appName: 'N', ssoURL: 'https://x.y', OrientationMode: '0', icLauncher: 'AAA' } }],
  ['getWebAppStatus', () => apps.getWebAppStatus('https://x.y/?a=b&c'), { method: 'get', url: 'api/apps/webapp', params: { appURL: 'https://x.y/?a=b&c' } }],
  // App details
  ['getAppDetails', () => appDetails.getAppDetails(P), { method: 'get', url: `api/apps/${PE}` }],
  ['saveAppDetails', () => appDetails.saveAppDetails(P, { appName: 'n', appDescription: 'd', appSummary: 's', appCategories: 'c', displayprotocol: 2 }), { method: 'post', url: `api/apps/${PE}`, data: { appName: 'n', appDescription: 'd', appSummary: 's', appCategories: 'c', displayprotocol: '2' } }],
  ['installAppToProfiles', () => appDetails.installAppToProfiles(P, ['a@x', 'b@x'], true), { method: 'post', url: `api/apps/${PE}/install`, data: { email: ['a@x', 'b@x'], privateApp: '1', appStoreOnly: 1 } }],
  ['installAppToProfiles store off', () => appDetails.installAppToProfiles('p', ['a@x'], false), { method: 'post', url: 'api/apps/p/install', data: { email: ['a@x'], privateApp: '1', appStoreOnly: 0 } }],
  ['installAppToGroup', () => appDetails.installAppToGroup(P, 'g', 'd', false), { method: 'post', url: `api/apps/${PE}/install`, data: { groupName: ['g'], adDomain: ['d'], privateApp: '0', appStoreOnly: 0 } }],
  ['uninstallAppFromProfile', () => appDetails.uninstallAppFromProfile(P, E), { method: 'post', url: `api/apps/${PE}/uninstall`, data: { email: E } }],
  ['uninstallAppFromGroup', () => appDetails.uninstallAppFromGroup(P, 'g', 'd'), { method: 'post', url: `api/apps/${PE}/uninstall`, data: { groupName: 'g', adDomain: 'd' } }],
  // Telephony
  ['listDevices', () => telephony.listDevices(q), { method: 'get', url: 'api/devices', params: q, query: 'offset=10&limit=10&sortBy[]=user.lastname&sortBy[]=email&sortDesc[]=true&sortDesc[]=false&search=ab' }],
  ['assignLocalExtension', () => telephony.telephonyAction(E, I, 'assignLocalExtension'), { method: 'post', url: `api/telephony/${EE}/${IE}`, data: { action: 'assignLocalExtension' } }],
  ['removeLocalExtension', () => telephony.telephonyAction(E, I, 'removeLocalExtension'), { method: 'post', url: `api/telephony/${EE}/${IE}`, data: { action: 'removeLocalExtension' } }],
  ['removeNumber', () => telephony.telephonyAction(E, I, 'removeNumber'), { method: 'post', url: `api/telephony/${EE}/${IE}`, data: { action: 'removeNumber' } }],
  ['getAvailableNumbers', () => telephony.getAvailableNumbers(E, I), { method: 'post', url: `api/telephony/${EE}/${IE}`, data: { action: 'getAvailableNumbers' } }],
  ['subscribeToNumber', () => telephony.subscribeToNumber(E, I, '+1555'), { method: 'post', url: `api/telephony/${EE}/${IE}`, data: { action: 'subscribeToNumber', phoneNumber: '+1555' } }],
  // Recordings
  ['getRecordingsSettings = getOrg reuse', () => recordings.listRecordingProfiles(), { method: 'get', url: 'api/recordings/profiles' }],
  ['removeRecordingProfile', () => recordings.removeRecordingProfiles([E]), { method: 'delete', url: 'api/recordings/profiles', data: { emails: [E] } }],
  ['addRecordingProfiles', () => recordings.addRecordingProfiles(['a@x', 'b@x']), { method: 'put', url: 'api/recordings/profiles', data: { emails: ['a@x', 'b@x'] } }],
  ['listRecordings', () => recordings.listRecordings({ ...q, from: '2026-01-01', to: '2026-01-31' }), { method: 'get', url: 'api/recordings', params: { ...q, from: '2026-01-01', to: '2026-01-31' }, query: 'offset=10&limit=10&sortBy[]=user.lastname&sortBy[]=email&sortDesc[]=true&sortDesc[]=false&search=ab&from=2026-01-01&to=2026-01-31' }],
  ['prepareRecording', () => recordings.prepareRecording('s/1', '2026-01-01T10:00:00.000Z'), { method: 'post', url: 'api/recordings/s%2F1/2026-01-01T10%3A00%3A00.000Z' }],
  ['downloadRecording', () => recordings.downloadRecording('s1', '2026-01-01T10:00:00.000Z'), { method: 'get', url: 'api/recordings/s1/2026-01-01T10%3A00%3A00.000Z', params: { download: 'Y' }, responseType: 'blob' }],
  // Platforms
  ['listPlatforms', () => platforms.listPlatforms(), { method: 'get', url: 'api/platforms' }],
  ['startPlatform', () => platforms.startPlatform(7), { method: 'put', url: 'api/platforms/7' }],
  ['stopPlatform graceful', () => platforms.stopPlatform(7, true), { method: 'delete', url: 'api/platforms/7', params: { gracefully: 'Y' } }],
  ['stopPlatform now', () => platforms.stopPlatform('7', false), { method: 'delete', url: 'api/platforms/7', params: { gracefully: 'N' } }],
  ['enablePlatform', () => platforms.enablePlatform(7), { method: 'get', url: 'api/platforms/7/enable' }],
  ['disablePlatform', () => platforms.disablePlatform(7), { method: 'get', url: 'api/platforms/7/disable' }],
  ['getPlatform', () => platforms.getPlatform('7/x'), { method: 'get', url: 'api/platforms/7%2Fx' }],
  ['savePlatform', () => platforms.savePlatform(7, { ip: '1.2.3.4', vmname: 'vm', send_logs: true }), { method: 'post', url: 'api/platforms/7', data: { ip: '1.2.3.4', vmname: 'vm', send_logs: true } }],
  ['endSession', () => platforms.endSession(E, I), { method: 'post', url: `api/devices/${EE}/${IE}`, data: { action: 'endSession' } }],
  // Long operations
  ['getLongOperation', () => longOps.getLongOperation('t/1'), { method: 'get', url: 'api/longOperations/t%2F1' }],
  // Firewalls
  ['listFirewalls', () => firewalls.listFirewalls(), { method: 'get', url: 'api/firewall' }],
  ['addFirewall', () => firewalls.addFirewall('fw'), { method: 'put', url: 'api/firewall', data: { firewall_name: 'fw' } }],
  ['deleteFirewall', () => firewalls.deleteFirewall('f/1'), { method: 'delete', url: 'api/firewall/f%2F1' }],
  ['getFirewall', () => firewalls.getFirewall('f/1'), { method: 'get', url: 'api/firewall/f%2F1' }],
  ['renameFirewall', () => firewalls.renameFirewall('f/1', 'n'), { method: 'post', url: 'api/firewall/f%2F1', data: { firewall_name: 'n' } }],
  ['addRule', () => firewalls.saveRule('f1', { destination: '1.1.1.1', prot: 'tcp', dport: '80', description: 'd' }), { method: 'put', url: 'api/firewall/f1/rule', data: { destination: '1.1.1.1', prot: 'tcp', dport: '80', description: 'd' } }],
  ['editRule', () => firewalls.saveRule('f1', { destination: '1.1.1.1', prot: 'tcp', dport: '80', description: 'd', rule_id: 5 }), { method: 'post', url: 'api/firewall/f1/rule', data: { destination: '1.1.1.1', prot: 'tcp', dport: '80', description: 'd', rule_id: 5 } }],
  ['deleteRule', () => firewalls.deleteRule('f1', 5), { method: 'delete', url: 'api/firewall/f1/rule', data: { rule_id: 5 } }],
  ['addFirewallUser', () => firewalls.addFirewallUser('f1', E), { method: 'put', url: 'api/firewall/f1/user', data: { email: E } }],
  ['removeFirewallUser', () => firewalls.removeFirewallUser('f1', E), { method: 'delete', url: 'api/firewall/f1/user', data: { email: E } }],
  ['addFirewallGroup', () => firewalls.addFirewallGroup('f1', 'g', 'd'), { method: 'put', url: 'api/firewall/f1/group', data: { groupname: 'g', addomain: 'd' } }],
  ['removeFirewallGroup', () => firewalls.removeFirewallGroup('f1', 'g', 'd'), { method: 'delete', url: 'api/firewall/f1/group', data: { groupname: 'g', addomain: 'd' } }],
]

describe('M2 API modules', () => {
  it.each(cases)('%s', async (_n, call, want) => {
    await call()
    for (const k of Object.keys(want) as (keyof Seen)[]) expect(seen[k]).toEqual(want[k])
    if (want.data === undefined) expect(seen.data).toBeUndefined()
  })
  it('never sends a path segment unencoded (email with + and /)', async () => {
    await telephony.telephonyAction('a/b+c@x', 'i m/ei', 'removeNumber')
    expect(seen.url).toBe('api/telephony/a%2Fb%2Bc%40x/i%20m%2Fei')
  })
  it('getRecordingVideoUrl asks with the header (videoUrl=Y), never puts the admin token in a URL', async () => {
    useSessionStore().adminLoginToken = 'SECRET'
    mock.reset()
    let cfg: { url?: string; params?: unknown; headers?: Record<string, unknown> } = {}
    mock.onGet().reply((c) => {
      cfg = { url: c.url, params: c.params, headers: c.headers as Record<string, unknown> }
      return [200, { status: 1, url: '/api/recordingVideo/abc', expiresAt: 1234 }]
    })
    const r = await recordings.getRecordingVideoUrl('s1', '2026-01-01T10:00:00.000Z')
    expect(cfg.url).toBe('api/recordings/s1/2026-01-01T10%3A00%3A00.000Z')
    expect(cfg.params).toEqual({ videoUrl: 'Y' })
    expect(cfg.headers?.Authorization).toBe('OAuth SECRET')
    expect(r).toEqual({ url: '/api/recordingVideo/abc', expiresAt: 1234 })
    expect(JSON.stringify(r)).not.toContain('SECRET')
    expect('recordingVideoUrl' in recordings).toBe(false)
  })
  it('getRecordingVideoUrl: status 0 or a missing url resolves null', async () => {
    mock.reset()
    mock.onGet().replyOnce(200, { status: 0, message: 'no' }).onGet().replyOnce(200, { status: 1 })
    expect(await recordings.getRecordingVideoUrl('s', 't')).toBeNull()
    expect(await recordings.getRecordingVideoUrl('s', 't')).toBeNull()
  })
  it('getRecordingVideoUrl applies the client base (VITE_API_BASE) to the returned path', async () => {
    vi.stubEnv('VITE_API_BASE', 'http://dev:8443/')
    try {
      mock.reset()
      mock.onGet().reply(200, { status: 1, url: '/api/recordingVideo/abc', expiresAt: 1 })
      expect((await recordings.getRecordingVideoUrl('s', 't'))?.url).toBe('http://dev:8443/api/recordingVideo/abc')
    } finally {
      vi.unstubAllEnvs()
    }
  })
  it('listApps normalises a missing apps array', async () => {
    mock.reset()
    mock.onGet('api/apps').reply(200, { status: '1' })
    expect((await apps.listApps()).apps).toEqual([])
  })
})
