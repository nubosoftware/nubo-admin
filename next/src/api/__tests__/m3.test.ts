import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import MockAdapter from 'axios-mock-adapter'
import { http } from '@/api/client'
import * as entra from '@/api/entra'
import * as ldap from '@/api/ldap'
import * as exchange from '@/api/exchange'
import * as security from '@/api/security'
import * as reports from '@/api/reports'
import * as events from '@/api/events'
import * as versions from '@/api/versions'
import * as logs from '@/api/logs'

let mock: MockAdapter
interface Seen { method?: string; url?: string; data?: unknown; params?: unknown; timeout?: number }
let seen: Seen

beforeEach(() => {
  setActivePinia(createPinia())
  mock = new MockAdapter(http)
  seen = {}
  mock.onAny().reply((cfg) => {
    seen = {
      method: cfg.method, url: cfg.url, data: cfg.data ? JSON.parse(cfg.data) : undefined, params: cfg.params,
      timeout: cfg.timeout,
    }
    return [200, { status: '1' }]
  })
})

const D = 'corp/ad.local x'
const DE = 'corp%2Fad.local%20x'
const admin = {
  minLength: 9, requiredCharacterTypes: ['uppercase', 'number'], avoidUserId: true, noRepeatedChars: false,
  noSequentialChars: true, passwordHistoryMonths: 3, maxLoginAttempts: 3, expireSeconds: 600, oneLoginPerUser: false,
}
const evq = {
  offset: 20, limit: 10, sortBy: 'time', sortDirection: 'DESC' as const,
  s: '2026-12-12T10:00:00.000Z', e: '2026-12-13T10:00:00.000Z',
}

