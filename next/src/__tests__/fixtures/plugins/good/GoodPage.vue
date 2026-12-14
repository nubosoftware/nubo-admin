<script setup lang="ts">
import { usePageContext, usePluginI18n } from '@/plugin-api'

const props = defineProps<{ id?: string }>()
const { t } = usePluginI18n()
usePageContext('good', () => ({ id: props.id ?? null }))
</script>

<template>
  <p data-test="good-page">
    {{ t('hello', { name: id ?? 'all' }) }} | {{ t('Dashboard') }}
  </p>
</template>
