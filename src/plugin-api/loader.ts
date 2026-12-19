/**
 * Admin plugin loader (API v2, rulings C4–C12). Host side: plugins never import this file.
 *
 * `loadPlugins` imports each `src/plugins/<id>/main.{ts,js}` lazily, validates its `defineAdminPlugin` descriptor and
 * registers it: routes (wrapped in PluginGate) through `host.addRoute`, `profile.fields`, `apps.source` and `app.tabs` through the extension
 * registry, and returns everything else (messages, menus, chat routes, disabled keys, per-plugin status) for `main.ts`
 * to hand to i18n and the `plugins` store. A failure in one plugin (import, validation, registration) marks that plugin
 * `failed` and never stops the others or the app.
 */
import { defineAsyncComponent, defineComponent, h, markRaw, onErrorCaptured, provide, ref, useAttrs, type Component } from 'vue'
import { TriangleAlert } from 'lucide-vue-next'
import type { RouteComponent, RouteRecordRaw } from 'vue-router'
import EmptyState from '@/components/app/EmptyState.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { registerExtension as coreRegisterExtension } from '@/extensions/registry'
import type { AppSource, AppTab, ExtensionPoint, ExtensionPoints, ProfileField } from '@/extensions/types'
import type { PluginMessages } from '@/i18n'
import { CORE_MENU_KEYS, NAV_GROUP_IDS, type MenuEntry, type NavGroupId, type SessionLike } from '@/nav/menu'
import { pluginAllowed, type PluginChatRoute } from '@/nav/chatRoutes'
import { isAdminPlugin } from './define'
import { PLUGIN_ID_KEY } from './i18n'
import { describeMessageProblem, sanitizeLocales } from './messages'
import { RouteShadowCheck, routeNames } from './routeCheck'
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
  /** Removes a route added by `addRoute` (by name); used to undo a plugin that fails after its routes were added. */
  removeRoute?: (name: string) => void
  registerExtension?: <P extends ExtensionPoint>(point: P, items: ExtensionPoints[P], source: string) => void
}

/** How long one plugin's `main` import may take before the plugin is marked failed (review #6). */
export const IMPORT_TIMEOUT_MS = 10_000

