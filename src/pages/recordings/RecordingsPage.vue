<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs from '@/components/app/PageTabs.vue'
import { usePageState } from '@/composables/usePageState'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import RecordingsTab from './RecordingsTab.vue'
import SettingsTab from './SettingsTab.vue'
import { TAB_SETTINGS, TAB_VIEW, defaultOpts, legacyId, restoreRange, sanitizeOpts, type Opts } from './state'

const { t } = useI18n()
const session = useSessionStore()
useUiStore().setBreadcrumbs([
  { title: session.productName, to: '/' },
  { title: t('Recordings'), to: '/Recordings' },
])

interface PageData {
  options: Opts
  search: string
  selectedDateRange: string
  fromDate: string
  toDate: string
  tab: number
}

// Page state under page_data_Recordings, same key and fields as the old page (inv §4.4).
const ps = usePageState<PageData>(
  'Recordings',
  { options: defaultOpts(), search: '', selectedDateRange: 'last_month', fromDate: '', toDate: '', tab: TAB_VIEW },
  ['options', 'search', 'selectedDateRange', 'fromDate', 'toDate', 'tab'],
  (v) => {
    const r = restoreRange(v.selectedDateRange, v.fromDate, v.toDate)
    return {
      options: sanitizeOpts(v.options),
      search: typeof v.search === 'string' ? v.search : '',
      selectedDateRange: legacyId(r.preset),
      fromDate: r.from ?? '',
      toDate: r.to ?? '',
      tab: v.tab === TAB_SETTINGS ? TAB_SETTINGS : TAB_VIEW,
    }
  },
)

const tab = computed({
  get: () => (ps.value.tab === TAB_SETTINGS ? 'settings' : 'recordings'),
  set: (v: string) => { ps.value.tab = v === 'settings' ? TAB_SETTINGS : TAB_VIEW },
})
const tabs = computed(() => [
  { value: 'recordings', label: t('View Recordings') },
  { value: 'settings', label: t('Settings') },
])
</script>

<template>
  <div data-test="recordings-page">
    <PageHeader :title="t('Recordings')" />
    <div class="rounded-xl border bg-card">
      <PageTabs
        v-model="tab"
        :tabs="tabs"
        data-test="rec-tab"
        class="border-b"
      />
      <div class="p-5">
        <RecordingsTab
          v-if="tab === 'recordings'"
          v-model:options="ps.options"
          v-model:search="ps.search"
          v-model:range-id="ps.selectedDateRange"
          v-model:from="ps.fromDate"
          v-model:to="ps.toDate"
        />
        <SettingsTab v-else />
      </div>
    </div>
  </div>
</template>
