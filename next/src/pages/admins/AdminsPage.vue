<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'

const { t } = useI18n()
</script>

<template>
  <div data-test="admins-stub">
    <PageHeader :title="t('Administrators')" />
  </div>
</template>
