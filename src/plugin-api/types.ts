import type { Component } from 'vue'
import type { RouteMeta, RouteRecordRaw } from 'vue-router'
import type { AppSource, AppTab, ProfileField } from '@/extensions/types'
import type { NavGroupId } from '@/nav/menu'
import type { ChatRouteMeta, ChatRouteParam } from '@/router/routes'

/** Access mode of a permission check (`session.checkPermission(path, mode)`). */
export type PermissionMode = 'r' | 'w' | 'rw'

/** A permission as `[path, mode]`, e.g. `['/apps', 'r']`; `['@/', 'rw']` = site administrator. */
export type PluginPermission = [string, PermissionMode]

/** Sidebar groups a plugin menu item may join (default `plugins`). */
export type PluginNavGroup = NavGroupId

/** Route `meta` of a plugin route. */
export interface PluginRouteMeta extends RouteMeta {
  /** Page title / breadcrumb: a key in the plugin's own messages (resolved as `plugins.<id>.<titleKey>`), or plain text. */
  titleKey?: string
  /** Permission the page needs; checked by the loader's PluginGate wrapper (and for the chat catalogue). */
  permission?: PluginPermission
  /** Site administrators (`@/ rw`) only. */
  siteAdmin?: boolean
  /** Present = the AI assistant may open this route (ruling C12). */
  chat?: ChatRouteMeta
  /** Breadcrumb group (default `plugins`). */
  group?: NavGroupId
}

/**
 * A plugin route: a vue-router record whose `path` starts with `/` and that has a `name`. The loader wraps the
 * component in PluginGate (plugin active + `meta.permission` / `meta.siteAdmin`), so pages need no gate code.
 * A route whose name or path is taken by a core route or an earlier plugin is refused (that route only).
 */
export type PluginRoute = RouteRecordRaw & { name: string; path: string; meta?: PluginRouteMeta }

/** A sidebar (and command palette) entry. */
export interface PluginMenuItem {
  /** Unique key; the `data-test` hook is `nav-<key>`; listed in `disabledMenu` / `window.customDisabledMenuItems` hides it. */
  key: string
  /** A key in the plugin's own messages (resolved as `plugins.<id>.<titleKey>`), or plain text. */
  titleKey: string
  /** A lucide icon component (`import { Bot } from 'lucide-vue-next'`). */
  icon: Component
  /** Route path the item opens. */
  to: string
  /** Sidebar group (default `plugins`). */
  group?: PluginNavGroup
  /** Shown only when the admin has this permission. */
  permission?: PluginPermission
  /** Shown only to site administrators (`@/ rw`). */
  siteAdmin?: boolean
}

/** What `menu(ctx)` receives: a snapshot of the signed-in admin. */
export interface PluginMenuContext {
  activePlugins: readonly string[]
  pluginsEnabled: boolean
  isEnterprise: boolean
  mainDomain: string
  productName: string
  /** `@/ rw`. */
  siteAdmin: boolean
  checkPermission: (path: string, mode: PermissionMode) => boolean
}

/** Messages per locale (`en`, `iw`, ...). */
export type PluginLocales = Record<string, Record<string, unknown>>

/** A field the plugin adds to the Profile details tab (extension point `profile.fields`). */
export type ProfileFieldExtension = ProfileField

/** Extension points a plugin may fill. */
export interface PluginExtensions {
  'profile.fields'?: ProfileFieldExtension[]
  /** Adds a Source column to the Apps list. */
  'apps.source'?: AppSource[]
  /** Adds tabs to the app page. */
  'app.tabs'?: AppTab[]
}

/** The descriptor `main.ts` default-exports through `defineAdminPlugin` (plugin API v2). */
export interface AdminPluginDescriptor {
  /** The management plugin id; must equal the plugin's folder name under `src/plugins/`. */
  id: string
  routes?: PluginRoute[]
  /** Items, or a function of the admin's session called on every menu rebuild (a throw drops this plugin's items). */
  menu?: PluginMenuItem[] | ((ctx: PluginMenuContext) => PluginMenuItem[])
  /** The plugin's own messages, under `plugins.<id>.*` (`usePluginI18n` adds the prefix). */
  locales?: PluginLocales
  /** Overrides of core messages, deep-merged per key over them (site `customLocales` still win). */
  coreLocales?: PluginLocales
  /** Menu keys to hide (core or plugin), as `window.customDisabledMenuItems`. */
  disabledMenu?: string[]
  extensions?: PluginExtensions
}

/** A descriptor returned by `defineAdminPlugin` (carries the API version marker the loader checks). */
export type AdminPlugin = Readonly<AdminPluginDescriptor> & { readonly apiVersion: 2 }

export type { ChatRouteMeta, ChatRouteParam }