/** The `Plugins` menu key (nav/menu.ts): a plugin's `disabledMenu` cannot hide it (the page that fixes a plugin). */
const PROTECTED_MENU_KEY = 'Plugins'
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
        // Error boundary: a page that throws in setup or render shows an error state instead of a blank page.
        const failed = ref<string | null>(null)
        onErrorCaptured((e) => {
          failed.value = errMessage(e)
          console.error(`admin plugin ${pluginId}: page failed: ${failed.value}`)
          return false
        })
        return () =>
          failed.value !== null
            ? h(EmptyState, {
                icon: TriangleAlert,
                title: 'This plugin page failed',
                description: failed.value,
                'data-test': `plugin-${pluginId}-error`,
              })
            : h(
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
const joinPath = (parent: string, child: string) =>
  child.startsWith('/') ? child : child === '' ? parent : `${parent.replace(/\/+$/, '')}/${child}`

/** `[path, 'r' | 'w' | 'rw']` with a non-empty path (an empty mode would pass every check: review #13). */
export function validPermission(p: unknown): p is [string, 'r' | 'w' | 'rw'] {
  return Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && p[0] !== '' && ['r', 'w', 'rw'].includes(p[1] as string)
}

/** Problem of a `permission` / `siteAdmin` pair (route meta or menu item), or null. */
function gateProblem(permission: unknown, siteAdmin: unknown): string | null {
  if (permission !== undefined && !validPermission(permission)) return 'permission must be [path, "r" | "w" | "rw"]'
  if (siteAdmin !== undefined && typeof siteAdmin !== 'boolean') return 'siteAdmin must be a boolean'
  return null
}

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
  if (r.meta !== undefined) {
    if (!isObject(r.meta)) return 'meta must be an object'
    const g = gateProblem(r.meta.permission, r.meta.siteAdmin)
    if (g) return `meta.${g}`
  }
  const alias = r.alias
  if (alias !== undefined && typeof alias !== 'string' && !(Array.isArray(alias) && alias.every((a) => typeof a === 'string'))) {
    return 'alias must be a string or an array of strings'
  }
  const aliasList = alias === undefined ? [] : Array.isArray(alias) ? (alias as string[]) : [alias as string]
  if (top && aliasList.some((a) => !a.startsWith('/'))) return 'alias must start with "/"'
  const full = parent ? joinPath(parent, path) : path
  if (taken.names.has(name) || seen.names.has(name)) return `route name "${name}" is already used`
  // An empty child path renders at the parent's own path.
  for (const p of [...(top || path !== '' ? [full] : []), ...aliasList.map((a) => (parent ? joinPath(parent, a) : a))]) {
    if (taken.paths.has(normPath(p)) || seen.paths.has(normPath(p))) return `route path "${p}" is already used`
    seen.paths.add(normPath(p))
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
  const g = gateProblem(item.permission, item.siteAdmin)
  if (g) return `menu item "${String(item.key)}": ${g}`
  return null
}

/**
 * A plain copy of a menu item (its known fields read once), or its problem. Reading happens here, inside the caller's
 * try, so a throwing getter or Proxy only drops that item (review #14).
 */
export function snapshotMenuItem(item: unknown): { item: PluginMenuItem } | { problem: string } {
  let copy: Record<string, unknown>
  try {
    if (!isObject(item)) return { problem: 'menu item is not an object' }
    copy = {}
    for (const k of ['key', 'titleKey', 'icon', 'to', 'group', 'permission', 'siteAdmin'] as const) {
      const v = item[k]
      if (v !== undefined) copy[k] = k === 'permission' && Array.isArray(v) ? [...v] : v
    }
  } catch (e) {
    return { problem: `menu item could not be read: ${errMessage(e)}` }
  }
  const problem = menuItemProblem(copy)
  return problem ? { problem } : { item: markRaw(copy) as unknown as PluginMenuItem }
}

const PROFILE_FIELD_TYPES = ['text', 'email']

/** A plain copy of a `profile.fields` entry, or its problem (review #12). */
export function snapshotProfileField(f: unknown): { field: ProfileField } | { problem: string } {
  try {
    if (!isObject(f)) return { problem: 'is not an object' }
    const { key, labelKey, type, readonly, permission, section } = f
    if (typeof key !== 'string' || !key) return { problem: 'needs a string "key"' }
    if (typeof labelKey !== 'string' || !labelKey) return { problem: `"${key}" needs a string "labelKey"` }
    if (typeof type !== 'string' || !PROFILE_FIELD_TYPES.includes(type)) return { problem: `"${key}" type must be "text" or "email"` }
    if (readonly !== undefined && typeof readonly !== 'boolean') return { problem: `"${key}" readonly must be a boolean` }
    if (permission !== undefined && (typeof permission !== 'string' || !permission)) {
      return { problem: `"${key}" permission must be a non-empty string` }
    }
    if (section !== undefined && section !== 'details') return { problem: `"${key}" section must be "details"` }
    const field: ProfileField = { key, labelKey, type: type as ProfileField['type'] }
    if (readonly !== undefined) field.readonly = readonly
    if (permission !== undefined) field.permission = permission as string
    if (section !== undefined) field.section = 'details'
    return { field }
  } catch (e) {
    return { problem: `could not be read: ${errMessage(e)}` }
  }
}

/** A plain copy of an `apps.source` entry, or its problem. */
export function snapshotAppSource(v: unknown): { source: AppSource } | { problem: string } {
  try {
    if (!isObject(v)) return { problem: 'is not an object' }
    const { id, lookup } = v
    if (typeof id !== 'string' || !id) return { problem: 'needs a string "id"' }
    if (typeof lookup !== 'function') return { problem: `"${id}" needs a function "lookup"` }
    return { source: { id, lookup: lookup as AppSource['lookup'] } }
  } catch (e) {
    return { problem: `could not be read: ${errMessage(e)}` }
  }
}

const APP_TAB_VALUE = /^[a-z][a-z0-9-]{0,31}$/

/** A plain copy of an `app.tabs` entry, or its problem. */
export function snapshotAppTab(v: unknown): { tab: AppTab } | { problem: string } {
  try {
    if (!isObject(v)) return { problem: 'is not an object' }
    const { value, labelKey, component, appliesTo } = v
    if (typeof value !== 'string' || !value) return { problem: 'needs a string "value"' }
    if (!APP_TAB_VALUE.test(value)) return { problem: `"${value}" value must match ${APP_TAB_VALUE.source}` }
    if (typeof labelKey !== 'string' || !labelKey) return { problem: `"${value}" needs a string "labelKey"` }
    if (component === null || (typeof component !== 'object' && typeof component !== 'function')) {
      return { problem: `"${value}" needs a "component"` }
    }
    if (typeof appliesTo !== 'function') return { problem: `"${value}" needs a function "appliesTo"` }
    return { tab: { value, labelKey, component: markRaw(component as object) as Component, appliesTo: appliesTo as AppTab['appliesTo'] } }
  } catch (e) {
    return { problem: `could not be read: ${errMessage(e)}` }
  }
}

type Settled = { ok: true; value: unknown } | { ok: false; error: unknown }

/** `load()` settled, or failed with "import timed out" after `ms` (review #6). Never rejects. */
function importWithTimeout(load: () => Promise<unknown>, ms: number): Promise<Settled> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`import timed out after ${ms / 1000} s`)), ms)
  })
  return Promise.race([Promise.resolve().then(load), timeout]).then(
    (value): Settled => ({ ok: true, value }),
    (error): Settled => ({ ok: false, error }),
  ).finally(() => clearTimeout(timer))
}

