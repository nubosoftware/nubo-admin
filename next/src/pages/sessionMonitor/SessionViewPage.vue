<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { MonitorPlay } from 'lucide-vue-next'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Stub (M4 Task 2); lane B fills it (inv §2). Route param `id` = the memsy session id.
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

// "Session" while loading (ruling §2.8-13); lane B replaces it with the session title.
watchEffect(() =>
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Session Monitor'), to: '/SessionMonitor' },
    { title: t('Session') },
  ]),
)
</script>

<template>
  <div data-test="session-view-page">
    <PageHeader :title="t('Session')" />
    <PluginGate
      plugin="session-monitor"
      :display-name="t('Session monitoring')"
      data-test="session-view-gate"
    >
      <EmptyState
        :icon="MonitorPlay"
        :title="t('Coming soon')"
        data-test="session-view-coming"
      />
    </PluginGate>
  </div>
</template>
