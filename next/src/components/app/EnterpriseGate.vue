<script setup lang="ts">
import { computed } from 'vue'
import axios from 'axios'
import { Building2, PackageX, ShieldOff } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/app/EmptyState.vue'
import { useSessionStore } from '@/stores/session'

/**
 * Page wrapper for edition and access states. In order: `requireEnterprise` on a non-enterprise server → "Available in
 * the Enterprise edition"; with `requireEnterprise`, `error` with HTTP 404 → the enterprise module is missing (expired
 * licence; without `requireEnterprise` a 404 falls through to the slot); HTTP 403 → no permission. Anything else renders
 * the slot (pages show other errors themselves).
 *
 * Contract: the gate only stops queries *inside its slot* (the slot is not created). The page's own query whose error is
 * passed in as `error` runs outside the gate, so on an enterprise page it must be `enabled` only when
 * `session.isEnterprise` (else a community server would fire it and get a 404).
 */
const props = withDefaults(defineProps<{ requireEnterprise?: boolean; error?: unknown; description?: string; dataTest?: string }>(), {
  requireEnterprise: false,
  error: undefined,
  description: undefined,
  dataTest: 'enterprise-gate',
})
const { t } = useI18n()
const session = useSessionStore()

const status = computed(() => (axios.isAxiosError(props.error) ? props.error.response?.status : undefined))
const state = computed<'edition' | 'missing' | 'forbidden' | null>(() => {
  if (props.requireEnterprise && !session.isEnterprise) return 'edition'
  if (props.requireEnterprise && status.value === 404) return 'missing'
  if (status.value === 403) return 'forbidden'
  return null
})
</script>

<template>
  <EmptyState
    v-if="state === 'edition'"
    :icon="Building2"
    :title="t('Available in the Enterprise edition')"
    :description="description"
    :data-test="`${dataTest}-edition`"
  />
  <EmptyState
    v-else-if="state === 'missing'"
    :icon="PackageX"
    :title="t('The enterprise module is not available on this server')"
    :data-test="`${dataTest}-missing`"
  />
  <EmptyState
    v-else-if="state === 'forbidden'"
    :icon="ShieldOff"
    :title="t('You don\'t have permission to view this page')"
    :data-test="`${dataTest}-forbidden`"
  />
  <slot v-else />
</template>
