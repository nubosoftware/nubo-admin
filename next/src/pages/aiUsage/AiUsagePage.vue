<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs from '@/components/app/PageTabs.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import { listAiServiceNames } from '@/api/aiUsage'
import { usePageContext } from '@/composables/usePageContext'
import { usePageState } from '@/composables/usePageState'
import { CUSTOM_PRESET, monitorPresets, type DateRange } from '@/lib/dateRanges'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import AiExposuresTab from './AiExposuresTab.vue'
import AiPromptsTab from './AiPromptsTab.vue'
import AiRegistryTab from './AiRegistryTab.vue'
import AiSessionsTab from './AiSessionsTab.vue'
import AiSettingsTab from './AiSettingsTab.vue'
import AiViolationsTab from './AiViolationsTab.vue'
import {
  FINDING_TABS,
  OPTS_KEY,
  PAGE_FIELDS,
  TABS,
  defaultPageData,
  isFindingTab,
  sanitizePageData,
  tabIndex,
  tabOf,
  type AiPageData,
  type AiTab,
} from './state'

const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

watchEffect(() =>
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('AI Usage Monitor'), to: '/AIUsage' }]),
)

const active = computed(() => session.activePlugins.includes('session-monitor'))
// PluginGate's `require-site-admin` predicate: queries outside the gate run only when its slot would render.
const canView = computed(() => active.value && session.checkPermission('@/', 'rw'))

// Old key and component name (inv §3.6); stored values are sanitised.
const ps = usePageState<AiPageData>('AIUsageMonitor', defaultPageData(), PAGE_FIELDS, (v) => sanitizePageData(v))

const tab = computed<AiTab>({
  get: () => tabOf(ps.value.tab),
  set: (v) => {
    ps.value = { ...ps.value, tab: tabIndex(v) }
  },
})
const LABELS: Record<AiTab, string> = {
  sessions: 'ai-tab-sessions',
  violations: 'ai-tab-violations',
  prompts: 'ai-tab-prompts',
  exposures: 'ai-tab-exposures',
  registry: 'ai-tab-registry',
  settings: 'Settings',
}
const tabs = computed(() => TABS.map((x) => ({ value: x, label: t(LABELS[x]) })))
const findings = computed(() => isFindingTab(tab.value))

// One range for tabs 1–4 (ruling B8): a change starts each of them again at page 1, in the same update (one fetch).
const range = computed<DateRange<string>>(() => ({ preset: ps.value.selectedDateRange, from: ps.value.fromDate, to: ps.value.toDate }))
function onRange(r: DateRange<string>) {
  const custom = r.preset === CUSTOM_PRESET
  const next: AiPageData = {
    ...ps.value,
    selectedDateRange: r.preset,
    ...(custom ? { fromDate: r.from ?? ps.value.fromDate, toDate: r.to ?? ps.value.toDate } : {}),
  }
  for (const f of FINDING_TABS) next[OPTS_KEY[f]] = { ...next[OPTS_KEY[f]], page: 1 }
  ps.value = next
}

// Registry names for the AI Service / Service Name filters (A6); an empty registry (or an error) → no options.
const names = useQuery({
  queryKey: computed(() => ['aiUsage', 'serviceNames', session.mainDomain]),
  queryFn: listAiServiceNames,
  enabled: computed(() => canView.value && findings.value),
  staleTime: 60_000,
})
const serviceOptions = computed(() => (names.data.value ?? []).map((n) => ({ value: n, label: n })))

usePageContext('page', () => ({ tab: tab.value, summary: { currentTab: tab.value, pluginActive: active.value } }))
</script>

<template>
  <div data-test="ai-usage-page">
    <PageHeader :title="t('AI Usage Monitor')" />
    <PluginGate
      plugin="session-monitor"
      require-site-admin
      :display-name="t('Session monitoring')"
      data-test="ai-usage-gate"
    >
      <div class="rounded-xl border bg-card">
        <PageTabs
          v-model="tab"
          :tabs="tabs"
          data-test="ai-tab"
          class="border-b"
        />
        <div
          v-if="findings"
          class="flex flex-wrap items-end gap-x-4 gap-y-1 px-5 pt-5"
          data-test="ai-toolbar"
        >
          <DateRangeSelect
            :model-value="range"
            :presets="monitorPresets"
            data-test="ai-range"
            @update:model-value="onRange"
          />
          <!-- The plugin ignores `from` on these tabs (ruling 3.8-S3, server follow-up). -->
          <p
            v-if="tab !== 'sessions'"
            class="text-muted-foreground pb-2 text-xs"
            data-test="ai-range-caption"
          >
            {{ t('Shows findings up to the end of the range') }}
          </p>
        </div>
        <div class="p-5">
          <AiSessionsTab
            v-if="tab === 'sessions'"
            v-model="ps"
            :service-options="serviceOptions"
          />
          <AiViolationsTab
            v-else-if="tab === 'violations'"
            v-model="ps"
            :service-options="serviceOptions"
          />
          <AiPromptsTab
            v-else-if="tab === 'prompts'"
            v-model="ps"
            :service-options="serviceOptions"
          />
          <AiExposuresTab
            v-else-if="tab === 'exposures'"
            v-model="ps"
            :service-options="serviceOptions"
          />
          <AiRegistryTab v-else-if="tab === 'registry'" />
          <AiSettingsTab v-else />
        </div>
      </div>
    </PluginGate>
  </div>
</template>
