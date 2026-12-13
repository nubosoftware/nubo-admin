import { describe, expect, it } from 'vitest'
import { NotMigrated, routes } from '@/router/routes'
import { buildMenu, type SessionLike } from '@/nav/menu'
import { buildChatRoutes, CHAT_ROUTE_PERMISSION, resolveChatNavigation, type ChatRoute } from '@/nav/chatRoutes'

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
const full = session({ perms: { '@/': 'rw' }, isEnterprise: true, pluginsEnabled: true, activePlugins: ['session-monitor'] })
const names = (r: ChatRoute[]) => r.map((x) => x.name)

describe('route meta.chat', () => {
  it('descriptions of the old catalogue are kept verbatim (inv §4.4)', () => {
    const d = Object.fromEntries(routes.filter((r) => r.meta?.chat).map((r) => [r.name, r.meta!.chat!.description]))
    expect(d).toMatchObject({
      Home: 'Dashboard and home page',
      SessionView: 'View details about a specific monitor session',
      Profiles: 'List users and view their profiles',
      ProfileEdit: 'View and edit the profile of a user',
      Profile: 'Create a new user profile',
      Apps: 'List installed applications',
      App: 'View details about a specific application',
      Groups: 'List and manage user groups',
      GroupName: 'View and edit a specific group',
      GroupAD: 'View and edit a specific group with Active Directory domain',
      LDAP: 'LDAP configuration and management',
      LDAPDomain: 'Manage specific LDAP domain settings',
      Admins: 'List and manage system administrators',
      Admin: 'View and edit administrator details',
      EmailSetup: 'Configure email settings',
      Security: 'Security settings and configuration',
      Orgs: 'List and manage organizations',
      OrgDomain: 'View and edit organization details',
      Reports: 'View system reports',
      Report: 'View a specific report',
      Platforms: 'List and manage device platforms',
      Platform: 'View and edit platform details',
      Logs: 'View system logs',
      Telephony: 'Telephony settings and configuration',
      Recordings: 'View call recordings',
      Firewalls: 'List and manage firewalls',
      Firewall: 'View and edit firewall details',
      Plugins: 'List and manage system plugins',
      Plugin: 'View and edit plugin details',
      SessionMonitor: 'Monitor past sessions. Browse and analyze past sessions.',
    })
    // Added in M4 (ruling 4.7-8): Entra, Org (new org), Group (new group), AIUsage.
    for (const n of ['Entra', 'Org', 'Group', 'AIUsage']) expect(d[n as string]).toBeTruthy()
    expect(Object.keys(d)).toHaveLength(34)
    for (const n of ['Login', 'Message', 'About']) expect(d[n]).toBeUndefined()
  })

  it.each(routes.filter((r) => r.meta?.chat).map((r) => [r.name as string, r] as const))(
    '%s: chat params = the path params in order, and a permission key exists',
    (name, r) => {
      const keys = [...r.path.matchAll(/:([A-Za-z_]+)/g)].map((m) => m[1])
      expect((r.meta!.chat!.params ?? []).map((p) => p.name)).toEqual(keys)
      for (const p of r.meta!.chat!.params ?? []) expect(p.description).toBeTruthy()
      expect(CHAT_ROUTE_PERMISSION[name]).toBeTruthy()
    },
  )
})

