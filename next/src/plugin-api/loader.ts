/**
 * Admin plugin loader (API v2, rulings C4–C12). Host side: plugins never import this file.
 *
 * `loadPlugins` imports each `src/plugins/<id>/main.{ts,js}` lazily, validates its `defineAdminPlugin` descriptor and
 * registers it: routes (wrapped in PluginGate) through `host.addRoute`, `profile.fields` through the extension
 * registry, and returns everything else (messages, menus, chat routes, disabled keys, per-plugin status) for `main.ts`
 * to hand to i18n and the `plugins` store. A failure in one plugin (import, validation, registration) marks that plugin
 * `failed` and never stops the others or the app.
 */
import { defineAsyncComponent, defineComponent, h, markRaw, provide, useAttrs, type Component } from 'vue'
import type { RouteComponent, RouteRecordRaw } from 'vue-router'
import PluginGate from '@/components/app/PluginGate.vue'
import { registerExtension as coreRegisterExtension } from '@/extensions/registry'
import type { ExtensionPoint, ExtensionPoints } from '@/extensions/types'
import type { PluginMessages } from '@/i18n'
import { CORE_MENU_KEYS, NAV_GROUP_IDS, type MenuEntry, type NavGroupId, type SessionLike } from '@/nav/menu'
import { pluginAllowed, type PluginChatRoute } from '@/nav/chatRoutes'
import { isAdminPlugin } from './define'
import { PLUGIN_ID_KEY } from './i18n'
import { describeMessageProblem, sanitizeLocales } from './messages'
import type { AdminPlugin, PluginLocales, PluginMenuContext, PluginMenuItem, PluginRoute } from './types'

/** `import.meta.glob` result: path → lazy import. */
export type PluginModuleMap = Record<string, () => Promise<unknown>>

/** Every plugin folder's entry (lazy; empty when no plugin is installed). */
export const pluginModules: PluginModuleMap = import.meta.glob('../plugins/*/main.{ts,js}')

/** A route the loader did not add, and why. */
export interface RefusedRoute {
  name: string
  path: string
  reason: string
}

/** What the Plugin page shows for one plugin folder. */
export interface PluginRecord {
  id: string
  status: 'loaded' | 'failed'
  /** Why the plugin failed (import error, invalid descriptor, id ≠ folder, registration error). */
  error?: string
  /** Names of the routes added. */
  routes: string[]
  refusedRoutes: RefusedRoute[]
  /** Keys of the static menu items; `dynamicMenu` = `menu` is a function (items depend on the session). */
  menuItems: string[]
  dynamicMenu: boolean
  /** Non-fatal problems (invalid menu items, ignored fields). */
  warnings: string[]
}

/** A loaded plugin's runtime parts (kept raw: functions and components). */
export interface LoadedPlugin {
  id: string
  menu: AdminPlugin['menu']
  /** The plugin's locales, to resolve `titleKey`s. */
  locales: PluginLocales
}

export interface PluginLoadResult {
  records: PluginRecord[]
  loaded: LoadedPlugin[]
  messages: PluginMessages
  disabledMenu: string[]
  chatRoutes: PluginChatRoute[]
}

