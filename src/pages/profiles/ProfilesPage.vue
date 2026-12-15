<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'
import { usePageState } from '@/composables/usePageState'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import ProfilesListTab from './ProfilesListTab.vue'
import OnlineProfilesTab from './OnlineProfilesTab.vue'
import ApprovalsTab from './ApprovalsTab.vue'
import { CLIENT_SIZES, LIST_SIZES, defaultOpts, sanitizeOpts, type Opts } from './state'

const { t } = useI18n()
const session = useSessionStore()
useUiStore().setBreadcrumbs([
  { title: session.productName, to: '/' },
  { title: t('Profiles'), to: '/Profiles' },
])

interface PageData {
  options: Opts
  search: string
  approvalOptions: Opts
  onlineOptions: Opts
  tab: number
}

// Page state under page_data_ProfilesPage, same key and fields as the old page (inv §2.4).
const ps = usePageState<PageData>(
  'ProfilesPage',
  { options: defaultOpts(), search: '', approvalOptions: defaultOpts(), onlineOptions: defaultOpts(), tab: 0 },
  ['options', 'search', 'approvalOptions', 'onlineOptions', 'tab'],
  (v) => ({
    options: sanitizeOpts(v.options, LIST_SIZES),
    search: typeof v.search === 'string' ? v.search : '',
    approvalOptions: sanitizeOpts(v.approvalOptions, CLIENT_SIZES),
    onlineOptions: sanitizeOpts(v.onlineOptions, CLIENT_SIZES),
    tab: Number.isInteger(v.tab) && v.tab >= 0 && v.tab <= 2 ? v.tab : 0,
  }),
)

const onlineCount = ref<number>()
const approvalsCount = ref<number>()

const tabs = computed(() => [
  { id: 'list', label: t('Profile List'), count: undefined },
  { id: 'online', label: t('Online Profiles'), count: onlineCount.value },
  { id: 'approvals', label: t('Approvals'), count: approvalsCount.value },
])

// Chat context (inv §4.8-D): which tab is open; each tab registers its own section while it is mounted.
const TAB_IDS = ['list', 'online', 'approvals'] as const
usePageContext('page', () => ({ view: 'list', tab: TAB_IDS[ps.value.tab] ?? 'list', filters: { search: ps.value.search } }))
</script>

<template>
  <div data-test="profiles-page">
    <PageHeader :title="t('Profiles')" />
    <div
      role="tablist"
      class="mb-4 inline-flex gap-1 rounded-lg bg-muted p-1"
    >
      <button
        v-for="(tb, i) in tabs"
        :key="tb.id"
        type="button"
        role="tab"
        :aria-selected="ps.tab === i"
        :data-test="`profiles-tab-${tb.id}`"
        class="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm"
        @click="ps.tab = i"
      >
        {{ tb.label }}<span
          v-if="tb.count !== undefined"
          class="ms-1.5 text-xs text-muted-foreground"
        >{{ tb.count }}</span>
      </button>
    </div>
    <ProfilesListTab
      v-if="ps.tab === 0"
      v-model:options="ps.options"
      v-model:search="ps.search"
    />
    <OnlineProfilesTab
      v-else-if="ps.tab === 1"
      v-model:options="ps.onlineOptions"
      @count="onlineCount = $event"
    />
    <ApprovalsTab
      v-else
      v-model:options="ps.approvalOptions"
      @count="approvalsCount = $event"
    />
  </div>
</template>
