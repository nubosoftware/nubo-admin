import type { RouteRecordRaw } from 'vue-router'
import type { NavGroupId } from '@/nav/menu'

declare module 'vue-router' {
  interface RouteMeta {
    group?: NavGroupId
    titleKey?: string
  }
}

const NotMigrated = () => import('@/pages/NotMigrated.vue')

/** Every route of the old admin, same paths and names. Home, Login, the M1 user pages, the M2 workspace/infrastructure pages and the M3 identity/security pages have their own components; the rest render NotMigrated. */
export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'Home', component: () => import('@/pages/dashboard/DashboardPage.vue'), meta: { titleKey: 'Dashboard', group: 'overview' } },
  { path: '/Login', name: 'Login', component: () => import('@/pages/LoginPage.vue'), meta: { titleKey: 'Login' } },
  { path: '/Profiles', name: 'Profiles', component: () => import('@/pages/profiles/ProfilesPage.vue'), meta: { titleKey: 'Profiles', group: 'users' } },
  { path: '/Profile/:id', name: 'ProfileEdit', component: () => import('@/pages/profile/ProfilePage.vue'), meta: { titleKey: 'Profile', group: 'users' } },
  { path: '/Profile/', name: 'Profile', component: () => import('@/pages/profile/ProfilePage.vue'), meta: { titleKey: 'Profile', group: 'users' } },
  { path: '/Groups', name: 'Groups', component: () => import('@/pages/groups/GroupsPage.vue'), meta: { titleKey: 'Groups', group: 'users' } },
  { path: '/Group/:groupName/:adDomain', name: 'GroupAD', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users' } },
  { path: '/Group/:groupName', name: 'GroupName', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users' } },
  { path: '/Group/', name: 'Group', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users' } },
  { path: '/LDAP', name: 'LDAP', component: () => import('@/pages/ldap/LdapPage.vue'), meta: { titleKey: 'Active Directory', group: 'identity' } },
  { path: '/Entra', name: 'Entra', component: () => import('@/pages/entra/EntraPage.vue'), meta: { titleKey: 'Microsoft Entra ID', group: 'identity' } },
  { path: '/LDAP/:addomain', name: 'LDAPDomain', component: () => import('@/pages/ldap/LdapDomainPage.vue'), meta: { titleKey: 'Active Directory', group: 'identity' } },
  { path: '/Admins', name: 'Admins', component: () => import('@/pages/admins/AdminsPage.vue'), meta: { titleKey: 'Administrators', group: 'users' } },
  { path: '/Admin/:email', name: 'Admin', component: () => import('@/pages/admins/AdminPage.vue'), meta: { titleKey: 'Administrators', group: 'users' } },
  { path: '/Apps', name: 'Apps', component: () => import('@/pages/apps/AppsPage.vue'), meta: { titleKey: 'Apps', group: 'workspace' } },
  { path: '/App/:packageName', name: 'App', component: () => import('@/pages/apps/AppPage.vue'), meta: { titleKey: 'Apps', group: 'workspace' } },
  { path: '/EmailSetup', name: 'EmailSetup', component: () => import('@/pages/exchange/ExchangePage.vue'), meta: { titleKey: 'Exchange', group: 'identity' } },
  { path: '/Security', name: 'Security', component: () => import('@/pages/security/SecurityPage.vue'), meta: { titleKey: 'Security', group: 'security' } },
  { path: '/Orgs', name: 'Orgs', component: () => import('@/pages/orgs/OrgsPage.vue'), meta: { titleKey: 'Organizations', group: 'infrastructure' } },
  { path: '/Org/:domain', name: 'OrgDomain', component: () => import('@/pages/orgs/OrgPage.vue'), meta: { titleKey: 'Organization', group: 'infrastructure' } },
  { path: '/Org/', name: 'Org', component: () => import('@/pages/orgs/OrgPage.vue'), meta: { titleKey: 'Organization', group: 'infrastructure' } },
  { path: '/Report/:reportCode', name: 'Report', component: () => import('@/pages/reports/ReportPage.vue'), meta: { titleKey: 'Reports', group: 'security' } },
  { path: '/Reports', name: 'Reports', component: () => import('@/pages/reports/ReportsPage.vue'), meta: { titleKey: 'Reports', group: 'security' } },
  { path: '/Platforms', name: 'Platforms', component: () => import('@/pages/platforms/PlatformsPage.vue'), meta: { titleKey: 'Platforms', group: 'infrastructure' } },
  { path: '/Platform/:platID', name: 'Platform', component: () => import('@/pages/platforms/PlatformPage.vue'), meta: { titleKey: 'Platforms', group: 'infrastructure' } },
  { path: '/Logs', name: 'Logs', component: () => import('@/pages/logs/LogsPage.vue'), meta: { titleKey: 'Logs', group: 'security' } },
  { path: '/Telephony', name: 'Telephony', component: () => import('@/pages/telephony/TelephonyPage.vue'), meta: { titleKey: 'Telephony', group: 'workspace' } },
  { path: '/Message', name: 'Message', component: NotMigrated, meta: { titleKey: 'Message' } },
  { path: '/Recordings', name: 'Recordings', component: () => import('@/pages/recordings/RecordingsPage.vue'), meta: { titleKey: 'Recordings', group: 'workspace' } },
  { path: '/Firewalls', name: 'Firewalls', component: () => import('@/pages/firewalls/FirewallsPage.vue'), meta: { titleKey: 'Firewalls', group: 'infrastructure' } },
  { path: '/Firewall/:firewall_id', name: 'Firewall', component: () => import('@/pages/firewalls/FirewallPage.vue'), meta: { titleKey: 'Firewalls', group: 'infrastructure' } },
  { path: '/Plugins', name: 'Plugins', component: NotMigrated, meta: { titleKey: 'Plugins', group: 'infrastructure' } },
  { path: '/Plugin/:id', name: 'Plugin', component: NotMigrated, meta: { titleKey: 'Plugins', group: 'infrastructure' } },
  { path: '/SessionMonitor', name: 'SessionMonitor', component: NotMigrated, meta: { titleKey: 'Session Monitor', group: 'overview' } },
  { path: '/SessionView/:id', name: 'SessionView', component: NotMigrated, meta: { titleKey: 'Session Monitor', group: 'overview' } },
  { path: '/AIUsage', name: 'AIUsage', component: NotMigrated, meta: { titleKey: 'AI Usage', group: 'overview' } },
  { path: '/About', name: 'About', component: NotMigrated, meta: { titleKey: 'About' } },
]
