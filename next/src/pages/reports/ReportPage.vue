<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { FileQuestion } from 'lucide-vue-next'
import EmptyState from '@/components/app/EmptyState.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { findReport } from './catalogue'
import ReportView from './ReportView.vue'

const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()
const ui = useUiStore()
const code = computed(() => String(route.params.reportCode ?? ''))
const report = computed(() => findReport(code.value))

watchEffect(() => {
  const crumbs = [{ title: session.productName, to: '/' }, { title: t('Reports'), to: '/Reports' }]
  if (report.value) crumbs.push({ title: t(report.value.labelKey), to: `/Report/${encodeURIComponent(report.value.code)}` })
  ui.setBreadcrumbs(crumbs)
})
</script>

<template>
  <div data-test="report-page">
    <PageHeader :title="report ? t(report.labelKey) : t('Report not found')" />
    <!-- The menu's edition gate, on the route too (§6.8-17); the view (and its query) is not created when gated. -->
    <EnterpriseGate
      require-enterprise
      data-test="report-gate"
    >
      <!-- §6.8-9: an unknown code sends no request. -->
      <EmptyState
        v-if="!report"
        :icon="FileQuestion"
        :title="t('Report not found')"
        data-test="report-not-found"
      />
      <!-- Keyed by code: page state, range and query start fresh for each report (§6.8-15). -->
      <ReportView
        v-else
        :key="report.code"
        :report="report"
      />
    </EnterpriseGate>
  </div>
</template>
