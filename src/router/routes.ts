import type { RouteRecordRaw } from 'vue-router'
import type { NavGroupId } from '@/nav/menu'

/** A parameter of a chat-navigable route: `name` = the route's path param key (positional order). */
export interface ChatRouteParam {
  name: string
  description: string
}

/** Entry of the chat route catalogue (`nav/chatRoutes.ts`); `description` is what the model reads. */
export interface ChatRouteMeta {
  description: string
  params?: ChatRouteParam[]
}

declare module 'vue-router' {
  interface RouteMeta {
    group?: NavGroupId
    titleKey?: string
    /** Present = the AI assistant may open this route (filtered by the menu's permission predicates). */
    chat?: ChatRouteMeta
    /** Plugin routes (API v2): the plugin id, set by the loader. */
    pluginId?: string
    /** Plugin routes: permission the page needs, `[path, mode]` as `session.checkPermission` (checked by PluginGate). */
    permission?: [string, 'r' | 'w' | 'rw']
    /** Plugin routes: site administrators (`@/ rw`) only. */
    siteAdmin?: boolean
  }
}

/** The placeholder component of routes not migrated yet (exported so the chat catalogue can leave them out). */
export const NotMigrated = () => import('@/pages/NotMigrated.vue')

/** Every route of the old admin, same paths and names. Home, Login, the M1 user pages, the M2 workspace/infrastructure pages, the M3 identity/security pages and the M4 plugin pages (Session Monitor, Session View, AI Usage) have their own components; the rest render NotMigrated. `meta.chat` = the AI assistant's route catalogue (descriptions as the old ChatbotSidebar, inv §4.4). */
export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'Home', component: () => import('@/pages/dashboard/DashboardPage.vue'), meta: { titleKey: 'Dashboard', group: 'overview', chat: { description: 'Dashboard and home page' } } },
  { path: '/Login', name: 'Login', component: () => import('@/pages/LoginPage.vue'), meta: { titleKey: 'Login' } },
  { path: '/Profiles', name: 'Profiles', component: () => import('@/pages/profiles/ProfilesPage.vue'), meta: { titleKey: 'Profiles', group: 'users', chat: { description: 'List users and view their profiles' } } },
  { path: '/Profile/:id', name: 'ProfileEdit', component: () => import('@/pages/profile/ProfilePage.vue'), meta: { titleKey: 'Profile', group: 'users', chat: { description: 'View and edit the profile of a user', params: [{ name: 'id', description: 'The ID of the user to view/edit' }] } } },
  { path: '/Profile/', name: 'Profile', component: () => import('@/pages/profile/ProfilePage.vue'), meta: { titleKey: 'Profile', group: 'users', chat: { description: 'Create a new user profile' } } },
  { path: '/Groups', name: 'Groups', component: () => import('@/pages/groups/GroupsPage.vue'), meta: { titleKey: 'Groups', group: 'users', chat: { description: 'List and manage user groups' } } },
  { path: '/Group/:groupName/:adDomain', name: 'GroupAD', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users', chat: { description: 'View and edit a specific group with Active Directory domain', params: [{ name: 'groupName', description: 'The group name' }, { name: 'adDomain', description: 'The Active Directory domain of the group' }] } } },
  { path: '/Group/:groupName', name: 'GroupName', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users', chat: { description: 'View and edit a specific group', params: [{ name: 'groupName', description: 'The group name' }] } } },
  { path: '/Group/', name: 'Group', component: () => import('@/pages/groups/GroupPage.vue'), meta: { titleKey: 'Group', group: 'users', chat: { description: 'Create a new group' } } },
  { path: '/LDAP', name: 'LDAP', component: () => import('@/pages/ldap/LdapPage.vue'), meta: { titleKey: 'Active Directory', group: 'identity', chat: { description: 'LDAP configuration and management' } } },
  { path: '/Entra', name: 'Entra', component: () => import('@/pages/entra/EntraPage.vue'), meta: { titleKey: 'Microsoft Entra ID', group: 'identity', chat: { description: 'Microsoft Entra ID configuration and synchronization' } } },
  { path: '/LDAP/:addomain', name: 'LDAPDomain', component: () => import('@/pages/ldap/LdapDomainPage.vue'), meta: { titleKey: 'Active Directory', group: 'identity', chat: { description: 'Manage specific LDAP domain settings', params: [{ name: 'addomain', description: 'The LDAP (Active Directory) domain' }] } } },
  { path: '/Admins', name: 'Admins', component: () => import('@/pages/admins/AdminsPage.vue'), meta: { titleKey: 'Administrators', group: 'users', chat: { description: 'List and manage system administrators' } } },
  { path: '/Admin/:email', name: 'Admin', component: () => import('@/pages/admins/AdminPage.vue'), meta: { titleKey: 'Administrators', group: 'users', chat: { description: 'View and edit administrator details', params: [{ name: 'email', description: 'The e-mail of the administrator' }] } } },
  { path: '/Apps', name: 'Apps', component: () => import('@/pages/apps/AppsPage.vue'), meta: { titleKey: 'Apps', group: 'workspace', chat: { description: 'List installed applications' } } },
  { path: '/App/:packageName', name: 'App', component: () => import('@/pages/apps/AppPage.vue'), meta: { titleKey: 'Apps', group: 'workspace', chat: { description: 'View details about a specific application', params: [{ name: 'packageName', description: 'The package name of the application' }] } } },
  { path: '/EmailSetup', name: 'EmailSetup', component: () => import('@/pages/exchange/ExchangePage.vue'), meta: { titleKey: 'Exchange', group: 'identity', chat: { description: 'Configure email settings' } } },
  { path: '/Security', name: 'Security', component: () => import('@/pages/security/SecurityPage.vue'), meta: { titleKey: 'Security', group: 'security', chat: { description: 'Security settings and configuration' } } },
  { path: '/Orgs', name: 'Orgs', component: () => import('@/pages/orgs/OrgsPage.vue'), meta: { titleKey: 'Organizations', group: 'infrastructure', chat: { description: 'List and manage organizations' } } },
  { path: '/Org/:domain', name: 'OrgDomain', component: () => import('@/pages/orgs/OrgPage.vue'), meta: { titleKey: 'Organization', group: 'infrastructure', chat: { description: 'View and edit organization details', params: [{ name: 'domain', description: 'The domain of the organization' }] } } },
  { path: '/Org/', name: 'Org', component: () => import('@/pages/orgs/OrgPage.vue'), meta: { titleKey: 'Organization', group: 'infrastructure', chat: { description: 'Create a new organization' } } },
  { path: '/Report/:reportCode', name: 'Report', component: () => import('@/pages/reports/ReportPage.vue'), meta: { titleKey: 'Reports', group: 'security', chat: { description: 'View a specific report', params: [{ name: 'reportCode', description: 'The code of the report' }] } } },
  { path: '/Reports', name: 'Reports', component: () => import('@/pages/reports/ReportsPage.vue'), meta: { titleKey: 'Reports', group: 'security', chat: { description: 'View system reports' } } },
  { path: '/Platforms', name: 'Platforms', component: () => import('@/pages/platforms/PlatformsPage.vue'), meta: { titleKey: 'Platforms', group: 'infrastructure', chat: { description: 'List and manage device platforms' } } },
  { path: '/Platform/:platID', name: 'Platform', component: () => import('@/pages/platforms/PlatformPage.vue'), meta: { titleKey: 'Platforms', group: 'infrastructure', chat: { description: 'View and edit platform details', params: [{ name: 'platID', description: 'The ID of the platform' }] } } },
  { path: '/Logs', name: 'Logs', component: () => import('@/pages/logs/LogsPage.vue'), meta: { titleKey: 'Logs', group: 'security', chat: { description: 'View system logs' } } },
  { path: '/Telephony', name: 'Telephony', component: () => import('@/pages/telephony/TelephonyPage.vue'), meta: { titleKey: 'Telephony', group: 'workspace', chat: { description: 'Telephony settings and configuration' } } },
  { path: '/Message', name: 'Message', component: NotMigrated, meta: { titleKey: 'Message' } },
  { path: '/Recordings', name: 'Recordings', component: () => import('@/pages/recordings/RecordingsPage.vue'), meta: { titleKey: 'Recordings', group: 'workspace', chat: { description: 'View call recordings' } } },
  { path: '/Firewalls', name: 'Firewalls', component: () => import('@/pages/firewalls/FirewallsPage.vue'), meta: { titleKey: 'Firewalls', group: 'infrastructure', chat: { description: 'List and manage firewalls' } } },
  { path: '/Firewall/:firewall_id', name: 'Firewall', component: () => import('@/pages/firewalls/FirewallPage.vue'), meta: { titleKey: 'Firewalls', group: 'infrastructure', chat: { description: 'View and edit firewall details', params: [{ name: 'firewall_id', description: 'The ID of the firewall' }] } } },
  { path: '/Plugins', name: 'Plugins', component: () => import('@/pages/plugins/PluginsPage.vue'), meta: { titleKey: 'Plugins', group: 'infrastructure', chat: { description: 'List and manage system plugins' } } },
  { path: '/Plugin/:id', name: 'Plugin', component: () => import('@/pages/plugins/PluginPage.vue'), meta: { titleKey: 'Plugins', group: 'infrastructure', chat: { description: 'View and edit plugin details', params: [{ name: 'id', description: 'The ID of the plugin' }] } } },
  { path: '/SessionMonitor', name: 'SessionMonitor', component: () => import('@/pages/sessionMonitor/SessionMonitorPage.vue'), meta: { titleKey: 'Session Monitor', group: 'overview', chat: { description: 'Monitor past sessions. Browse and analyze past sessions.' } } },
  { path: '/SessionView/:id', name: 'SessionView', component: () => import('@/pages/sessionMonitor/SessionViewPage.vue'), meta: { titleKey: 'Session Monitor', group: 'overview', chat: { description: 'View details about a specific monitor session', params: [{ name: 'id', description: 'The ID of the monitored session' }] } } },
  { path: '/AIUsage', name: 'AIUsage', component: () => import('@/pages/aiUsage/AiUsagePage.vue'), meta: { titleKey: 'AI Usage', group: 'overview', chat: { description: 'Monitor AI usage: AI usage sessions, policy violations, prompt analysis, sensitive data exposures, the AI service registry and settings' } } },
  { path: '/About', name: 'About', component: NotMigrated, meta: { titleKey: 'About' } },
]