describe('buildChatRoutes', () => {
  it('site admin enterprise with the plugin gets all 34 (Plugins / Plugin included since M5)', () => {
    const r = buildChatRoutes(full, opts)
    expect(r).toHaveLength(34)
    expect(names(r)).toContain('Plugins')
    expect(names(r)).toContain('Plugin')
    expect(r.find((x) => x.name === 'GroupAD')).toEqual({
      name: 'GroupAD',
      description: 'View and edit a specific group with Active Directory domain',
      params: [{ name: 'groupName', description: 'The group name' }, { name: 'adDomain', description: 'The Active Directory domain of the group' }],
    })
    expect(r.find((x) => x.name === 'Home')!.params).toEqual([])
  })

  it('not authenticated → empty', () => {
    expect(buildChatRoutes(session({ isAuthenticated: false }), opts)).toEqual([])
  })

  it('every list route in the catalogue matches a menu item (same predicates as buildMenu)', () => {
    const toName: Record<string, string> = {
      '/': 'Home', '/SessionMonitor': 'SessionMonitor', '/AIUsage': 'AIUsage', '/Orgs': 'Orgs', '/Profiles': 'Profiles',
      '/Groups': 'Groups', '/Apps': 'Apps', '/Telephony': 'Telephony', '/Platforms': 'Platforms', '/Plugins': 'Plugins',
      '/Logs': 'Logs', '/Recordings': 'Recordings', '/Firewalls': 'Firewalls', '/EmailSetup': 'EmailSetup',
      '/Entra': 'Entra', '/LDAP': 'LDAP', '/Admins': 'Admins', '/Security': 'Security', '/Reports': 'Reports',
    }
    const sessions = [
      full,
      session({ perms: { '/': 'rw' }, pluginsEnabled: true, activePlugins: ['session-monitor'] }),
      session({ perms: { '/': 'rw' }, isEnterprise: true }),
      session({ perms: { '/profiles': 'r', '/reports': 'r' }, isEnterprise: true }),
      session({ perms: { '/apps': 'r' } }),
      session({ perms: { '@/': 'rw' }, activePlugins: ['session-monitor'] }),
    ]
    const optionSets = [opts, { disabled: ['AIUsage', 'Logs', 'Profiles'], showActiveDirectory: null }, { disabled: [], showActiveDirectory: false }]
    for (const s of sessions) {
      for (const o of optionSets) {
        const menuPaths = buildMenu(s, o).flatMap((g) => g.items.map((i) => i.to)).filter((p) => p in toName)
        const chatLists = names(buildChatRoutes(s, o)).filter((n) => Object.values(toName).includes(n))
        expect(chatLists.sort()).toEqual(menuPaths.map((p) => toName[p]).sort())
      }
    }
  })

  it('org admin: own organization page, no org list / new org, no platforms / plugins / monitor', () => {
    const r = names(buildChatRoutes(session({ perms: { '/': 'rw' }, pluginsEnabled: true, activePlugins: ['session-monitor'] }), opts))
    expect(r).toContain('OrgDomain')
    for (const n of ['Orgs', 'Org', 'Platforms', 'Platform', 'Plugins', 'Plugin', 'SessionMonitor', 'SessionView', 'AIUsage']) {
      expect(r).not.toContain(n)
    }
  })

  it('detail routes follow their list route (Group* with Groups, SessionView with SessionMonitor)', () => {
    const r = names(buildChatRoutes(session({ perms: { '/groups': 'r' } }), opts))
    expect(r).toEqual(expect.arrayContaining(['Groups', 'GroupName', 'GroupAD', 'Group']))
    expect(r).not.toContain('Profiles')
    const off = names(buildChatRoutes({ ...full, activePlugins: [] }, opts))
    expect(off).not.toContain('SessionView')
    expect(off).not.toContain('AIUsage')
  })

  it('NotMigrated routes are left out (and come back once they get a component)', () => {
    const unmigrated = routes.map((r) => (r.name === 'Plugins' || r.name === 'Plugin' ? { ...r, component: NotMigrated } : r))
    const left = buildChatRoutes(full, opts, unmigrated as never)
    expect(names(left)).not.toContain('Plugins')
    expect(names(left)).not.toContain('Plugin')
    expect(resolveChatNavigation('Plugins', left)).toEqual({ error: 'unknown', name: 'Plugins' })
    expect(names(buildChatRoutes(full, opts))).toEqual(expect.arrayContaining(['Plugins', 'Plugin']))
  })

  it('ignores routes without meta.chat or without a permission key', () => {
    const extra = [
      { path: '/X', name: 'X', component: {}, meta: { chat: { description: 'x' } } },
      { path: '/Y', name: 'Y', component: {} },
    ]
    expect(buildChatRoutes(full, opts, extra as never)).toEqual([])
  })
})

