<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'

// M3 route stub: the lane replaces it with the full page.
const { t } = useI18n()
</script>

<template>
  <PageHeader :title="t('Microsoft Entra ID')" />
</template>
