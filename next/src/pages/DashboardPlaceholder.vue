<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
</script>

<template>
  <div
    data-test="dashboard-placeholder"
    class="p-6"
  >
    <h1 class="text-xl font-semibold">
      {{ t('Dashboard') }}
    </h1>
  </div>
</template>
