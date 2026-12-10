<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '@/components/app/PageHeader.vue'

const { t } = useI18n()
</script>

<template>
  <div data-test="telephony-stub">
    <PageHeader :title="t('Telephony')" />
  </div>
</template>
