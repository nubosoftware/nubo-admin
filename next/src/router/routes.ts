import type { RouteRecordRaw } from 'vue-router'
import type { NavGroupId } from '@/nav/menu'

declare module 'vue-router' {
  interface RouteMeta {
    group?: NavGroupId
    titleKey?: string
  }
}

const NotMigrated = () => import('@/pages/NotMigrated.vue')

/** Every route of the old admin, same paths and names. Only Home and Login are migrated in M0. */
export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'Home', component: () => import('@/pages/DashboardPlaceholder.vue'), meta: { titleKey: 'Dashboard', group: 'overview' } },
  { path: '/Login', name: 'Login', component: () => import('@/pages/LoginPlaceholder.vue'), meta: { titleKey: 'Login' } },
  { path: '/Profiles', name: 'Profiles', component: NotMigrated, meta: { titleKey: 'Profiles', group: 'users' } },
  { path: '/Profile/:id', name: 'ProfileEdit', component: NotMigrated, meta: { titleKey: 'Profile', group: 'users' } },
  { path: '/Profile/', name: 'Profile', component: NotMigrated, meta: { titleKey: 'Profile', group: 'users' } },
  { path: '/Groups', name: 'Groups', component: NotMigrated, meta: { titleKey: 'Groups', group: 'users' } },
  { path: '/Group/:groupName/:adDomain', name: 'GroupAD', component: NotMigrated, meta: { titleKey: 'Group', group: 'users' } },
  { path: '/Group/:groupName', name: 'GroupName', component: NotMigrated, meta: { titleKey: 'Group', group: 'users' } },
  { path: '/Group/', name: 'Group', component: NotMigrated, meta: { titleKey: 'Group', group: 'users' } },
  { path: '/LDAP', name: 'LDAP', component: NotMigrated, meta: { titleKey: 'Active Directory', group: 'identity' } },
  { path: '/Entra', name: 'Entra', component: NotMigrated, meta: { titleKey: 'Microsoft Entra ID', group: 'identity' } },
  { path: '/LDAP/:addomain', name: 'LDAPDomain', component: NotMigrated, meta: { titleKey: 'Active Directory', group: 'identity' } },
  { path: '/Admins', name: 'Admins', component: NotMigrated, meta: { titleKey: 'Administrators', group: 'users' } },
  { path: '/Admin/:email', name: 'Admin', component: NotMigrated, meta: { titleKey: 'Administrators', group: 'users' } },
  { path: '/Apps', name: 'Apps', component: NotMigrated, meta: { titleKey: 'Apps', group: 'workspace' } },
  { path: '/App/:packageName', name: 'App', component: NotMigrated, meta: { titleKey: 'Apps', group: 'workspace' } },
  { path: '/EmailSetup', name: 'EmailSetup', component: NotMigrated, meta: { titleKey: 'Exchange', group: 'identity' } },
  { path: '/Security', name: 'Security', component: NotMigrated, meta: { titleKey: 'Security', group: 'security' } },
  { path: '/Orgs', name: 'Orgs', component: NotMigrated, meta: { titleKey: 'Organizations', group: 'infrastructure' } },
  { path: '/Org/:domain', name: 'OrgDomain', component: NotMigrated, meta: { titleKey: 'Organization', group: 'infrastructure' } },
  { path: '/Org/', name: 'Org', component: NotMigrated, meta: { titleKey: 'Organization', group: 'infrastructure' } },
  { path: '/Report/:reportCode', name: 'Report', component: NotMigrated, meta: { titleKey: 'Reports', group: 'security' } },
  { path: '/Reports', name: 'Reports', component: NotMigrated, meta: { titleKey: 'Reports', group: 'security' } },
  { path: '/Platforms', name: 'Platforms', component: NotMigrated, meta: { titleKey: 'Platforms', group: 'infrastructure' } },
  { path: '/Platform/:platID', name: 'Platform', component: NotMigrated, meta: { titleKey: 'Platforms', group: 'infrastructure' } },
  { path: '/Logs', name: 'Logs', component: NotMigrated, meta: { titleKey: 'Logs', group: 'security' } },
  { path: '/Telephony', name: 'Telephony', component: NotMigrated, meta: { titleKey: 'Telephony', group: 'workspace' } },
  { path: '/Message', name: 'Message', component: NotMigrated, meta: { titleKey: 'Message' } },
  { path: '/Recordings', name: 'Recordings', component: NotMigrated, meta: { titleKey: 'Recordings', group: 'workspace' } },
  { path: '/Firewalls', name: 'Firewalls', component: NotMigrated, meta: { titleKey: 'Firewalls', group: 'infrastructure' } },
  { path: '/Firewall/:firewall_id', name: 'Firewall', component: NotMigrated, meta: { titleKey: 'Firewalls', group: 'infrastructure' } },
  { path: '/Plugins', name: 'Plugins', component: NotMigrated, meta: { titleKey: 'Plugins', group: 'infrastructure' } },
  { path: '/Plugin/:id', name: 'Plugin', component: NotMigrated, meta: { titleKey: 'Plugins', group: 'infrastructure' } },
  { path: '/SessionMonitor', name: 'SessionMonitor', component: NotMigrated, meta: { titleKey: 'Session Monitor', group: 'overview' } },
  { path: '/SessionView/:id', name: 'SessionView', component: NotMigrated, meta: { titleKey: 'Session Monitor', group: 'overview' } },
  { path: '/AIUsage', name: 'AIUsage', component: NotMigrated, meta: { titleKey: 'AI Usage', group: 'overview' } },
  { path: '/About', name: 'About', component: NotMigrated, meta: { titleKey: 'About' } },
]
