/**
 * `@/plugin-api` — the only module an admin plugin (API v2, `src/plugins/<id>/`) may import from the console.
 * Everything else under `@/` is private and may change without notice. See README.md next to this file.
 * Icons: import them from `lucide-vue-next` directly.
 */

// ---- descriptor --------------------------------------------------------------------------------------------------
/** Declares the plugin: `export default defineAdminPlugin({ id, routes, menu, locales, ... })` in `main.ts`. */
export { defineAdminPlugin } from './define'
export type {
  AdminPlugin,
  AdminPluginDescriptor,
  ChatRouteMeta,
  ChatRouteParam,
  PermissionMode,
  PluginExtensions,
  PluginLocales,
  PluginMenuContext,
  PluginMenuItem,
  PluginNavGroup,
  PluginPermission,
  PluginRoute,
  PluginRouteMeta,
  ProfileFieldExtension,
} from './types'
export type { AppSource, AppSourceInfo, AppTab } from '@/extensions/types'

// ---- session, HTTP, streams --------------------------------------------------------------------------------------
/** The signed-in admin (session store): `activePlugins`, `checkPermission(path, mode)`, `mainDomain`, ... */
export { useSession } from './helpers'
/** HTTP client `{ get, post, put, del, upload }` with the admin's auth; per-call `headers`, `timeout`, `signal`, `params`. */
export { useApi } from './api'
export type { ApiCallOptions, PluginApi, UploadCallOptions, OpenSseOptions } from './api'
/** Opens an SSE stream (`fetch`, auth header, no token in the URL); resolves with the Response for `readSse`. */
export { openSse } from './api'
/** Error thrown by `openSse` for a non-2xx reply (`status`, server `message`, raw `body`). */
export { SseHttpError } from './api'
/** Reads SSE frames from a `fetch` Response (`onFrame`, idle timeout default 60 s, `signal`). */
export { readSse } from '@/lib/sse'
/** Rejection of `readSse` when no data arrived for `idleTimeoutMs`. */
export { SseIdleTimeout } from '@/lib/sse'
export type { ReadSseOptions, SseFrame } from '@/lib/sse'

// ---- page helpers ------------------------------------------------------------------------------------------------
/** Toasts (`toast.success`, `toast.error`, ...), the console's toaster. */
export { toast } from 'vue-sonner'
/** `const confirm = useConfirm(); if (await confirm({ title, description, ... }))` — the shared confirm dialog. */
export { useConfirm } from '@/composables/useConfirm'
export type { ConfirmOptions } from '@/composables/useConfirm'
/** Page state persisted in localStorage: `usePageState(name, defaults, fields)` → a ref (listed fields saved). */
export { usePageState } from '@/composables/usePageState'
/** A polling loop over `fn` (no overlap, backoff on network errors); `start()` / `stop()`, stops with the owning scope. */
export { usePolling } from '@/composables/usePolling'
export type { PollingOptions } from '@/composables/usePolling'
/** Tells the AI assistant what the page shows: `usePageContext(section, () => summary)` (same caps and redaction). */
export { usePageContext } from '@/composables/usePageContext'
export type { UsePageContextOptions } from '@/composables/usePageContext'
/** The plugin's own messages: `t(key)` resolves `plugins.<id>.<key>`, falling back to core messages / the key. */
export { usePluginI18n } from './i18n'
export type { PluginI18n, PluginTranslate } from './i18n'
/** An ISO time as date-fns format `fmt` (default `PPp`); missing → '', invalid → the raw value. */
export { fmtTime } from '@/lib/format'
/** Seconds → "1h 2m 3s" (localized). */
export { fmtDuration } from './helpers'
/** Text for a caught request error (server `message` / `{error}`, else the fallback). */
export { httpErrorMessage } from './helpers'

// ---- kit components (components/app) ----------------------------------------------------------------------------
/** Page title row with actions. */
export { default as PageHeader } from '@/components/app/PageHeader.vue'
/** Table with sorting, paging, selection (TanStack columns). */
export { default as DataTable } from '@/components/app/DataTable.vue'
/** Search / filter row above a DataTable. */
export { default as DataTableToolbar } from '@/components/app/DataTableToolbar.vue'
/** A KPI tile. */
export { default as KpiCard } from '@/components/app/KpiCard.vue'
/** A card framing a chart. */
export { default as ChartCard } from '@/components/app/ChartCard.vue'
/** Label + control + help / error. */
export { default as FormField } from '@/components/app/FormField.vue'
/** A titled card section of a form or page. */
export { default as SectionCard } from '@/components/app/SectionCard.vue'
/** Confirm dialog component (prefer `useConfirm`). */
export { default as ConfirmDialog } from '@/components/app/ConfirmDialog.vue'
/** Dialog with a form and a primary action. */
export { default as ActionDialog } from '@/components/app/ActionDialog.vue'
/** Row "…" actions menu. */
export { default as ActionMenu } from '@/components/app/ActionMenu.vue'
export type { ActionMenuItem } from '@/components/app/ActionMenu.vue'
/** A badge with a status tone (`ok` / `warn` / `bad` / `neutral`) and a label. */
export { default as StatusBadge } from '@/components/app/StatusBadge.vue'
/** A badge in one of the shared tones (`Tone`). */
export { default as ToneBadge } from '@/components/app/ToneBadge.vue'
export type { Tone } from '@/lib/tones'
/** Empty / error state with icon, title, description and actions. */
export { default as EmptyState } from '@/components/app/EmptyState.vue'
/** Read-only value with a copy button. */
export { default as CopyField } from '@/components/app/CopyField.vue'
/** Underlined tabs for the sections of one page (`v-model`, optional counts). */
export { default as PageTabs } from '@/components/app/PageTabs.vue'
export type { PageTab } from '@/components/app/PageTabs.vue'
/** Label / value list. */
export { default as DescriptionList } from '@/components/app/DescriptionList.vue'
/** A read-only form value. */
export { default as ReadonlyField } from '@/components/app/ReadonlyField.vue'
/** Secret input (masked, reveal, placeholder for a stored secret). */
export { default as SecretField } from '@/components/app/SecretField.vue'
/** Date picker. */
export { default as DatePicker } from '@/components/app/DatePicker.vue'
/** Preset / custom date range select. */
export { default as DateRangeSelect } from '@/components/app/DateRangeSelect.vue'
/** Multi-value select. */
export { default as MultiSelect } from '@/components/app/MultiSelect.vue'
/** Searchable single select. */
export { default as Combobox } from '@/components/app/Combobox.vue'
/** Table cell text truncated with a tooltip. */
export { default as TruncateCell } from '@/components/app/TruncateCell.vue'
/** A 0–100 % bar (ok / warn / bad by value). */
export { default as Meter } from '@/components/app/Meter.vue'
/** File input (accept, max size). */
export { default as FileUploadField } from '@/components/app/FileUploadField.vue'
/** Dialog to pick profiles (users). */
export { default as PickProfilesDialog } from '@/components/app/PickProfilesDialog.vue'
/** Autocomplete fed by an async search. */
export { default as AsyncAutocomplete } from '@/components/app/AsyncAutocomplete.vue'
/** Safe rendered markdown (`:text`); plugins must not use v-html themselves. */
export { default as MarkdownText } from '@/components/app/MarkdownText.vue'

// ---- shadcn-vue primitives (components/ui) -----------------------------------------------------------------------
/** Button, Card, Dialog, Input, Select, Table, Tabs, Tooltip, ... (named) — also as the `ui` namespace. */
export * from './ui'
export * as ui from './ui'
