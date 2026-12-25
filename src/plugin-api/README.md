# Admin console plugin API v2 (`@/plugin-api`)

How a Nubo plugin adds pages to the admin console. Rulings C1–C12 of the M5 plan
(server-dev `docs/superpowers/plans/2026-12-13-admin-ui-m5-plugins.md`).

## Folder layout

In the plugin package, a folder listed in `staticFoldersPlugins` with `staticFolder: "admin"` that contains
`nubo-admin-plugin.json`:

```
admin/                         # any name; declared in the plugin's staticFoldersPlugins
  nubo-admin-plugin.json       # { "apiVersion": 2 }
  main.ts                      # (or main.js) export default defineAdminPlugin({...})
  pages/MyPage.vue             # pages, composables, locales: anything, inside this folder
```

Management copies the folder's contents to `src/plugins/<pluginId>/` of nubo-admin (`pluginId` = the management plugin id) and
rebuilds the console. A folder without the manifest (or `apiVersion < 2`) is an API v1 (Vue 2) folder: it is refused
(never copied; a previous copy is removed), the Plugins page shows "Needs migration" and management logs
`plugin <id>: admin pages use the old (Vue 2) admin API; migrate them (apiVersion 2)`. A plugin lists one admin folder;
an old v1 entry next to a v2 one is ignored. `src/plugins/*` is git-ignored.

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

- All plugins are imported in parallel, each with a 10 s timeout (`IMPORT_TIMEOUT_MS`): a `main` that hangs (top-level
  `await` that never settles, a stalled chunk) is `failed` with "import timed out after 10 s" and the console mounts
  anyway. Registration then runs in folder-name order.
- Each plugin is validated and registered inside its own try/catch: a plugin that throws at import, has no
  default export, is an API v1 module (`initPlugin`, `customMenuItems`), was not made by `defineAdminPlugin`, has an
  invalid field or an `id` different from its folder is **refused** (status `failed` + error in the `plugins` store,
  shown on the Plugin page). The other plugins and the console are not affected.
- A route is refused (that route only; the plugin's other routes still load, `refusedRoutes` says why) when:
  - its `name` or `path` / `alias` (case-insensitive) is already used by a core route, an earlier plugin (folders load in
    name order) or an earlier route of the same plugin;
  - its path, an alias or a child path does not parse (`/x/:id(`), checked in a scratch router before `addRoute`;
  - any path it serves is already served by a core or earlier route, or adding it would take such a path away. This is
    checked with vue-router's matcher on sample paths of every pattern (params filled with sample values, aliases and
    nested `children` included), so `/Profile/:uid(\d+)`, `/App/com.x`, `/profile/:other` and
    `alias: '/Profile/new'` are all refused (core `/Profile/:id`, `/App/:packageName`);
  - `meta.permission` is not `[non-empty path, 'r' | 'w' | 'rw']` or `meta.siteAdmin` is not a boolean (children too).
  Routes are registered one at a time; one the router still refuses is removed again. A plugin that fails after its
  routes were added (e.g. while registering extensions) has them removed: nothing of a `failed` plugin stays.
- Every route component is wrapped in `PluginGate`: the page renders only while the plugin is in
  `session.activePlugins` and `meta.permission` / `meta.siteAdmin` hold. Pages need no gate code.
- Static menu items are read once at load into plain copies (a throwing getter or Proxy is a warning and drops that
  item); `permission` / `siteAdmin` are validated as for routes. Function menus are read the same way on every menu
  rebuild, inside a per-plugin try.
- Menu items join the sidebar and command palette (group default `plugins`, any core group id allowed) for active
  plugins whose `permission` / `siteAdmin` hold. Their keys are subject to `disabledMenu` and
  `window.customDisabledMenuItems`, like core items; a key equal to a core key is dropped. A throwing `menu(ctx)` drops
  only that plugin's items.
- `disabledMenu` applies to every core and plugin item, except `Plugins` (the page that fixes or removes a plugin):
  that key is ignored with a warning on the plugin's record.
- Every string in `locales` and `coreLocales` is compiled with vue-i18n's message compiler at load. A message that does
  not compile (an `@` that is not a linked message, as in `help@corp.com`; an unclosed `{`; an empty plural case
  `a |`) is dropped with a warning on the plugin's record; the rest of the plugin loads. Write a literal `@`, `{`,
  `}` or `|` as `{'@'}`, `{'{'}`, `{'}'}`, `{'|'}`. The sidebar, command palette and top bar also fall back to the key
  if a title still fails to render.
- `titleKey` (routes and menu items) is resolved as `plugins.<id>.<titleKey>` when the plugin's `locales` define it,
  else used as is (a core message or plain text).
- Message order: core → plugins' `coreLocales` (deep, per key, in load order) → site `window.customLocales` → plugin
  namespaces `plugins.<id>`.
- `profile.fields` go through the core extension registry (source = plugin id; core keys are rejected). Each entry is
  validated at load: `key` and `labelKey` non-empty strings, `type` `'text'` or `'email'`, `readonly` a boolean,
  `permission` a non-empty string, `section` `'details'`; a bad entry is dropped with a warning.
- `profile.fields` labels: `labelKey` resolves as `plugins.<id>.<labelKey>` when the plugin's locales define it, else as
  a core message / plain text; `type: 'email'` is validated (empty or valid); fields show only while the plugin is
  active (in `session.activePlugins`), and only then are they saved.