type Case = [string, () => Promise<unknown>, Seen]
const cases: Case[] = [
  // Entra (inv §1.2)
  ['getEntra', () => entra.getEntra(), { method: 'get', url: 'api/entra' }],
  ['searchEntraGroups empty', () => entra.searchEntraGroups(''), { method: 'get', url: 'api/entra/groups?search=' }],
  ['searchEntraGroups encoded', () => entra.searchEntraGroups('a&b c'), { method: 'get', url: 'api/entra/groups?search=a%26b%20c' }],
  ['saveEntra with secret', () => entra.saveEntra({ tenantId: 't', clientId: 'c', clientSecret: 's', selectedGroups: ['g1'], deltaSync: true, nestedGroups: false, syncAllUsers: false }), { method: 'put', url: 'api/entra', data: { tenantId: 't', clientId: 'c', clientSecret: 's', selectedGroups: ['g1'], deltaSync: true, nestedGroups: false, syncAllUsers: false } }],
  ['saveEntra omits an empty secret', () => entra.saveEntra({ tenantId: 't', clientId: 'c', clientSecret: '', selectedGroups: [], deltaSync: false, nestedGroups: true, syncAllUsers: false }), { method: 'put', url: 'api/entra', data: { tenantId: 't', clientId: 'c', selectedGroups: [], deltaSync: false, nestedGroups: true, syncAllUsers: false } }],
  ['saveEntraDomains', () => entra.saveEntraDomains(['a.com', 'b.com']), { method: 'put', url: 'api/entra/domains', data: { domains: ['a.com', 'b.com'] } }],
  ['syncEntra', () => entra.syncEntra(), { method: 'post', url: 'api/entra/sync', data: {} }],
  ['syncEntra force', () => entra.syncEntra(true), { method: 'post', url: 'api/entra/sync', data: { force: true } }],
  ['deleteEntra', () => entra.deleteEntra(), { method: 'delete', url: 'api/entra' }],
  ['getEntraSignin', () => entra.getEntraSignin(), { method: 'get', url: 'api/entra/signin' }],
  ['saveEntraSignin', () => entra.saveEntraSignin({ enabled: true, adminEnabled: false, tenantIds: ['11111111-1111-1111-1111-111111111111'] }), { method: 'put', url: 'api/entra/signin', data: { enabled: true, adminEnabled: false, tenantIds: ['11111111-1111-1111-1111-111111111111'] } }],
  ['getEntraSso', () => entra.getEntraSso(), { method: 'get', url: 'api/entra/sso' }],
  ['setEntraSso on', () => entra.setEntraSso(true), { method: 'put', url: 'api/entra/sso', data: { enabled: true } }],
  ['setEntraSso off', () => entra.setEntraSso(false), { method: 'put', url: 'api/entra/sso', data: { enabled: false } }],
  // LDAP (inv §2.2, §3.2)
  ['listLdapDomains', () => ldap.listLdapDomains(), { method: 'get', url: 'api/ldap' }],
  ['deleteLdapDomain', () => ldap.deleteLdapDomain(D), { method: 'delete', url: `api/ldap/${DE}` }],
  ['getLdapOUs', () => ldap.getLdapOUs(D), { method: 'get', url: `api/ldap/${DE}` }],
  ['saveLdapDomain ldaps', () => ldap.saveLdapDomain(D, { host: 'dc1', user: 'u', password: 'p', port: '636', baseDN: 'DC=a', SSL: 'ldaps://' }), { method: 'put', url: `api/ldap/${DE}`, data: { host: 'dc1', user: 'u', password: 'p', port: '636', baseDN: 'DC=a', sync: true, SSL: 'ldaps://' } }],
  ['saveLdapDomain ldap', () => ldap.saveLdapDomain('a', { host: 'dc1', user: 'u', password: 'p', port: '389', baseDN: 'DC=a', SSL: 'ldap://' }), { method: 'put', url: 'api/ldap/a', data: { host: 'dc1', user: 'u', password: 'p', port: '389', baseDN: 'DC=a', sync: true, SSL: 'ldap://' } }],
  ['saveLdapDomain auto', () => ldap.saveLdapDomain('a', { host: 'dc1', user: 'u', password: 'p', port: '389', baseDN: 'DC=a', SSL: 'auto' }), { method: 'put', url: 'api/ldap/a', data: { host: 'dc1', user: 'u', password: 'p', port: '389', baseDN: 'DC=a', sync: true, SSL: 'auto' } }],
  ['saveLdapOUs', () => ldap.saveLdapOUs(D, ['OU=x,DC=a', 'DC=a']), { method: 'post', url: `api/ldap/${DE}`, data: { orgUnits: ['OU=x,DC=a', 'DC=a'] } }],
  // Exchange (inv §4.2)
  ['getExchange', () => exchange.getExchange(), { method: 'get', url: 'api/email' }],
  ['saveExchange', () => exchange.saveExchange({ serverUrl: 'mail.x.com', port: '8443', sslType: '1', groupFilterMode: 'include', groupFilterGroups: ['g#ad.local', 'h'] }), { method: 'post', url: 'api/email', data: { serverUrl: 'mail.x.com', port: '8443', sslType: '1', groupFilterMode: 'include', groupFilterGroups: ['g#ad.local', 'h'] } }],
  ['deleteExchange', () => exchange.deleteExchange(), { method: 'delete', url: 'api/email' }],
  // Security (inv §5.2)
  ['getDeviceApproval', () => security.getDeviceApproval(), { method: 'get', url: 'api/security/deviceApproval' }],
  ['getAuthentication', () => security.getAuthentication(), { method: 'get', url: 'api/security/authentication' }],
  ['getDeviceRules', () => security.getDeviceRules(), { method: 'get', url: 'api/security/deviceRules' }],
  ['saveDeviceApproval', () => security.saveDeviceApproval({ deviceApprovalType: '1', notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 }), { method: 'post', url: 'api/security/deviceApproval', data: { deviceApprovalType: '1', notifierAdmin: 'PUSH@nubo.local', allowdevicereg: 1 } }],
  ['saveDeviceApproval SMS type as a string', () => security.saveDeviceApproval({ deviceApprovalType: 3, notifierAdmin: '', allowdevicereg: 0 }), { method: 'post', url: 'api/security/deviceApproval', data: { deviceApprovalType: '3', notifierAdmin: '', allowdevicereg: 0 } }],
  ['saveAuthentication', () => security.saveAuthentication({ passcodeType: '1', minChars: 8, expirationDays: 0, clientauthtype: 3, secondauthmethod: 2, otptype: 1 }), { method: 'post', url: 'api/security/authentication', data: { passcodeType: '1', minChars: 8, expirationDays: '0', clientauthtype: 3, secondauthmethod: 2, otptype: 1 } }],
  ['saveAdminAuthentication', () => security.saveAdminAuthentication(admin), { method: 'post', url: 'api/security/adminAuthentication', data: { adminSecurityConfig: admin } }],
  ['addDeviceRule', () => security.addDeviceRule({ ruleName: 'r', filterName: 'f' }), { method: 'put', url: 'api/security/deviceRules', data: { ruleName: 'r', filterName: 'f' } }],
  ['updateDeviceRule', () => security.updateDeviceRule(5, 'f'), { method: 'post', url: 'api/security/deviceRules', data: { ruleid: 5, filterName: 'f' } }],
  ['deleteDeviceRule (JSON body)', () => security.deleteDeviceRule({ ruleId: 5, ruleName: 'r', filterName: 'f' }), { method: 'delete', url: 'api/security/deviceRules', data: { ruleid: 5, ruleName: 'r', filterName: 'f' } }],
  // Reports (inv §6.2)
  ['getReport no range', () => reports.getReport('3'), { method: 'get', url: 'api/reports/3', params: undefined }],
  ['getReport range', () => reports.getReport('5', { from: '2026-11-13', to: '2026-12-13' }), { method: 'get', url: 'api/reports/5', params: { from: '2026-11-13', to: '2026-12-13' } }],
  ['getReport encodes the code', () => reports.getReport('a/b'), { method: 'get', url: 'api/reports/a%2Fb' }],
  // Events (inv §7A)
  ['queryEvents minimal', () => events.queryEvents(evq), { method: 'post', url: 'api/events', data: evq }],
  ['queryEvents filters', () => events.queryEvents({ ...evq, eventtype: [28, 29], level: ['warn', 'err'], category: ['SECURITY'], email: ['a@x.com'], text: '  boom ' }), { method: 'post', url: 'api/events', data: { ...evq, eventtype: [28, 29], level: ['warn', 'err'], category: ['SECURITY'], email: ['a@x.com'], text: 'boom' } }],
  ['queryEvents drops empty filters', () => events.queryEvents({ ...evq, eventtype: [], level: [], category: [], email: [], text: '   ' }), { method: 'post', url: 'api/events', data: evq }],
  ['queryEvents Date bounds as ISO', () => events.queryEvents({ ...evq, s: new Date('2026-12-12T10:00:00Z'), e: new Date('2026-12-13T10:00:00Z') }), { method: 'post', url: 'api/events', data: evq }],
  // Versions (inv §7D)
  ['getVersions', () => versions.getVersions(), { method: 'get', url: 'api/system/versions' }],
  // Logs (inv §7B, §7C; Profile's getLogs kept)
  ['getLogs (Profile)', () => logs.getLogs({ u: 'a@x', mtype: 'important', limit: 200, s: 1 }), { method: 'get', url: 'api/logs', params: { u: 'a@x', mtype: 'important', limit: 200, s: 1 } }],
  ['querySyslog', () => logs.querySyslog({ s: 1700000000, offset: 10, limit: 10, sortBy: ['Time', 'LogLevel'], sortDesc: [true, false], search: 'err', level: 4, comp: 'gateway', serverName: 'srv1' }), { method: 'post', url: 'api/logs', data: { s: 1700000000, offset: 10, limit: 10, sortBy: ['Time', 'LogLevel'], sortDesc: [true, false], search: 'err', level: 4, comp: 'gateway', serverName: 'srv1' }, timeout: 60000 }],
  ['getLogFilters', () => logs.getLogFilters(), { method: 'get', url: 'api/logs/getFilters' }],
  ['listLogFiles', () => logs.listLogFiles(), { method: 'get', url: 'api/logs/files' }],
]

