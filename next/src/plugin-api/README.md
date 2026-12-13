# Admin console plugin API v2 (`@/plugin-api`)

How a Nubo plugin adds pages to the new admin console (`next/`). Rulings C1–C12 of the M5 plan
(server-dev `docs/superpowers/plans/2026-12-13-admin-ui-m5-plugins.md`).

## Folder layout

In the plugin package, a folder listed in `staticFoldersPlugins` with `staticFolder: "admin"` that contains
`nubo-admin-plugin.json`:

```
admin-next/                    # any name; declared in the plugin's staticFoldersPlugins
  nubo-admin-plugin.json       # { "apiVersion": 2 }
  main.ts                      # (or main.js) export default defineAdminPlugin({...})
  pages/MyPage.vue             # pages, composables, locales: anything, inside this folder
```

Management copies the folder's contents to `next/src/plugins/<pluginId>/` (`pluginId` = the management plugin id) and
rebuilds the console. A folder without the manifest (or `apiVersion < 2`) is an API v1 folder: it goes to the old
admin only and the Plugins page shows "Needs migration". `src/plugins/*` is git-ignored.

## Descriptor

```ts
import { Bot } from 'lucide-vue-next'
import { defineAdminPlugin } from '@/plugin-api'

export default defineAdminPlugin({
  id: 'myplugin',                                   // must equal the folder name (= plugin id)
  routes: [{
    path: '/MyPlugin', name: 'MyPlugin',            // path starts with '/', name required, both unique
    component: () => import('./pages/MyPage.vue'),
    meta: {
      titleKey: 'title',                            // breadcrumb/page title: plugins.myplugin.title (or plain text)
      permission: ['/apps', 'r'],                   // optional; PluginGate shows "no permission" otherwise
      siteAdmin: false,                             // optional; true = '@/ rw' only
      chat: { description: 'My plugin page' },      // optional; the AI assistant may open it (C12)
    },
  }],
  menu: [{ key: 'MyPlugin', titleKey: 'title', icon: Bot, to: '/MyPlugin', group: 'workspace', permission: ['/apps', 'r'] }],
  // or menu: (ctx) => [...]   ctx = { activePlugins, siteAdmin, checkPermission, mainDomain, productName, ... }
  locales: { en: { title: 'My plugin' }, iw: { title: 'התוסף שלי' } },   // under plugins.myplugin.*
  coreLocales: { en: { Apps: 'Applications' } },                           // overrides of core messages (deep merge)
  disabledMenu: ['Telephony'],                                             // same keys as window.customDisabledMenuItems
  extensions: { 'profile.fields': [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }] },
})
```

What the loader does (`plugin-api/loader.ts`, run by `main.ts` before the router's first navigation and the first
render):

- Each plugin is imported, validated and registered inside its own try/catch: a plugin that throws at import, has no
  default export, is an API v1 module (`initPlugin`, `customMenuItems`), was not made by `defineAdminPlugin`, has an
  invalid field or an `id` different from its folder is **refused** (status `failed` + error in the `plugins` store,
  shown on the Plugin page). The other plugins and the console are not affected.
- A route whose `name` or `path` (case-insensitive) is already used by a core route or an earlier plugin (folders load in
  name order) is refused; the plugin's other routes still load (`refusedRoutes`).
- Every route component is wrapped in `PluginGate`: the page renders only while the plugin is in
  `session.activePlugins` and `meta.permission` / `meta.siteAdmin` hold. Pages need no gate code.
- Menu items join the sidebar and command palette (group default `plugins`, any core group id allowed) for active
  plugins whose `permission` / `siteAdmin` hold. Their keys are subject to `disabledMenu` and
  `window.customDisabledMenuItems`, like core items; a key equal to a core key is dropped. A throwing `menu(ctx)` drops
  only that plugin's items.
- `titleKey` (routes and menu items) is resolved as `plugins.<id>.<titleKey>` when the plugin's `locales` define it,
  else used as is (a core message or plain text).
- Message order: core → plugins' `coreLocales` (deep, per key, in load order) → site `window.customLocales` → plugin
  namespaces `plugins.<id>`.
- `profile.fields` go through the core extension registry (source = plugin id; core keys are rejected).

## What a plugin may import

Only `@/plugin-api` from the console (ESLint `no-restricted-imports`), nothing outside its own folder
(`nubo-plugin/no-escape`), plus npm packages the console already ships (`vue`, `vue-router`, `lucide-vue-next`,
`@tanstack/vue-query`, `@tanstack/vue-table`, `date-fns`, `zod`, `vee-validate`, ...). Everything else under `@/` is
private. The exports, each with a one-line description, are in [`index.ts`](./index.ts):

- descriptor: `defineAdminPlugin` + types (`AdminPluginDescriptor`, `PluginRoute`, `PluginRouteMeta`, `PluginMenuItem`,
  `PluginMenuContext`, `PluginPermission`, `PluginLocales`, `ProfileFieldExtension`, ...)
- session / HTTP: `useSession()`, `useApi()` → `{ get, post, put, del, upload(url, file, { method }) }` with per-call
  `headers`, `timeout`, `signal`, `params`; `openSse(path, { method, body, headers, signal })` (auth header, no token in
  the URL) + `readSse`, `SseHttpError`, `SseIdleTimeout`
- page helpers: `toast`, `useConfirm`, `usePageState`, `usePolling`, `usePageContext`, `usePluginI18n()`
  (`t('key')` = `plugins.<id>.key`, falling back to core messages / the key), `fmtTime`, `fmtDuration`,
  `httpErrorMessage`
- kit: `PageHeader`, `DataTable`, `DataTableToolbar`, `KpiCard`, `ChartCard`, `FormField`, `SectionCard`,
  `ConfirmDialog`, `ActionDialog`, `ActionMenu`, `StatusBadge`, `ToneBadge`, `EmptyState`, `CopyField`, `PageTabs`,
  `DescriptionList`, `ReadonlyField`, `SecretField`, `DatePicker`, `DateRangeSelect`, `MultiSelect`, `Combobox`,
  `TruncateCell`, `Meter`, `FileUploadField`, `PickProfilesDialog`, `AsyncAutocomplete`
- shadcn-vue primitives (`Button`, `Card*`, `Dialog*`, `Input`, `Select*`, `Table*`, `Tabs*`, `Tooltip*`, ...), named or
  as the `ui` namespace

Icons: import them from `lucide-vue-next` (menu `icon` is a component, not an `mdi-*` string; ruling C6).

## Checks

```sh
cd next
npm run check:plugin -- <pluginId>   # vue-tsc --noEmit (src/plugins/<id> + plugin-api) + eslint src/plugins/<id>; exit 0/1
```

Management runs it before the full build (a failing plugin is removed and marked `buildFailed`). A plugin repo checks
its v2 folder by copying it to `src/plugins/<id>/` of a scratch `next/` checkout and running the same command.
The loader's own tests use fixture plugins under `src/__tests__/fixtures/plugins/` (never under `src/plugins/`).