- `apps.source` items (`{ id, lookup(packageNames) }`) fill the Source column of the Apps list and the app page's header.
  `lookup` answers `{ [packageName]: AppSourceInfo }` within 5 s: `label` and `managed` are required; `version`,
  `status`, `statusTone`, `runsOn` and `packaged` are optional, and a mistyped one is dropped. `runsOn` is a short text
  saying where the app runs ("Web portal only"; plain text, cut to 40 characters): a second badge in the list and in the
  header. `packaged: false` says the app has no Android package, so the header shows no "Wrapper <version>". A console
  from before these two ignores them, but its type check refuses unknown fields: a plugin that must also install there
  types its answer as `AppSourceInfo & { runsOn?: string; packaged?: boolean }`.
- A plugin page that throws in setup or render shows a "This plugin page failed" error state (an error boundary in the
  gate wrapper), not a blank page.
- Plugin code is trusted: route `beforeEnter`, `redirect` and `props` functions run outside the gate, and `pinia`'s
  `getActivePinia()` reaches every store. The import rules below keep plugins on the public API; they are not a sandbox.

## What a plugin may import

Only `@/plugin-api` from the console (ESLint `no-restricted-imports`), nothing outside its own folder
(`nubo-plugin/no-escape`, `eslint-rules/no-escape.js`: relative paths that leave the folder, root-absolute `/src/...` or
`src/...` paths, `import()` of anything but a plain string or of `@/…` other than `@/plugin-api`, and `import.meta`
other than `import.meta.env` / `import.meta.url`, so no `import.meta.glob`), plus npm packages the console already ships (`vue`, `vue-router`, `lucide-vue-next`,
`@tanstack/vue-query`, `@tanstack/vue-table`, `date-fns`, `zod`, `vee-validate`, ...). Everything else under `@/` is
private. The exports, each with a one-line description, are in [`index.ts`](./index.ts):

- descriptor: `defineAdminPlugin` + types (`AdminPluginDescriptor`, `PluginRoute`, `PluginRouteMeta`, `PluginMenuItem`,
  `PluginMenuContext`, `PluginPermission`, `PluginLocales`, `ProfileFieldExtension`, ...)
- session / HTTP: `useSession()`, `useApi()` → `{ get, post, put, del, upload(url, file, { method }) }` with per-call
  `headers`, `timeout`, `signal`, `params`, `responseType: 'blob'` (an image or file reply as a Blob); `openSse(path, { method, body, headers, signal })` (auth header, no token in
  the URL) + `readSse`, `SseHttpError`, `SseIdleTimeout`
- page helpers: `toast`, `useConfirm`, `usePageState`, `usePolling`, `usePageContext`, `usePluginI18n()`
  (`t('key')` = `plugins.<id>.key`, falling back to core messages / the key), `fmtTime`, `fmtDuration`,
  `httpErrorMessage`
- kit: `PageHeader`, `DataTable`, `DataTableToolbar`, `KpiCard`, `ChartCard`, `FormField`, `SectionCard`,
  `ConfirmDialog`, `ActionDialog`, `ActionMenu`, `StatusBadge`, `ToneBadge`, `EmptyState`, `CopyField`, `PageTabs`,
  `DescriptionList`, `ReadonlyField`, `SecretField`, `DatePicker`, `DateRangeSelect`, `MultiSelect`, `Combobox`,
  `TruncateCell`, `Meter`, `FileUploadField`, `PickProfilesDialog`, `AsyncAutocomplete`, `MarkdownText` (`:text` markdown, sanitised; use it instead of `v-html`)
- shadcn-vue primitives (`Button`, `Card*`, `Dialog*`, `Input`, `Select*`, `Table*`, `Tabs*`, `Tooltip*`, ...), named or
  as the `ui` namespace

Icons: import them from `lucide-vue-next` (menu `icon` is a component, not an `mdi-*` string; ruling C6).

## Checks

```sh
# in the nubo-admin root
npm run check:plugin -- <pluginId>   # vue-tsc --noEmit (src/plugins/<id> + plugin-api) + eslint src/plugins/<id>
                                     # + message syntax of locales/coreLocales; exit 0/1
```

The message step loads `main` in Node through Vite, with `@/plugin-api` reduced to `defineAdminPlugin` (other imports
from it are `undefined` while `main` loads, so `main` should only build the descriptor at top level). A `main` that
cannot load there skips this step with a warning; the browser loader still drops bad messages.

Management runs it before the full build (a failing plugin is removed and marked `buildFailed`). A plugin repo checks
its admin folder by copying it to `src/plugins/<id>/` of a scratch nubo-admin checkout (`npm ci` at its root) and running
the same command: every plugin repo has `npm run check-admin -- <nubo-admin dir>` (or `NUBO_ADMIN_DIR`; the old
`check-admin-next` / `NUBO_ADMIN_NEXT_DIR` still work for one release), run by `prepack`, which also runs
the folder's own tests with `NUBO_PLUGIN_TESTS=<id> vitest run` (see `nubo-plugin-template`).

A plugin's own tests (`__tests__/`, `*.test.ts`, `*.spec.ts`) never affect the console: they are left out of
`check:plugin`, of the app's `vue-tsc -b` (`tsconfig.app.json` `exclude`) and of `npm test` (the vitest `exclude` has
`src/plugins/**`; `NUBO_PLUGIN_TESTS=<id>` runs only that plugin's tests instead). Plugin packages should not ship them
anyway. `npm run lint` skips `src/plugins/**`; `check:plugin` lints an installed plugin (`NUBO_LINT_PLUGINS=1`).
The loader's own tests use fixture plugins under `src/__tests__/fixtures/plugins/` (never under `src/plugins/`).