describe('M3 API modules', () => {
  it.each(cases)('%s', async (_n, call, want) => {
    await call()
    for (const k of Object.keys(want) as (keyof Seen)[]) expect(seen[k]).toEqual(want[k])
    if (want.data === undefined) expect(seen.data).toBeUndefined()
  })

  it('no M3 call except syslog sets a client timeout (long LDAP/Entra/Exchange requests must not be cut)', async () => {
    const calls: (() => Promise<unknown>)[] = [
      () => ldap.saveLdapDomain('a', { host: 'h', user: 'u', password: 'p', port: '389', baseDN: 'b', SSL: 'auto' }),
      () => ldap.getLdapOUs('a'),
      () => entra.saveEntra({ tenantId: 't', clientId: 'c', selectedGroups: [], deltaSync: false, nestedGroups: false, syncAllUsers: false }),
      () => entra.syncEntra(),
      () => exchange.saveExchange({ serverUrl: 's', port: '443', sslType: '0', groupFilterMode: 'all', groupFilterGroups: [] }),
    ]
    for (const c of calls) {
      await c()
      expect(seen.timeout ?? 0).toBe(0)
    }
  })

  it('saveAdminAuthentication sends exactly the 9 known keys, numbers and booleans coerced', async () => {
    const dirty = {
      ...admin, minLength: '10', passwordHistoryMonths: '2', maxLoginAttempts: '5', expireSeconds: '900',
      avoidUserId: 1, noRepeatedChars: '', requiredCharacterTypes: ['uppercase', 3], status: '1', message: 'x', extra: true,
    } as unknown as security.AdminSecurityConfig
    await security.saveAdminAuthentication(dirty)
    expect(seen.data).toEqual({
      adminSecurityConfig: {
        minLength: 10, requiredCharacterTypes: ['uppercase', '3'], avoidUserId: true, noRepeatedChars: false,
        noSequentialChars: true, passwordHistoryMonths: 2, maxLoginAttempts: 5, expireSeconds: 900, oneLoginPerUser: false,
      },
    })
  })

  it('saveAuthentication: passcodeType as a string, empty/nullish expirationDays as "0"', async () => {
    const base = { minChars: 8, clientauthtype: 3, secondauthmethod: 2, otptype: 1 }
    for (const expirationDays of ['', null, undefined]) {
      await security.saveAuthentication({ ...base, passcodeType: 1, expirationDays } as unknown as security.AuthenticationBody)
      expect(seen.data).toMatchObject({ passcodeType: '1', expirationDays: '0' })
    }
    await security.saveAuthentication({ ...base, passcodeType: 0, expirationDays: 30 })
    expect(seen.data).toMatchObject({ passcodeType: '0', expirationDays: '30' })
  })

  it('querySyslog trims sortDesc to sortBy and pads it with false', async () => {
    await logs.querySyslog({ s: 1, offset: 0, limit: 10, sortBy: ['Time'], sortDesc: [true, false, true] })
    expect(seen.data).toMatchObject({ sortBy: ['Time'], sortDesc: [true] })
    await logs.querySyslog({ s: 1, offset: 0, limit: 10, sortBy: ['Time', 'LogLevel', 'Message'], sortDesc: [true] })
    expect(seen.data).toMatchObject({ sortDesc: [true, false, false] })
  })

  it('saveEntra trims tenantId and clientId', async () => {
    await entra.saveEntra({ tenantId: ' t1 ', clientId: '\tc1\n', selectedGroups: [], deltaSync: false, nestedGroups: false, syncAllUsers: false })
    expect(seen.data).toMatchObject({ tenantId: 't1', clientId: 'c1' })
  })

  it('a hung syslog call ends with a timeout error', async () => {
    mock.reset()
    mock.onPost('api/logs').timeout()
    await expect(logs.querySyslog({ s: 1, offset: 0, limit: 10, sortBy: [], sortDesc: [] })).rejects.toMatchObject({ code: 'ECONNABORTED' })
  })

  it('downloadEntraCa / downloadLogFile GET a blob', async () => {
    let responseType: unknown
    mock.reset()
    mock.onAny().reply((cfg) => {
      seen = { method: cfg.method, url: cfg.url }
      responseType = cfg.responseType
      return [200, new Blob(['x']), { 'content-type': 'application/octet-stream' }]
    })
    expect(await (await entra.downloadEntraCa()).blob.text()).toBe('x')
    expect(seen).toMatchObject({ method: 'get', url: 'api/entra/sso/ca.cer' })
    expect(responseType).toBe('blob')
    await logs.downloadLogFile('gw/a b#1.log')
    expect(seen).toMatchObject({ method: 'get', url: 'api/logs/files/gw%2Fa%20b%231.log' })
  })

  it('exposes the blob download URLs (downloaded through the kit helper)', () => {
    expect(entra.ENTRA_SSO_CA_URL).toBe('api/entra/sso/ca.cer')
    expect(logs.logFileUrl('gw/a b#1.log')).toBe('api/logs/files/gw%2Fa%20b%231.log')
    expect(logs.SYSLOG_TIMEOUT_MS).toBe(60000)
  })
})
