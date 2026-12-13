<script setup lang="ts">
import { computed } from 'vue'
import axios from 'axios'
import { PlugZap, ShieldOff } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/app/EmptyState.vue'
import { useSessionStore } from '@/stores/session'

/**
 * Page wrapper for plugin pages. In order: the plugin is not in `session.activePlugins` → "<name> is not enabled on
 * this server" (the slot is never created, so no query inside it runs); `error` with HTTP 404 → the same state (the
 * plugin answered nothing: inactive or unloaded); HTTP 403 → no permission. Anything else renders the slot.
 *
 * Contract (as EnterpriseGate): a page query whose error is passed in as `error` runs outside the gate, so it must be
 * `enabled` only when `session.activePlugins.includes(plugin)`.
 */
const props = withDefaults(
  defineProps<{ plugin: string; displayName?: string; error?: unknown; description?: string; dataTest?: string }>(),
  { displayName: undefined, error: undefined, description: undefined, dataTest: 'plugin-gate' },
)
const { t } = useI18n()
const session = useSessionStore()

const status = computed(() => (axios.isAxiosError(props.error) ? props.error.response?.status : undefined))
const state = computed<'inactive' | 'forbidden' | null>(() => {
  if (!session.activePlugins.includes(props.plugin)) return 'inactive'
  if (status.value === 404) return 'inactive'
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