/**
 * Imports, validates and registers every plugin in `modules` (path → lazy import, as `import.meta.glob`). Folders
 * are processed in name order; when a folder has both `main.ts` and `main.js`, `main.ts` is used.
 */
export async function loadPlugins(
  modules: PluginModuleMap,
  host: PluginHost,
  opts: { importTimeoutMs?: number } = {},
): Promise<PluginLoadResult> {
  const register = host.registerExtension ?? coreRegisterExtension
  const entries = new Map<string, { path: string; load: () => Promise<unknown> }>()
  for (const path of Object.keys(modules).sort()) {
    const m = ENTRY_RE.exec(path)
    if (!m) continue
    const folder = m[1]!
    const prev = entries.get(folder)
    if (!prev || (m[2] === 'ts' && prev.path.endsWith('.js'))) entries.set(folder, { path, load: modules[path]! })
  }
  const folders = [...entries.keys()].sort((a, b) => a.localeCompare(b))

  // Every import starts now, in parallel, each with its own timeout; registration below stays in name order.
  const timeoutMs = opts.importTimeoutMs ?? IMPORT_TIMEOUT_MS
  const imports = new Map(
    folders.filter((f) => ID_RE.test(f)).map((f) => [f, importWithTimeout(entries.get(f)!.load, timeoutMs)] as const),
  )

  const taken: Taken = { names: new Set(), paths: new Set() }
  collectTaken(host.coreRoutes, taken)
  // Scratch matcher for the shadowing check; built only when there is a plugin.
  let shadowCheck: RouteShadowCheck | undefined
  const shadow = () => (shadowCheck ??= new RouteShadowCheck(host.coreRoutes))
  const result: PluginLoadResult = {
    records: [],
    loaded: [],
    messages: { coreLocales: [], namespaces: {} },
    disabledMenu: [],
    chatRoutes: [],
  }

  for (const folder of folders) {
    const rec: PluginRecord = { id: folder, status: 'failed', routes: [], refusedRoutes: [], menuItems: [], dynamicMenu: false, warnings: [] }
    result.records.push(rec)
    /** Undo of what this plugin registered so far (a plugin that fails leaves nothing behind). */
    const undo: (() => void)[] = []
    try {
      if (!ID_RE.test(folder)) throw new Error(`invalid plugin folder name "${folder}"`)
      const settled = await imports.get(folder)!
      if (!settled.ok) throw settled.error
      const d = validateDescriptor(settled.value, folder)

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

      // Routes: each one on its own; a refused route does not fail the plugin. Checked against core and the accepted
      // routes (names and paths literally, then vue-router's matcher: param, regex and alias shadowing; review #4).
      const routes: RouteRecordRaw[] = []
      const chat: PluginChatRoute[] = []
      const refuse = (r: unknown, problem: string) => {
        const rr = (isObject(r) ? r : {}) as Partial<PluginRoute>
        rec.refusedRoutes.push({ name: String(rr.name ?? ''), path: String(rr.path ?? ''), reason: problem })
        console.error(`admin plugin ${folder}: route "${String(rr.name ?? rr.path)}" refused: ${problem}`)
      }
      for (const r of d.routes ?? []) {
        let problem: string | null
        let prepared: RouteRecordRaw | undefined
        try {
          problem = routeProblem(r, taken, true)
          if (!problem) {
            prepared = prepareRoute(folder, messages.locales, r)
            const verdict = shadow().accept(prepared)
            if ('problem' in verdict) problem = verdict.problem
            else undo.push(verdict.undo)
          }
        } catch (e) {
          problem = `invalid route: ${errMessage(e)}`
        }
        if (problem || !prepared) {
          refuse(r, problem ?? 'invalid route')
          continue
        }
        // Taken now, so a second route of the same plugin with this name or path is refused too.
        const before = { names: new Set(taken.names), paths: new Set(taken.paths) }
        collectTaken([prepared], taken)
        undo.push(() => {
          taken.names = before.names
          taken.paths = before.paths
        })
        routes.push(prepared)
        collectChat(folder, prepared, chat)
      }

      // Static menu items are read and checked now (plain copies); a function menu is checked on every rebuild.
      let menu: AdminPlugin['menu'] = d.menu
      if (Array.isArray(d.menu)) {
        const items: PluginMenuItem[] = []
        for (const raw of d.menu) {
          const snap = snapshotMenuItem(raw)
          if ('problem' in snap) rec.warnings.push(snap.problem)
          else {
            items.push(snap.item)
            rec.menuItems.push(snap.item.key)
          }
        }
        menu = items
      } else if (typeof d.menu === 'function') {
        rec.dynamicMenu = true
      }

      // profile.fields: plain copies of the valid entries; bad ones are warnings (review #12).
      const rawFields = d.extensions?.['profile.fields']
      const fields: ProfileField[] = []
      if (rawFields !== undefined) {
        if (!Array.isArray(rawFields)) rec.warnings.push('extensions["profile.fields"] must be an array; ignored')
        else {
          rawFields.forEach((f, i) => {
            const snap = snapshotProfileField(f)
            if ('problem' in snap) rec.warnings.push(`profile.fields[${i}] ${snap.problem}; ignored`)
            else fields.push(snap.field)
          })
        }
      }
      const sources: AppSource[] = []
      const rawSources = d.extensions?.['apps.source']
      if (rawSources !== undefined) {
        if (!Array.isArray(rawSources)) rec.warnings.push('extensions["apps.source"] must be an array; ignored')
        else {
          rawSources.forEach((x, i) => {
            const snap = snapshotAppSource(x)
            if ('problem' in snap) rec.warnings.push(`apps.source[${i}] ${snap.problem}; ignored`)
            else sources.push(snap.source)
          })
        }
      }
      const tabs: AppTab[] = []
      const rawTabs = d.extensions?.['app.tabs']
      if (rawTabs !== undefined) {
        if (!Array.isArray(rawTabs)) rec.warnings.push('extensions["app.tabs"] must be an array; ignored')
        else {
          rawTabs.forEach((x, i) => {
            const snap = snapshotAppTab(x)
            if ('problem' in snap) rec.warnings.push(`app.tabs[${i}] ${snap.problem}; ignored`)
            else tabs.push(snap.tab)
          })
        }
      }
      for (const k of Object.keys(d.extensions ?? {})) {
        if (k !== 'profile.fields' && k !== 'apps.source' && k !== 'app.tabs') rec.warnings.push(`unknown extension point "${k}"; ignored`)
      }

      // Registration, one route at a time: a route the router refuses is removed again and refused alone.
      for (const r of routes) {
        try {
          host.addRoute(r)
        } catch (e) {
          for (const n of routeNames(r)) safeRemove(host, n)
          refuse(r, `the router refused it: ${errMessage(e)}`)
          continue
        }
        undo.push(() => safeRemove(host, String(r.name)))
        rec.routes.push(String(r.name))
      }
      if (fields.length) register('profile.fields', fields, folder)
      if (sources.length) register('apps.source', sources, folder)
      if (tabs.length) register('app.tabs', tabs, folder)

      if (messages.locales) result.messages.namespaces[folder] = messages.locales
      if (messages.coreLocales) result.messages.coreLocales.push(messages.coreLocales)
      for (const k of d.disabledMenu ?? []) {
        // `Plugins` is the only way back to fix or remove a plugin, so no plugin may hide it.
        if (k === PROTECTED_MENU_KEY) {
          const w = `disabledMenu "${k}" cannot be hidden by a plugin; ignored`
          rec.warnings.push(w)
          console.warn(`admin plugin ${folder}: ${w}`)
        } else if (!result.disabledMenu.includes(k)) result.disabledMenu.push(k)
      }
      result.chatRoutes.push(...chat.filter((c) => isChildOf(routes, rec.routes, c.name)))
      result.loaded.push(markRaw({ id: folder, menu, locales: messages.locales ?? {} }))
      rec.status = 'loaded'
    } catch (e) {
      for (const u of undo.reverse()) u()
      rec.status = 'failed'
      rec.routes = []
      rec.error = errMessage(e)
      console.error(`Error loading admin plugin ${folder}: ${rec.error}`)
    }
  }
  return result
}

function safeRemove(host: PluginHost, name: string): void {
  try {
    host.removeRoute?.(name)
  } catch {
    // already gone
  }
}

/** True when route `name` is a registered top route or one of its descendants. */
function isChildOf(routes: RouteRecordRaw[], registered: string[], name: string): boolean {
  return routes.some((r) => registered.includes(String(r.name)) && routeNames(r).includes(name))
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
  const out: PluginMenuItem[] = []
  for (const raw of items) {
    const snap = snapshotMenuItem(raw)
    if ('problem' in snap) console.warn(`admin plugin ${p.id}: ${snap.problem}; ignored`)
    else out.push(snap.item)
  }
  return out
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
    // One plugin's failure (a throwing predicate, a bad item) never breaks the shell's menu.
    try {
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
    } catch (e) {
      console.error(`admin plugin ${p.id}: menu failed: ${errMessage(e)}`)
    }
  }
  return out
}
