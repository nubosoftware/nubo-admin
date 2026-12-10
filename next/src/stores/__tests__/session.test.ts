import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSessionStore } from '@/stores/session'

const KEYS = [
  'isAuthenticated', 'adminLoginToken', 'mainDomain', 'firstname', 'lastname', 'imageurl', 'email',
  'orgname', 'orgs', 'deviceid', 'deviceName', 'activationkey', 'siteAdmin', 'siteAdminDomain',
  'edition', 'pluginsEnabled', 'productName', 'deviceTypes', 'permissions', 'activePlugins',
]

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

function authed(perms: Record<string, string>) {
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  return s
}

describe('checkPermission', () => {
  it('"@/" rw grants sub paths but "@/" itself only via its own entry', () => {
    const s = authed({ '@/': 'rw' })
    expect(s.checkPermission('/profiles', 'r')).toBe(true)
    expect(s.checkPermission('@/', 'rw')).toBe(true)
  })
  it('"/" r does not grant "@/" rw', () => {
    const s = authed({ '/': 'r' })
    expect(s.checkPermission('@/', 'rw')).toBe(false)
  })
  it('"@/" r takes precedence as root over "/" rw', () => {
    const s = authed({ '@/': 'r', '/': 'rw' })
    expect(s.checkPermission('/apps', 'r')).toBe(false)
  })
  it('"/" rw grants /apps r', () => {
    expect(authed({ '/': 'rw' }).checkPermission('/apps', 'r')).toBe(true)
  })
  it('per-path r grants r, denies w', () => {
    const s = authed({ '/profiles': 'r' })
    expect(s.checkPermission('/profiles', 'r')).toBe(true)
    expect(s.checkPermission('/profiles', 'w')).toBe(false)
  })
  it('not authenticated -> false', () => {
    const s = authed({ '/': 'rw' })
    s.isAuthenticated = false
    expect(s.checkPermission('/apps', 'r')).toBe(false)
  })
})

describe('load', () => {
  it('parses "false" string as false and "true" as true', () => {
    localStorage.setItem('isAuthenticated', 'false')
    const s = useSessionStore()
    s.load()
    expect(s.isAuthenticated).toBe(false)
    localStorage.setItem('isAuthenticated', 'true')
    s.load()
    expect(s.isAuthenticated).toBe(true)
  })
  it('keeps an existing deviceid', () => {
    localStorage.setItem('deviceid', 'abc')
    const s = useSessionStore()
    s.load()
    expect(s.deviceid).toBe('abc')
    expect(localStorage.getItem('deviceid')).toBe('abc')
  })
  it('generates and persists a uuid when missing', () => {
    const s = useSessionStore()
    s.load()
    expect(s.deviceid).toMatch(/^[0-9a-f-]{36}$/)
    expect(localStorage.getItem('deviceid')).toBe(s.deviceid)
    expect(s.deviceName).not.toBe('')
    expect(localStorage.getItem('deviceName')).toBe(s.deviceName)
  })
  it('works when crypto.randomUUID is unavailable (plain http)', () => {
    const orig = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    try {
      const s = useSessionStore()
      s.load()
      expect(s.deviceid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: orig, configurable: true })
    }
  })
  it('survives corrupt JSON', () => {
    localStorage.setItem('permissions', '{bad')
    localStorage.setItem('orgs', 'x')
    localStorage.setItem('deviceTypes', '[')
    localStorage.setItem('activePlugins', '{')
    const s = useSessionStore()
    s.load()
    expect(s.permissions).toEqual({})
    expect(s.orgs).toEqual([])
    expect(s.deviceTypes).toEqual([])
    expect(s.activePlugins).toEqual([])
  })
  it('reads old-app string booleans', () => {
    localStorage.setItem('siteAdmin', 'true')
    localStorage.setItem('pluginsEnabled', 'true')
    const s = useSessionStore()
    s.load()
    expect(s.siteAdmin).toBe(true)
    expect(s.pluginsEnabled).toBe(true)
  })
})

