<script setup lang="ts">
import { computed } from 'vue'
import axios from 'axios'
import { PlugZap, ShieldOff } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/app/EmptyState.vue'
import { useSessionStore } from '@/stores/session'

/**
 * Page wrapper for plugin pages. In order: `requireSiteAdmin` and the admin lacks `@/ rw` (the menu's SessionMonitor
 * predicate) → no permission; the plugin is not in `session.activePlugins` → "<name> is not enabled on this server"
 * (in both cases the slot is never created, so no query inside it runs); `error` with HTTP 404 whose body is not a
 * JSON `{error}` → the same not-enabled state (core's text/plain "404 Not Found": the plugin is inactive or unloaded;
 * the plugin's own 404s, e.g. `{error: 'Session not found'}`, render the slot so the page shows its not-found);
 * `permission` given and the admin lacks it → no permission;
 * HTTP 403 → no permission. Anything else renders the slot.
 *
 * Contract (as EnterpriseGate): a page query whose error is passed in as `error` runs outside the gate, so it must be
 * `enabled` only when `session.activePlugins.includes(plugin)`.
 */
const props = withDefaults(
  defineProps<{
    plugin: string
    displayName?: string
    error?: unknown
    description?: string
    dataTest?: string
    /** Site-admin-only page (`@/ rw`, as the menu's SessionMonitor entry). */
    requireSiteAdmin?: boolean
    /** Permission the page needs, `[path, mode]` (plugin API v2 route `meta.permission`); missing → no permission. */
    permission?: [string, 'r' | 'w' | 'rw']
  }>(),
  {
    displayName: undefined,
    error: undefined,
    description: undefined,
    dataTest: 'plugin-gate',
    requireSiteAdmin: false,
    permission: undefined,
  },
)
const { t } = useI18n()
const session = useSessionStore()

const status = computed(() => (axios.isAxiosError(props.error) ? props.error.response?.status : undefined))
/** The plugin's own error replies are JSON `{error}`; core's inactive-plugin 404 is text. */
const pluginReply = computed(() => {
  const data: unknown = axios.isAxiosError(props.error) ? props.error.response?.data : undefined
  return !!data && typeof data === 'object' && 'error' in data
})
const state = computed<'inactive' | 'forbidden' | null>(() => {
  if (props.requireSiteAdmin && !session.checkPermission('@/', 'rw')) return 'forbidden'
  if (!session.activePlugins.includes(props.plugin)) return 'inactive'
  if (props.permission && !session.checkPermission(props.permission[0], props.permission[1])) return 'forbidden'
  if (status.value === 404 && !pluginReply.value) return 'inactive'
  if (status.value === 403) return 'forbidden'
  return null
})
const title = computed(() => t('{name} is not enabled on this server', { name: props.displayName ?? props.plugin }))
</script>

<template>
  <EmptyState
    v-if="state === 'inactive'"
    :icon="PlugZap"
    :title="title"
    :description="description"
    :data-test="`${dataTest}-inactive`"
  />
  <EmptyState
    v-else-if="state === 'forbidden'"
    :icon="ShieldOff"
    :title="t('You don\'t have permission to view this page')"
    :data-test="`${dataTest}-forbidden`"
  />
  <slot v-else />
</template>
