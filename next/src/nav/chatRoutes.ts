import type { RouteRecordRaw } from 'vue-router'
import { NotMigrated, routes as appRoutes, type ChatRouteParam } from '@/router/routes'
import { menuVisibility, type MenuOptions, type SessionLike } from './menu'

/** One catalogue entry, as sent to the assistant in the page context (`context.routes`). */
export interface ChatRoute {
  name: string
  description: string
  params: ChatRouteParam[]
}

export type ChatNavigation =
  | { name: string; params: Record<string, string> }
  | { error: 'empty' | 'unknown' | 'arity'; name: string }

/** Route name → the `menuVisibility` key that permits it (same predicates as the menu, ruling 4.7-8). */
export const CHAT_ROUTE_PERMISSION: Record<string, string> = {
  Home: 'Dashboard',
  SessionMonitor: 'SessionMonitor',
  SessionView: 'SessionMonitor',
  AIUsage: 'AIUsage',
  Orgs: 'Orgs',
  Org: 'Orgs',
  OrgDomain: 'OrgDomain',
  Profiles: 'Profiles',
  ProfileEdit: 'Profiles',
  Profile: 'Profiles',
  Groups: 'Groups',
  GroupName: 'Groups',
  GroupAD: 'Groups',
  Group: 'Groups',
  Apps: 'Apps',
  App: 'Apps',
  Telephony: 'Telephony',
  Platforms: 'Platforms',
  Platform: 'Platforms',
  Plugins: 'Plugins',
  Plugin: 'Plugins',
  Logs: 'Logs',
  Recordings: 'Recordings',
  Firewalls: 'Firewalls',
  Firewall: 'Firewalls',
  EmailSetup: 'EmailSetup',
  Entra: 'Entra',
  LDAP: 'LDAP',
  LDAPDomain: 'LDAP',
  Admins: 'Admins',
  Admin: 'Admins',
  Security: 'Security',
  Reports: 'Reports',
  Report: 'Reports',
}

/**
 * A plugin route with `meta.chat` (ruling C12): offered while the plugin is active and the route's own
 * `permission` / `siteAdmin` hold — the predicate of the plugin's menu items and of its PluginGate.
 */
export interface PluginChatRoute extends ChatRoute {
  pluginId: string
  permission?: [string, 'r' | 'w' | 'rw']
  siteAdmin?: boolean
}

/** Whether a plugin page (or menu item) is open to this admin: plugin active, `siteAdmin` and `permission` hold. */
export function pluginAllowed(
  s: Pick<SessionLike, 'isAuthenticated' | 'activePlugins' | 'checkPermission'>,
  pluginId: string,
  gate: { permission?: [string, 'r' | 'w' | 'rw']; siteAdmin?: boolean },
): boolean {
  if (!s.isAuthenticated || !s.activePlugins.includes(pluginId)) return false
  if (gate.siteAdmin && !s.checkPermission('@/', 'rw')) return false
  if (gate.permission && !s.checkPermission(gate.permission[0], gate.permission[1])) return false
  return true
}

/**
 * Routes with `meta.chat` the admin may open (unknown permission key → hidden). Routes that still render NotMigrated
 * (Plugins / Plugin today) are left out until they get a page. `pluginRoutes` (the plugins store's `chatRoutes`) are
 * added after the core ones when `pluginAllowed`.
 */
export function buildChatRoutes(
  session: SessionLike,
  menuOptions: MenuOptions,
  routes: readonly RouteRecordRaw[] = appRoutes,
  pluginRoutes: readonly PluginChatRoute[] = [],
): ChatRoute[] {
  const v = menuVisibility(session, menuOptions)
  const out: ChatRoute[] = []
  for (const r of routes) {
    const chat = r.meta?.chat
    const name = typeof r.name === 'string' ? r.name : undefined
    if (!chat || !name || ('component' in r && r.component === NotMigrated)) continue
    const key = CHAT_ROUTE_PERMISSION[name]
    if (!key || !v[key]) continue
    out.push({ name, description: chat.description, params: (chat.params ?? []).map((p) => ({ ...p })) })
  }
  for (const r of pluginRoutes) {
    if (!pluginAllowed(session, r.pluginId, r)) continue
    out.push({ name: r.name, description: r.description, params: r.params.map((p) => ({ ...p })) })
  }
  return out
}

/**
 * Names the bot may use that are not (or not exactly) route names: a family is picked by the number of arguments
 * (`Group/<name>` → GroupName, `Profile/<email>` → ProfileEdit, `Org/<domain>` → OrgDomain, `LDAP/<domain>` →
 * LDAPDomain); `Dashboard` = Home.
 */
const FAMILIES: string[][] = [
  ['Home', 'Dashboard'],
  ['Profile', 'ProfileEdit'],
  ['Group', 'GroupName', 'GroupAD'],
  ['Org', 'OrgDomain'],
  ['LDAP', 'LDAPDomain'],
]

function decode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * The plugin's `navigate` page name (`Name/arg/arg`, args positional and possibly URL-encoded) → a router target among
 * the permitted `routes` (from `buildChatRoutes`). The first segment is a route name (case-sensitive); the args are
 * zipped to the route's param keys. Unknown, not permitted or wrong arity → `{error}` (the caller says "I can't open
 * <name>" and does not navigate). Pass `opts.session` to pin an org admin's `OrgDomain` to their own domain.
 */
export interface ResolveChatNavigationOptions {
  /**
   * The signed-in admin. When given and not a site admin (`@/ rw`), `OrgDomain` opens only the admin's own
   * organization (`domain` = `session.mainDomain`; any other → unknown).
   */
  session?: Pick<SessionLike, 'mainDomain' | 'checkPermission'>
}

export function resolveChatNavigation(
  pageName: string,
  routes: readonly ChatRoute[],
  opts: ResolveChatNavigationOptions = {},
): ChatNavigation {
  const raw = String(pageName ?? '').trim().replace(/^#?\/+/, '')
  const segs = raw.split('/')
  while (segs.length > 1 && segs[segs.length - 1] === '') segs.pop()
  const name = decode(segs[0] ?? '').trim()
  if (!name) return { error: 'empty', name: '' }
  const args = segs.slice(1).map(decode)

  const byName = new Map(routes.map((r) => [r.name, r]))
  const family = FAMILIES.find((f) => f.includes(name)) ?? [name]
  const candidates = [byName.get(name), ...family.map((n) => byName.get(n))].filter((r): r is ChatRoute => !!r)
  if (candidates.length === 0) return { error: 'unknown', name }
  const route = candidates.find((r) => r.params.length === args.length)
  if (!route || args.some((a) => a === '')) return { error: 'arity', name }
  const params: Record<string, string> = Object.fromEntries(route.params.map((p, i) => [p.name, args[i]!]))
  const s = opts.session
  if (route.name === 'OrgDomain' && s && !s.checkPermission('@/', 'rw') && params.domain !== s.mainDomain) {
    return { error: 'unknown', name }
  }
  return { name: route.name, params }
}
