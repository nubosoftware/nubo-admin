<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { Sparkles } from 'lucide-vue-next'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Stub (M4 Task 2); lane C fills the shell and tabs 0–3 (inv §3), rendering AiRegistryTab / AiSettingsTab (lane E).
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

watchEffect(() =>
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('AI Usage Monitor'), to: '/AIUsage' }]),
)
</script>

<template>
  <div data-test="ai-usage-page">
    <PageHeader :title="t('AI Usage Monitor')" />
    <PluginGate
      plugin="session-monitor"
      :display-name="t('Session monitoring')"
      data-test="ai-usage-gate"
    >
      <EmptyState
        :icon="Sparkles"
        :title="t('Coming soon')"
        data-test="ai-usage-coming"
      />
    </PluginGate>
  </div>
</template>
