import { describe, expect, it } from 'vitest'
import { buildMenu, type SessionLike } from '@/nav/menu'

function session(over: Partial<SessionLike> & { perms?: Record<string, string> } = {}): SessionLike {
  const perms = over.perms ?? {}
  const authed = over.isAuthenticated ?? true
  return {
    isAuthenticated: authed,
    mainDomain: 'acme.com',
    activePlugins: [],
    pluginsEnabled: false,
    isEnterprise: false,
    checkPermission: (perm, access) => {
      if (!authed) return false
      const root = perms['@/'] ? perms['@/'] : perms['/']
      if (perm !== '@/' && root === 'rw') return true
      const v = perms[perm]
      return !!v && (v.includes(access) || v === 'rw')
    },
    ...over,
  }
}
const opts = { disabled: [] as string[], showActiveDirectory: null as boolean | null }
const keys = (m: ReturnType<typeof buildMenu>) => m.flatMap((g) => g.items.map((i) => i.key))

describe('buildMenu', () => {
  it('site admin enterprise with session-monitor sees all 19 items in group order', () => {
    const m = buildMenu(
      session({ perms: { '@/': 'rw' }, isEnterprise: true, pluginsEnabled: true, activePlugins: ['session-monitor'] }),
      opts,
    )
    expect(m.map((g) => g.id)).toEqual(['overview', 'users', 'workspace', 'infrastructure', 'identity', 'security'])
    expect(keys(m)).toEqual([
      'Dashboard', 'SessionMonitor', 'AIUsage',
      'Profiles', 'Groups', 'Admins',
      'Apps', 'Telephony', 'Recordings',
      'Organizations', 'Platforms', 'Plugins', 'Firewalls',
      'Entra', 'LDAP', 'EmailSetup',
      'Security', 'Logs', 'Reports',
    ])
    expect(keys(m)).toHaveLength(19)
  })

  it('org admin sees Organization to /Org/<mainDomain>, no Platforms/Plugins/SessionMonitor', () => {
    const m = buildMenu(session({ perms: { '/': 'rw' }, pluginsEnabled: true, activePlugins: ['session-monitor'] }), opts)
    const k = keys(m)
    expect(k).toContain('Organizations')
    const org = m.flatMap((g) => g.items).find((i) => i.key === 'Organizations')!
    expect(org.to).toBe('/Org/acme.com')
    expect(org.titleKey).toBe('Organization')
    expect(k).not.toContain('Platforms')
    expect(k).not.toContain('Plugins')
    expect(k).not.toContain('SessionMonitor')
  })

  it('site admin gets Organizations to /Orgs', () => {
    const m = buildMenu(session({ perms: { '@/': 'rw' } }), opts)
    const org = m.flatMap((g) => g.items).find((i) => i.key === 'Organizations')!
    expect(org.to).toBe('/Orgs')
    expect(org.titleKey).toBe('Organizations')
  })

  it('/profiles r non-enterprise sees Dashboard + Profiles only', () => {
    expect(keys(buildMenu(session({ perms: { '/profiles': 'r' } }), opts))).toEqual(['Dashboard', 'Profiles'])
  })

  it('Telephony needs enterprise and /profiles r', () => {
    expect(keys(buildMenu(session({ perms: { '/profiles': 'r' } }), opts))).not.toContain('Telephony')
    expect(keys(buildMenu(session({ perms: { '/profiles': 'r' }, isEnterprise: true }), opts))).toContain('Telephony')
    expect(keys(buildMenu(session({ perms: {}, isEnterprise: true }), opts))).not.toContain('Telephony')
  })

  it('Plugins needs pluginsEnabled', () => {
    expect(keys(buildMenu(session({ perms: { '@/': 'rw' } }), opts))).not.toContain('Plugins')
    expect(keys(buildMenu(session({ perms: { '@/': 'rw' }, pluginsEnabled: true }), opts))).toContain('Plugins')
  })

  it('SessionMonitor and AIUsage need the session-monitor plugin', () => {
    expect(keys(buildMenu(session({ perms: { '@/': 'rw' } }), opts))).not.toContain('AIUsage')
  })

  it('disabled keys hide items', () => {
    const s = session({ perms: { '@/': 'rw' }, isEnterprise: true, activePlugins: ['session-monitor'] })
    const k = keys(buildMenu(s, { ...opts, disabled: ['Logs', 'AIUsage', 'Organizations'] }))
    expect(k).not.toContain('Logs')
    expect(k).not.toContain('AIUsage')
    expect(k).not.toContain('Organizations')
    expect(k).toContain('SessionMonitor')
  })

  it('showActiveDirectory false hides LDAP, null shows it', () => {
    const s = session({ perms: { '/': 'rw' }, isEnterprise: true })
    expect(keys(buildMenu(s, { ...opts, showActiveDirectory: false }))).not.toContain('LDAP')
    expect(keys(buildMenu(s, { ...opts, showActiveDirectory: null }))).toContain('LDAP')
    expect(keys(buildMenu(s, { ...opts, showActiveDirectory: true }))).toContain('LDAP')
  })

  it('unauthenticated gives an empty menu', () => {
    expect(buildMenu(session({ isAuthenticated: false, perms: { '@/': 'rw' } }), opts)).toEqual([])
  })

  it('every item has an icon and omits empty groups', () => {
    const m = buildMenu(session({ perms: { '/profiles': 'r' } }), opts)
    expect(m.map((g) => g.id)).toEqual(['overview', 'users'])
    for (const g of m) for (const i of g.items) expect(i.icon).toBeTruthy()
  })
})
