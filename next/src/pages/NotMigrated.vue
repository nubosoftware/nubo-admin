<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()
const title = computed(() => t((route.meta.titleKey as string) ?? String(route.name ?? '')))
const oldHref = computed(() => `/html/admin/#${route.fullPath}`)
</script>

<template>
  <div class="p-6 space-y-2">
    <h1 class="text-xl font-semibold">
      {{ title }}
    </h1>
    <p class="text-sm text-zinc-500">
      {{ t('Not migrated yet') }}
    </p>
    <a
      data-test="not-migrated"
      :href="oldHref"
      class="text-sm text-indigo-600 underline"
    >
      {{ t('Open in the current admin') }}
    </a>
  </div>
</template>
