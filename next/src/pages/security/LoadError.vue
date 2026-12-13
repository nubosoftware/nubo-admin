<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'

// A failed GET (non-403): the tab's Save stays disabled; Retry reloads.
defineProps<{ dataTest: string }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>

<template>
  <div
    class="mb-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/35 px-4 py-2.5 text-sm"
    :data-test="`${dataTest}-load-error`"
  >
    <span class="text-destructive">{{ t('Could not load the settings') }}</span>
    <Button
      variant="outline"
      size="sm"
      :data-test="`${dataTest}-retry`"
      @click="$emit('retry')"
    >
      {{ t('Retry') }}
    </Button>
  </div>
</template>
