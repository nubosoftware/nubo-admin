<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs from '@/components/app/PageTabs.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { usePageState } from '@/composables/usePageState'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import AlertsTab from './AlertsTab.vue'
import AuthKeysTab from './AuthKeysTab.vue'
import MonitorSettingsTab from './MonitorSettingsTab.vue'
import SessionListTab from './SessionListTab.vue'
import { PAGE_FIELDS, TABS, defaultPageData, sanitizePageData, tabIndex, tabOf, type MonitorTab } from './state'

// Session Monitor (inv §1): the session-monitor plugin's recorded sessions, ingestion keys, alerts and settings.
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

watchEffect(() =>
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Session Monitor'), to: '/SessionMonitor' }]),
)

const ps = usePageState('SessionMonitorList', defaultPageData(), PAGE_FIELDS, (v) => sanitizePageData(v))

const tab = computed<MonitorTab>({
  get: () => tabOf(ps.value.tab),
  set: (v) => {
    ps.value.tab = tabIndex(v)
  },
})
const LABELS: Record<MonitorTab, string> = { list: 'Session List', keys: 'Auth Keys', alerts: 'Alerts', settings: 'Settings' }
const tabs = computed(() => TABS.map((x) => ({ value: x, label: t(LABELS[x]) })))

/** A plugin 404 (inactive/unloaded) or 403 from any tab's load replaces the page with the gate's EmptyState. */
const gateError = ref<unknown>()
const onGateError = (e: unknown) => {
  gateError.value = e
}

// Chat context: each tab registers its own section (only the open tab is mounted).
</script>

<template>
  <div data-test="session-monitor-page">
    <PageHeader :title="t('Session Monitor')" />
    <PluginGate
      plugin="session-monitor"
      require-site-admin
      :display-name="t('Session monitoring')"
      :error="gateError"
      data-test="session-monitor-gate"
    >
      <div class="rounded-xl border bg-card">
        <PageTabs
          v-model="tab"
          :tabs="tabs"
          data-test="sm-tab"
          class="border-b"
        />
        <div class="p-5">
          <SessionListTab
            v-if="tab === 'list'"
            v-model="ps"
            @gate-error="onGateError"
          />
          <AuthKeysTab
            v-else-if="tab === 'keys'"
            @gate-error="onGateError"
          />
          <AlertsTab
            v-else-if="tab === 'alerts'"
            v-model:options="ps.alertOptions"
            @gate-error="onGateError"
          />
          <MonitorSettingsTab
            v-else
            @gate-error="onGateError"
          />
        </div>
      </div>
    </PluginGate>
  </div>
</template>
