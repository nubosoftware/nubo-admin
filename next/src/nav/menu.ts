import type { Component } from 'vue'
import {
  Activity, Building2, Cloud, CircleDot, FileChartColumn, Flame, LayoutDashboard, LayoutGrid, Mail, Network,
  Phone, Puzzle, ScrollText, Server, ShieldCheck, Sparkles, UserCog, Users, UsersRound,
} from 'lucide-vue-next'

export type NavGroupId = 'overview' | 'users' | 'workspace' | 'infrastructure' | 'identity' | 'security' | 'plugins'

export interface NavItem {
  key: string
  titleKey: string
  icon: Component
  to: string
}

export interface NavGroup {
  id: NavGroupId
  titleKey: string
  items: NavItem[]
}

/** The minimal slice of the session store that the menu reads. */
export interface SessionLike {
  isAuthenticated: boolean
  mainDomain: string
  activePlugins: string[]
  pluginsEnabled: boolean
  isEnterprise: boolean
  checkPermission: (perm: string, access: 'r' | 'w' | 'rw') => boolean
}

export interface MenuOptions {
  disabled: string[]
  showActiveDirectory: boolean | null
}

export const GROUP_TITLES: Record<NavGroupId, string> = {
  overview: 'Overview',
  users: 'Users & access',
  workspace: 'Workspace',
  infrastructure: 'Infrastructure',
  identity: 'Identity',
  security: 'Security & audit',
  plugins: 'Plugins',
}

const GROUP_ORDER: NavGroupId[] = ['overview', 'users', 'workspace', 'infrastructure', 'identity', 'security', 'plugins']

/**
 * Who may open what: the old App.vue updatePermissions predicates, keyed by menu item (plus the route-only keys `Orgs`
 * = the site admin's organization list and `OrgDomain` = one organization's page, for the org admin's own). Shared by
 * `buildMenu` and the chat route catalogue (`nav/chatRoutes.ts`).
 */
export function menuVisibility(s: SessionLike, o: MenuOptions): Record<string, boolean> {
  if (!s.isAuthenticated) return {}
  const on = (key: string) => !o.disabled.includes(key)
  const siteAdmin = s.checkPermission('@/', 'rw')
  const orgAdmin = s.checkPermission('/', 'rw')
  const monitor = siteAdmin && s.activePlugins.includes('session-monitor')
  return {
    Dashboard: true,
    SessionMonitor: monitor && on('SessionMonitor'),
    AIUsage: monitor && on('AIUsage'),
    Orgs: siteAdmin && on('Organizations'),
    OrgDomain: (siteAdmin || orgAdmin) && on('Organizations'),
    Profiles: s.checkPermission('/profiles', 'r') && on('Profiles'),
    Groups: s.checkPermission('/groups', 'r') && on('Groups'),
    Apps: s.checkPermission('/apps', 'r') && on('Apps'),
    Telephony: s.isEnterprise && s.checkPermission('/profiles', 'r') && on('Telephony'),
    Platforms: siteAdmin && on('Platforms'),
    Plugins: s.pluginsEnabled && siteAdmin && on('Plugins'),
    Logs: orgAdmin && on('Logs'),
    Recordings: orgAdmin && on('Recordings'),
    Firewalls: orgAdmin && s.isEnterprise && on('Firewalls'),
    EmailSetup: orgAdmin && s.isEnterprise && on('EmailSetup'),
    Entra: orgAdmin && s.isEnterprise && on('Entra'),
    LDAP: orgAdmin && s.isEnterprise && on('LDAP') && o.showActiveDirectory !== false,
    Admins: orgAdmin && on('Admins'),
    Security: orgAdmin && on('Security'),
    Reports: s.isEnterprise && s.checkPermission('/reports', 'r') && on('Reports'),
  }
}

/** Pure port of the old App.vue updatePermissions (plugin menu items arrive in M5). */
export function buildMenu(s: SessionLike, o: MenuOptions): NavGroup[] {
  if (!s.isAuthenticated) return []
  const v = menuVisibility(s, o)
  const found: { group: NavGroupId; item: NavItem }[] = []
  const add = (group: NavGroupId, key: string, titleKey: string, icon: Component, to: string) =>
    found.push({ group, item: { key, titleKey, icon, to } })

  add('overview', 'Dashboard', 'Dashboard', LayoutDashboard, '/')
  if (v.SessionMonitor) add('overview', 'SessionMonitor', 'Session Monitor', Activity, '/SessionMonitor')
  if (v.AIUsage) add('overview', 'AIUsage', 'AI Usage', Sparkles, '/AIUsage')
  if (v.Orgs) {
    add('infrastructure', 'Organizations', 'Organizations', Building2, '/Orgs')
  } else if (v.OrgDomain) {
    add('infrastructure', 'Organizations', 'Organization', Building2, '/Org/' + s.mainDomain)
  }
  if (v.Profiles) add('users', 'Profiles', 'Profiles', Users, '/Profiles')
  if (v.Groups) add('users', 'Groups', 'Groups', UsersRound, '/Groups')
  if (v.Apps) add('workspace', 'Apps', 'Apps', LayoutGrid, '/Apps')
  if (v.Telephony) add('workspace', 'Telephony', 'Telephony', Phone, '/Telephony')
  if (v.Platforms) add('infrastructure', 'Platforms', 'Platforms', Server, '/Platforms')
  if (v.Plugins) add('infrastructure', 'Plugins', 'Plugins', Puzzle, '/Plugins')
  if (v.Logs) add('security', 'Logs', 'Logs', ScrollText, '/Logs')
  if (v.Recordings) add('workspace', 'Recordings', 'Recordings', CircleDot, '/Recordings')
  if (v.Firewalls) add('infrastructure', 'Firewalls', 'Firewalls', Flame, '/Firewalls')
  if (v.EmailSetup) add('identity', 'EmailSetup', 'Exchange', Mail, '/EmailSetup')
  if (v.Entra) add('identity', 'Entra', 'Microsoft Entra ID', Cloud, '/Entra')
  if (v.LDAP) add('identity', 'LDAP', 'Active Directory', Network, '/LDAP')
  if (v.Admins) add('users', 'Admins', 'Administrators', UserCog, '/Admins')
  if (v.Security) add('security', 'Security', 'Security', ShieldCheck, '/Security')
  if (v.Reports) add('security', 'Reports', 'Reports', FileChartColumn, '/Reports')

  // Order inside a group follows the spec (§6.2), not the old flat order.
  const order: Record<string, string[]> = {
    overview: ['Dashboard', 'SessionMonitor', 'AIUsage'],
    users: ['Profiles', 'Groups', 'Admins'],
    workspace: ['Apps', 'Telephony', 'Recordings'],
    infrastructure: ['Organizations', 'Platforms', 'Plugins', 'Firewalls'],
    identity: ['Entra', 'LDAP', 'EmailSetup'],
    security: ['Security', 'Logs', 'Reports'],
  }
  return GROUP_ORDER.map((id) => ({
    id,
    titleKey: GROUP_TITLES[id],
    items: found
      .filter((f) => f.group === id)
      .map((f) => f.item)
      .sort((a, b) => (order[id] ?? []).indexOf(a.key) - (order[id] ?? []).indexOf(b.key)),
  })).filter((g) => g.items.length > 0)
}