describe('resolveChatNavigation', () => {
  const all = buildChatRoutes(full, opts)

  it.each([
    ['plain route', 'Profiles', { name: 'Profiles', params: {} }],
    ['leading slash', '/Logs', { name: 'Logs', params: {} }],
    ['hash path', '#/Logs', { name: 'Logs', params: {} }],
    ['one param', 'App/com.example.app', { name: 'App', params: { packageName: 'com.example.app' } }],
    ['encoded param', 'Admin/a%40b.com', { name: 'Admin', params: { email: 'a@b.com' } }],
    ['bad percent stays raw', 'Admin/100%', { name: 'Admin', params: { email: '100%' } }],
    ['SessionView id', 'SessionView/3f2a-11', { name: 'SessionView', params: { id: '3f2a-11' } }],
    ['trailing slash = no arg', 'Profile/', { name: 'Profile', params: {} }],
    // Old catalogue names that were broken in the old app (inv §4.4 table, rows 1, 4, 9, 10, 12, 18):
    ['old Home', 'Home', { name: 'Home', params: {} }],
    ['Dashboard alias', 'Dashboard', { name: 'Home', params: {} }],
    ['old ProfileEdit', 'ProfileEdit/user@acme.com', { name: 'ProfileEdit', params: { id: 'user@acme.com' } }],
    ['Profile with an arg → ProfileEdit', 'Profile/user@acme.com', { name: 'ProfileEdit', params: { id: 'user@acme.com' } }],
    ['old GroupName', 'GroupName/Sales Team', { name: 'GroupName', params: { groupName: 'Sales Team' } }],
    ['old GroupAD', 'GroupAD/Sales/corp.local', { name: 'GroupAD', params: { groupName: 'Sales', adDomain: 'corp.local' } }],
    ['Group with one arg → GroupName', 'Group/Sales', { name: 'GroupName', params: { groupName: 'Sales' } }],
    ['Group with two args → GroupAD', 'Group/Sales/corp.local', { name: 'GroupAD', params: { groupName: 'Sales', adDomain: 'corp.local' } }],
    ['Group alone → new group', 'Group', { name: 'Group', params: {} }],
    ['GroupName with an encoded slash in the name', 'GroupName/a%2Fb', { name: 'GroupName', params: { groupName: 'a/b' } }],
    ['old LDAPDomain', 'LDAPDomain/corp.local', { name: 'LDAPDomain', params: { addomain: 'corp.local' } }],
    ['LDAP with an arg → LDAPDomain', 'LDAP/corp.local', { name: 'LDAPDomain', params: { addomain: 'corp.local' } }],
    ['old OrgDomain', 'OrgDomain/acme.com', { name: 'OrgDomain', params: { domain: 'acme.com' } }],
    ['Org with an arg → OrgDomain', 'Org/acme.com', { name: 'OrgDomain', params: { domain: 'acme.com' } }],
    ['Org alone → new org', 'Org', { name: 'Org', params: {} }],
    ['new route AIUsage', 'AIUsage', { name: 'AIUsage', params: {} }],
    ['new route Entra', 'Entra', { name: 'Entra', params: {} }],
  ] as const)('%s: %s', (_n, page, want) => {
    expect(resolveChatNavigation(page, all)).toEqual(want)
  })

  it.each([
    ['unknown', 'Nowhere', { error: 'unknown', name: 'Nowhere' }],
    ['case-sensitive', 'profiles', { error: 'unknown', name: 'profiles' }],
    ['empty', '', { error: 'empty', name: '' }],
    ['only a slash', '/', { error: 'empty', name: '' }],
    ['too many args', 'Profiles/x', { error: 'arity', name: 'Profiles' }],
    ['missing arg', 'App', { error: 'arity', name: 'App' }],
    ['three args to Group', 'Group/a/b/c', { error: 'arity', name: 'Group' }],
    ['empty middle arg', 'GroupAD//corp.local', { error: 'arity', name: 'GroupAD' }],
  ] as const)('%s → error', (_n, page, want) => {
    expect(resolveChatNavigation(page, all)).toEqual(want)
  })

  it('a route the admin may not open is unknown', () => {
    const org = buildChatRoutes(session({ perms: { '/': 'rw' } }), opts)
    expect(resolveChatNavigation('Platforms', org)).toEqual({ error: 'unknown', name: 'Platforms' })
    expect(resolveChatNavigation('Org', org)).toEqual({ error: 'arity', name: 'Org' })
    expect(resolveChatNavigation('Org/acme.com', org)).toEqual({ name: 'OrgDomain', params: { domain: 'acme.com' } })
  })

  it('org admin (no @/ rw): OrgDomain only for the own main domain', () => {
    const s = session({ perms: { '/': 'rw' } })
    const org = buildChatRoutes(s, opts)
    expect(resolveChatNavigation('Org/acme.com', org, { session: s })).toEqual({ name: 'OrgDomain', params: { domain: 'acme.com' } })
    expect(resolveChatNavigation('OrgDomain/acme.com', org, { session: s })).toEqual({ name: 'OrgDomain', params: { domain: 'acme.com' } })
    expect(resolveChatNavigation('Org/other.com', org, { session: s })).toEqual({ error: 'unknown', name: 'Org' })
    expect(resolveChatNavigation('OrgDomain/other.com', org, { session: s })).toEqual({ error: 'unknown', name: 'OrgDomain' })
    // other routes are unaffected
    expect(resolveChatNavigation('Profiles', org, { session: s })).toEqual({ name: 'Profiles', params: {} })
  })
  it('site admin: any OrgDomain', () => {
    expect(resolveChatNavigation('Org/other.com', all, { session: full })).toEqual({ name: 'OrgDomain', params: { domain: 'other.com' } })
  })
})
