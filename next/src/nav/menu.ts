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

/** Pure port of the old App.vue updatePermissions (plugin menu items arrive in M5). */
export function buildMenu(s: SessionLike, o: MenuOptions): NavGroup[] {
  if (!s.isAuthenticated) return []
  const on = (key: string) => !o.disabled.includes(key)
  const siteAdmin = s.checkPermission('@/', 'rw')
  const orgAdmin = s.checkPermission('/', 'rw')
  const found: { group: NavGroupId; item: NavItem }[] = []
  const add = (group: NavGroupId, key: string, titleKey: string, icon: Component, to: string) =>
    found.push({ group, item: { key, titleKey, icon, to } })

  add('overview', 'Dashboard', 'Dashboard', LayoutDashboard, '/')
  if (siteAdmin && s.activePlugins.includes('session-monitor')) {
    if (on('SessionMonitor')) add('overview', 'SessionMonitor', 'Session Monitor', Activity, '/SessionMonitor')
    if (on('AIUsage')) add('overview', 'AIUsage', 'AI Usage', Sparkles, '/AIUsage')
  }
  if (siteAdmin && on('Organizations')) {
    add('infrastructure', 'Organizations', 'Organizations', Building2, '/Orgs')
  } else if (orgAdmin && on('Organizations')) {
    add('infrastructure', 'Organizations', 'Organization', Building2, '/Org/' + s.mainDomain)
  }
  if (s.checkPermission('/profiles', 'r') && on('Profiles')) add('users', 'Profiles', 'Profiles', Users, '/Profiles')
  if (s.checkPermission('/groups', 'r') && on('Groups')) add('users', 'Groups', 'Groups', UsersRound, '/Groups')
  if (s.checkPermission('/apps', 'r') && on('Apps')) add('workspace', 'Apps', 'Apps', LayoutGrid, '/Apps')
  if (s.isEnterprise && s.checkPermission('/profiles', 'r') && on('Telephony')) {
    add('workspace', 'Telephony', 'Telephony', Phone, '/Telephony')
  }
  if (siteAdmin && on('Platforms')) add('infrastructure', 'Platforms', 'Platforms', Server, '/Platforms')
  if (s.pluginsEnabled && siteAdmin && on('Plugins')) add('infrastructure', 'Plugins', 'Plugins', Puzzle, '/Plugins')
  if (orgAdmin) {
    if (on('Logs')) add('security', 'Logs', 'Logs', ScrollText, '/Logs')
    if (on('Recordings')) add('workspace', 'Recordings', 'Recordings', CircleDot, '/Recordings')
    if (s.isEnterprise && on('Firewalls')) add('infrastructure', 'Firewalls', 'Firewalls', Flame, '/Firewalls')
    if (s.isEnterprise) {
      if (on('EmailSetup')) add('identity', 'EmailSetup', 'Exchange', Mail, '/EmailSetup')
      if (on('Entra')) add('identity', 'Entra', 'Microsoft Entra ID', Cloud, '/Entra')
      if (on('LDAP') && o.showActiveDirectory !== false) add('identity', 'LDAP', 'Active Directory', Network, '/LDAP')
    }
    if (on('Admins')) add('users', 'Admins', 'Administrators', UserCog, '/Admins')
    if (on('Security')) add('security', 'Security', 'Security', ShieldCheck, '/Security')
  }
  if (s.isEnterprise && s.checkPermission('/reports', 'r') && on('Reports')) {
    add('security', 'Reports', 'Reports', FileChartColumn, '/Reports')
  }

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
