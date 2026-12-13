<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'
import { findReport } from './catalogue'

// M3 route stub: the lane replaces it with the full page.
const { t } = useI18n()
const route = useRoute()
const report = computed(() => findReport(String(route.params.reportCode ?? '')))
</script>

<template>
  <PageHeader :title="report ? t(report.labelKey) : t('Report not found')" />
</template>
