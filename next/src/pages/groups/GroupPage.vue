<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'

const { t } = useI18n()
</script>

<template>
  <div data-test="group-stub">
    <PageHeader :title="t('Group')" />
  </div>
</template>