describe('commit', () => {
  it('writes exactly the shared keys and round-trips', () => {
    const s = useSessionStore()
    s.load()
    s.isAuthenticated = true
    s.email = 'a@b.c'
    s.pluginsEnabled = true
    s.siteAdmin = true
    s.permissions = { '/': 'rw' }
    s.orgs = [{ maindomain: 'x.com', domainName: 'x.com' }]
    s.deviceTypes = ['mobile']
    s.commit()
    expect(Object.keys({ ...localStorage }).sort()).toEqual([...KEYS].sort())
    expect(localStorage.getItem('pluginsEnabled')).toBe('true')
    expect(localStorage.getItem('isAuthenticated')).toBe('true')
    expect(JSON.parse(localStorage.getItem('permissions')!)).toEqual({ '/': 'rw' })
    setActivePinia(createPinia())
    const t = useSessionStore()
    t.load()
    expect(t.email).toBe('a@b.c')
    expect(t.isAuthenticated).toBe(true)
    expect(t.pluginsEnabled).toBe(true)
    expect(t.orgs).toEqual(s.orgs)
  })
})

describe('logout', () => {
  it('clears session but keeps email and activationkey', () => {
    const s = useSessionStore()
    s.isAuthenticated = true
    s.adminLoginToken = 't'
    s.email = 'a@b.c'
    s.activationkey = 'k'
    s.siteAdmin = true
    s.logout()
    expect(s.isAuthenticated).toBe(false)
    expect(s.adminLoginToken).toBe('')
    expect(s.siteAdmin).toBe(false)
    expect(s.email).toBe('a@b.c')
    expect(s.activationkey).toBe('k')
    expect(localStorage.getItem('isAuthenticated')).toBe('false')
    expect(localStorage.getItem('email')).toBe('a@b.c')
  })
})

describe('setOrgs', () => {
  it('computes domainName', () => {
    const s = useSessionStore()
    s.setOrgs([{ maindomain: 'a.com', orgname: 'A' }, { maindomain: 'b.com' }, { maindomain: 'c.com', orgname: '' }])
    expect(s.orgs.map((o) => o.domainName)).toEqual(['A - a.com', 'b.com', 'c.com'])
  })
})

describe('applyLogin', () => {
  const base = {
    loginToken: 'tok', mainDomain: 'm.com', firstname: 'F', lastname: 'L', imageurl: 'i',
    orgs: [{ maindomain: 'm.com' }], siteAdmin: true, siteAdminDomain: 'sd', permissions: '{"/":"rw"}',
  }
  it('applies defaults', () => {
    const s = useSessionStore()
    s.applyLogin(base, 'e@x.com', 'Control Panel')
    expect(s.isAuthenticated).toBe(true)
    expect(s.edition).toBe('enterprise')
    expect(s.deviceTypes).toEqual(['mobile'])
    expect(s.pluginsEnabled).toBe(false)
    expect(s.productName).toBe('Control Panel')
    expect(s.orgname).toBe('m.com')
    expect(s.activePlugins).toEqual([])
    expect(s.permissions).toEqual({ '/': 'rw' })
    expect(s.isEnterprise).toBe(true)
    expect(s.isMobile).toBe(true)
    expect(s.isDesktop).toBe(false)
    expect(localStorage.getItem('adminLoginToken')).toBe('tok')
  })
  it('uses provided values and falls back on bad permissions', () => {
    const s = useSessionStore()
    s.applyLogin({ ...base, permissions: 'nope', edition: 'basic', deviceTypes: ['desktop'], pluginsEnabled: true, productName: 'P', orgname: 'Org' }, 'e@x.com', 'CP')
    expect(s.permissions).toEqual({})
    expect(s.edition).toBe('basic')
    expect(s.isEnterprise).toBe(false)
    expect(s.isDesktop).toBe(true)
    expect(s.pluginsEnabled).toBe(true)
    expect(s.productName).toBe('P')
    expect(s.orgname).toBe('Org')
    expect(s.displayName).toBe('F L')
  })
})