/** Where the loader registers things (injected by tests). */
export interface PluginHost {
  /** Core routes (names and paths a plugin may not take). */
  coreRoutes: readonly RouteRecordRaw[]
  addRoute: (route: RouteRecordRaw) => void
  registerExtension?: <P extends ExtensionPoint>(point: P, items: ExtensionPoints[P], source: string) => void
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const ENTRY_RE = /\/plugins\/([^/]+)\/main\.(ts|js)$/

const errMessage = (e: unknown): string => (e instanceof Error ? e.message || e.name : String(e))
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** True when `key` (dot path or flat key) has a message in any locale of `locales`. */
export function hasMessage(locales: PluginLocales | undefined, key: string): boolean {
  for (const msgs of Object.values(locales ?? {})) {
    if (!isObject(msgs)) continue
    if (key in msgs) return true
    let cur: unknown = msgs
    for (const part of key.split('.')) {
      cur = isObject(cur) ? cur[part] : undefined
      if (cur === undefined) break
    }
    if (cur !== undefined && !isObject(cur)) return true
  }
  return false
}

/** `plugins.<id>.<key>` when the plugin defines `key`, else `key` (a core message or plain text). */
export function resolveTitleKey(id: string, locales: PluginLocales | undefined, key: string): string {
  return hasMessage(locales, key) ? `plugins.${id}.${key}` : key
}

/** vue-router's rule: a function without component markers is a lazy loader. */
function isLazy(c: unknown): c is () => Promise<unknown> {
  return (
    typeof c === 'function' &&
    !('displayName' in c) &&
    !('props' in c) &&
    !('emits' in c) &&
    !('__vccOpts' in c) &&
    !('setup' in c) &&
    !('render' in c)
  )
}

/**
 * The plugin page wrapped in PluginGate (plugin active + `permission` / `siteAdmin`), providing the plugin id (for
 * `usePluginI18n`) and passing route props / attrs through.
 */
export function gatePluginComponent(
  pluginId: string,
  inner: Component,
  gate: { permission?: [string, 'r' | 'w' | 'rw']; siteAdmin?: boolean },
): Component {
  return markRaw(
    defineComponent({
      name: `PluginPage-${pluginId}`,
      inheritAttrs: false,
      setup() {
        provide(PLUGIN_ID_KEY, pluginId)
        const attrs = useAttrs()
        return () =>
          h(
            PluginGate,
            {
              plugin: pluginId,
              permission: gate.permission,
              requireSiteAdmin: !!gate.siteAdmin,
              dataTest: `plugin-${pluginId}-gate`,
            },
            { default: () => h(inner, attrs) },
          )
      },
    }),
  )
}

function wrapComponent(pluginId: string, c: unknown, gate: Parameters<typeof gatePluginComponent>[2]): RouteComponent {
  if (isLazy(c)) {
    const lazy = c
    // Keep the page in its own chunk: the wrapper loads it when the route is first opened.
    return gatePluginComponent(
      pluginId,
      defineAsyncComponent(async () => {
        const m = (await lazy()) as { default?: Component } | Component
        return (m && typeof m === 'object' && 'default' in m ? m.default : m) as Component
      }),
      gate,
    )
  }
  return gatePluginComponent(pluginId, c as Component, gate)
}

interface Taken {
  names: Set<string>
  paths: Set<string>
}

const normPath = (p: string) => (p.replace(/\/+$/, '') || '/').toLowerCase()
const joinPath = (parent: string, child: string) => (child.startsWith('/') ? child : `${parent.replace(/\/+$/, '')}/${child}`)

function collectTaken(routes: readonly RouteRecordRaw[], taken: Taken, parent = ''): void {
  for (const r of routes) {
    const full = parent ? joinPath(parent, r.path) : r.path
    if (typeof r.name === 'string') taken.names.add(r.name)
    taken.paths.add(normPath(full))
    if (r.children) collectTaken(r.children, taken, full)
  }
}

/** Why `route` (and its children) cannot be added, or null. Children are checked with their full path. */
function routeProblem(r: unknown, taken: Taken, top: boolean, parent = '', seen: Taken = { names: new Set(), paths: new Set() }): string | null {
  if (!isObject(r)) return 'not a route record'
  const name = r.name
  const path = r.path
  if (typeof path !== 'string' || (top && !path.startsWith('/'))) return 'path must be a string starting with "/"'
  if (typeof name !== 'string' || !name) return 'name is required'
  if (!('component' in r) && !('children' in r) && !('redirect' in r) && !('components' in r)) return 'component is required'
  if ('components' in r) return 'named views (components) are not supported; use component'
  const full = parent ? joinPath(parent, path) : path
  if (taken.names.has(name) || seen.names.has(name)) return `route name "${name}" is already used`
  // An empty child path renders at the parent's own path.
  if (top || path !== '') {
    if (taken.paths.has(normPath(full)) || seen.paths.has(normPath(full))) return `route path "${full}" is already used`
    seen.paths.add(normPath(full))
  }
  seen.names.add(name)
  if (r.children !== undefined) {
    if (!Array.isArray(r.children)) return 'children must be an array'
    for (const c of r.children) {
      const p = routeProblem(c, taken, false, full, seen)
      if (p) return p
    }
  }
  return null
}

function validGroup(g: unknown): g is NavGroupId {
  return typeof g === 'string' && (NAV_GROUP_IDS as readonly string[]).includes(g)
}

/** Copy of a plugin route ready for the router: namespaced titleKey, pluginId, gated component(s). */
function prepareRoute(id: string, locales: PluginLocales | undefined, r: PluginRoute, inherited?: PluginRoute['meta']): RouteRecordRaw {
  const meta = { ...(r.meta ?? {}) }
  const gate = { permission: meta.permission ?? inherited?.permission, siteAdmin: meta.siteAdmin ?? inherited?.siteAdmin }
  const out: Record<string, unknown> = { ...r }
  out.meta = {
    ...meta,
    pluginId: id,
    group: validGroup(meta.group) ? meta.group : (inherited?.group ?? 'plugins'),
    ...(meta.titleKey ? { titleKey: resolveTitleKey(id, locales, meta.titleKey) } : {}),
    ...(gate.permission ? { permission: gate.permission } : {}),
    ...(gate.siteAdmin ? { siteAdmin: true } : {}),
  }
  if ('component' in r && r.component) out.component = wrapComponent(id, r.component, gate)
  if (Array.isArray(r.children)) {
    // Children are gated too, with their own gate or the parent's.
    out.children = r.children.map((c) => prepareRoute(id, locales, c as PluginRoute, { ...meta, ...gate }))
  }
  return out as unknown as RouteRecordRaw
}

function collectChat(id: string, r: RouteRecordRaw, out: PluginChatRoute[]): void {
  const chat = r.meta?.chat
  if (chat && typeof r.name === 'string' && typeof chat.description === 'string') {
    out.push({
      pluginId: id,
      name: r.name,
      description: chat.description,
      params: Array.isArray(chat.params) ? chat.params.map((p) => ({ name: String(p.name), description: String(p.description) })) : [],
      ...(r.meta?.permission ? { permission: r.meta.permission } : {}),
      ...(r.meta?.siteAdmin ? { siteAdmin: true } : {}),
    })
  }
  for (const c of r.children ?? []) collectChat(id, c, out)
}

/** Checks the descriptor's shape; throws with the first problem. */
function validateDescriptor(mod: unknown, folder: string): AdminPlugin {
  const d = isObject(mod) && 'default' in mod ? mod.default : undefined
  if (d === undefined) {
    const v1 = isObject(mod) && ('initPlugin' in mod || 'customMenuItems' in mod || 'customLocales' in mod)
    throw new Error(
      v1
        ? 'API v1 plugin (initPlugin/customMenuItems): it needs migration to defineAdminPlugin (API v2)'
        : 'main has no default export; expected `export default defineAdminPlugin({...})`',
    )
  }
  if (!isAdminPlugin(d)) {
    if (isObject(d) && ('initPlugin' in d || 'customMenuItems' in d)) {
      throw new Error('API v1 plugin (initPlugin/customMenuItems): it needs migration to defineAdminPlugin (API v2)')
    }
    throw new Error('the default export is not made by defineAdminPlugin()')
  }
  if (typeof d.id !== 'string' || !d.id) throw new Error('descriptor id is missing')
  if (d.id !== folder) throw new Error(`descriptor id "${d.id}" does not match the folder name "${folder}"`)
  if (d.routes !== undefined && !Array.isArray(d.routes)) throw new Error('routes must be an array')
  if (d.menu !== undefined && !Array.isArray(d.menu) && typeof d.menu !== 'function') {
    throw new Error('menu must be an array or a function')
  }
  for (const k of ['locales', 'coreLocales'] as const) {
    const v = d[k]
    if (v !== undefined && (!isObject(v) || Object.values(v).some((m) => !isObject(m)))) {
      throw new Error(`${k} must be { <locale>: { ...messages } }`)
    }
  }
  if (d.disabledMenu !== undefined && (!Array.isArray(d.disabledMenu) || d.disabledMenu.some((k) => typeof k !== 'string'))) {
    throw new Error('disabledMenu must be an array of strings')
  }
  if (d.extensions !== undefined && !isObject(d.extensions)) throw new Error('extensions must be an object')
  return d
}

/** Problems of one menu item (empty = valid). */
export function menuItemProblem(item: unknown): string | null {
  if (!isObject(item)) return 'menu item is not an object'
  for (const k of ['key', 'titleKey', 'to'] as const) {
    if (typeof item[k] !== 'string' || !item[k]) return `menu item needs a string "${k}"`
  }
  if (!item.icon || (typeof item.icon !== 'object' && typeof item.icon !== 'function')) {
    return `menu item "${String(item.key)}" needs an icon component`
  }
  if (item.group !== undefined && !validGroup(item.group)) return `menu item "${String(item.key)}" has an unknown group "${String(item.group)}"`
  return null
}

/**
 * Imports, validates and registers every plugin in `modules` (path → lazy import, as `import.meta.glob`). Folders
 * are processed in name order; when a folder has both `main.ts` and `main.js`, `main.ts` is used.
 */
export async function loadPlugins(modules: PluginModuleMap, host: PluginHost): Promise<PluginLoadResult> {
  const register = host.registerExtension ?? coreRegisterExtension
  const entries = new Map<string, { path: string; load: () => Promise<unknown> }>()
  for (const path of Object.keys(modules).sort()) {
    const m = ENTRY_RE.exec(path)
    if (!m) continue
    const folder = m[1]!
    const prev = entries.get(folder)
    if (!prev || (m[2] === 'ts' && prev.path.endsWith('.js'))) entries.set(folder, { path, load: modules[path]! })
  }

  const taken: Taken = { names: new Set(), paths: new Set() }
  collectTaken(host.coreRoutes, taken)
  const result: PluginLoadResult = {
    records: [],
    loaded: [],
    messages: { coreLocales: [], namespaces: {} },
    disabledMenu: [],
    chatRoutes: [],
  }

  for (const [folder, entry] of [...entries.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const rec: PluginRecord = { id: folder, status: 'failed', routes: [], refusedRoutes: [], menuItems: [], dynamicMenu: false, warnings: [] }
    result.records.push(rec)
    try {
      if (!ID_RE.test(folder)) throw new Error(`invalid plugin folder name "${folder}"`)
      const d = validateDescriptor(await entry.load(), folder)

      // Messages: every string is compiled now; one that does not compile is dropped with a warning (review #1).
      const messages: { locales?: PluginLocales; coreLocales?: PluginLocales } = {}
      for (const k of ['locales', 'coreLocales'] as const) {
        const v = d[k]
        if (!v) continue
        const { locales, problems } = sanitizeLocales(v, k)
        messages[k] = locales
        for (const p of problems) {
          const w = `${describeMessageProblem(p)}; message dropped`
          rec.warnings.push(w)
          console.warn(`admin plugin ${folder}: ${w}`)
        }
      }

      // Routes: each one on its own; a refused route does not fail the plugin.
      const routes: RouteRecordRaw[] = []
      const chat: PluginChatRoute[] = []
      for (const r of d.routes ?? []) {
        const problem = routeProblem(r, taken, true)
        if (problem) {
          const rr = r as Partial<PluginRoute>
          rec.refusedRoutes.push({ name: String(rr?.name ?? ''), path: String(rr?.path ?? ''), reason: problem })
          console.error(`admin plugin ${folder}: route "${String(rr?.name ?? rr?.path)}" refused: ${problem}`)
          continue
        }
        const prepared = prepareRoute(folder, messages.locales, r)
        routes.push(prepared)
        collectChat(folder, prepared, chat)
      }

      // Static menu items are checked now; a function menu is checked on every rebuild.
      if (Array.isArray(d.menu)) {
        for (const item of d.menu) {
          const p = menuItemProblem(item)
          if (p) rec.warnings.push(p)
          else rec.menuItems.push(item.key)
        }
      } else if (typeof d.menu === 'function') {
        rec.dynamicMenu = true
      }

      // Registration: routes, then extensions. Everything above is validated, so a throw here is unexpected.
      for (const r of routes) {
        host.addRoute(r)
        collectTaken([r], taken)
        rec.routes.push(String(r.name))
      }
      const fields = d.extensions?.['profile.fields']
      if (fields !== undefined) {
        if (!Array.isArray(fields)) rec.warnings.push('extensions["profile.fields"] must be an array; ignored')
        else register('profile.fields', fields, folder)
      }
      for (const k of Object.keys(d.extensions ?? {})) {
        if (k !== 'profile.fields') rec.warnings.push(`unknown extension point "${k}"; ignored`)
      }

      if (messages.locales) result.messages.namespaces[folder] = messages.locales
      if (messages.coreLocales) result.messages.coreLocales.push(messages.coreLocales)
      for (const k of d.disabledMenu ?? []) if (!result.disabledMenu.includes(k)) result.disabledMenu.push(k)
      result.chatRoutes.push(...chat)
      result.loaded.push(markRaw({ id: folder, menu: d.menu, locales: messages.locales ?? {} }))
      rec.status = 'loaded'
    } catch (e) {
      rec.status = 'failed'
      rec.error = errMessage(e)
      console.error(`Error loading admin plugin ${folder}: ${rec.error}`)
    }
  }
  return result
}

/** The `menu(ctx)` snapshot of the admin. */
export function menuContext(s: {
  activePlugins: readonly string[]
  pluginsEnabled: boolean
  isEnterprise: boolean
  mainDomain: string
  productName?: string
  checkPermission: (path: string, mode: 'r' | 'w' | 'rw') => boolean
}): PluginMenuContext {
  return {
    activePlugins: [...s.activePlugins],
    pluginsEnabled: s.pluginsEnabled,
    isEnterprise: s.isEnterprise,
    mainDomain: s.mainDomain,
    productName: s.productName ?? '',
    siteAdmin: s.checkPermission('@/', 'rw'),
    checkPermission: (p, m) => s.checkPermission(p, m),
  }
}

/** A plugin's menu items for this session (a throwing `menu(ctx)` → none, logged). */
export function pluginMenuItems(p: LoadedPlugin, ctx: PluginMenuContext): PluginMenuItem[] {
  let items: unknown
  try {
    items = typeof p.menu === 'function' ? p.menu(ctx) : (p.menu ?? [])
  } catch (e) {
    console.error(`admin plugin ${p.id}: menu() failed: ${errMessage(e)}`)
    return []
  }
  if (!Array.isArray(items)) {
    console.error(`admin plugin ${p.id}: menu() did not return an array`)
    return []
  }
  return items.filter((i): i is PluginMenuItem => {
    const problem = menuItemProblem(i)
    if (problem) console.warn(`admin plugin ${p.id}: ${problem}; ignored`)
    return !problem
  })
}

/**
 * The plugins' sidebar entries for this admin (ruling C5): items of active plugins whose `permission` / `siteAdmin`
 * hold and whose key is not in `disabled`; `titleKey` resolved in the plugin's namespace; group default `plugins`. An
 * item whose key is already used (core item or an earlier plugin) is dropped.
 */
export function pluginMenuEntries(
  plugins: readonly LoadedPlugin[],
  s: SessionLike,
  disabled: readonly string[],
  usedKeys: readonly string[] = CORE_MENU_KEYS,
): MenuEntry[] {
  if (!s.isAuthenticated) return []
  const used = new Set(usedKeys)
  const ctx = menuContext(s)
  const out: MenuEntry[] = []
  for (const p of plugins) {
    if (!s.activePlugins.includes(p.id)) continue
    for (const item of pluginMenuItems(p, ctx)) {
      if (disabled.includes(item.key) || !pluginAllowed(s, p.id, item)) continue
      if (used.has(item.key)) {
        console.warn(`admin plugin ${p.id}: menu key "${item.key}" is already used; ignored`)
        continue
      }
      used.add(item.key)
      out.push({
        group: item.group ?? 'plugins',
        item: { key: item.key, titleKey: resolveTitleKey(p.id, p.locales, item.titleKey), icon: item.icon, to: item.to },
      })
    }
  }
  return out
}
