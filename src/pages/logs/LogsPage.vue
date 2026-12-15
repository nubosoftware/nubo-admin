<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs from '@/components/app/PageTabs.vue'
import { usePageState } from '@/composables/usePageState'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import EventsTab from './EventsTab.vue'
import FilesTab from './FilesTab.vue'
import SyslogTab from './SyslogTab.vue'
import VersionsTab from './VersionsTab.vue'
import { PAGE_FIELDS, TABS, defaultPageData, sanitizePageData, tabIndex, tabOf, type LogsTab } from './state'

const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
// Follows locale and product name changes.
watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Logs'), to: '/Logs' }]))

// Syslog / Files / Versions are site-wide (`@/ r`): neither shown nor loaded otherwise (ruling §7.8-1/2).
const site = computed(() => session.checkPermission('@/', 'r'))

const ps = usePageState('Logs', defaultPageData(), PAGE_FIELDS, (v) => sanitizePageData(v, site.value))

// Also guarded here: a stored site-only tab never renders for an admin without `@/ r`.
const tab = computed<LogsTab>({
  get: () => tabOf(ps.value.tab, site.value),
  set: (v) => { ps.value.tab = tabIndex(v) },
})
const LABELS: Record<LogsTab, string> = { events: 'Events', syslog: 'Syslog', files: 'Files', versions: 'Versions' }
const tabs = computed(() => TABS.filter((x) => x === 'events' || site.value).map((x) => ({ value: x, label: t(LABELS[x]) })))

// Chat context (inv §4.8-D): the open tab and what this admin may view; each tab adds its own section.
usePageContext('page', () => ({
  view: 'logs',
  tab: tab.value,
  summary: { canViewSyslog: site.value, canViewFiles: site.value, canViewVersions: site.value },
}))
</script>

<template>
  <div data-test="logs-page">
    <PageHeader :title="t('Logs')" />
    <div class="rounded-xl border bg-card">
      <PageTabs
        v-model="tab"
        :tabs="tabs"
        data-test="logs-tab"
        class="border-b"
      />
      <div class="p-5">
        <EventsTab
          v-if="tab === 'events'"
          v-model="ps"
        />
        <template v-else-if="site">
          <SyslogTab
            v-if="tab === 'syslog'"
            v-model="ps"
          />
          <FilesTab
            v-else-if="tab === 'files'"
            v-model:options="ps.fileOptions"
          />
          <VersionsTab
            v-else-if="tab === 'versions'"
            v-model:options="ps.versionsOptions"
          />
        </template>
      </div>
    </div>
  </div>
</template>
