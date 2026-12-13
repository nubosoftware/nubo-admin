<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { Activity } from 'lucide-vue-next'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Stub (M4 Task 2); lane A fills it (inv §1).
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

watchEffect(() =>
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Session Monitor'), to: '/SessionMonitor' }]),
)
</script>

<template>
  <div data-test="session-monitor-page">
    <PageHeader :title="t('Session Monitor')" />
    <PluginGate
      plugin="session-monitor"
      :display-name="t('Session monitoring')"
      data-test="session-monitor-gate"
    >
      <EmptyState
        :icon="Activity"
        :title="t('Coming soon')"
        data-test="session-monitor-coming"
      />
    </PluginGate>
  </div>
</template>
