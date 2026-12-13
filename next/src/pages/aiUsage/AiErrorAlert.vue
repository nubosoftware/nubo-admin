<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CircleAlert } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

/** The in-tab load error with Retry (the server's `{error}` text when it sent one). */
defineProps<{ text: string; dataTest: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>

<template>
  <Alert
    variant="destructive"
    role="alert"
    class="mb-3"
    :data-test="dataTest"
  >
    <CircleAlert />
    <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
      <span>{{ text }}</span>
      <Button
        variant="outline"
        size="sm"
        :data-test="`${dataTest}-retry`"
        @click="emit('retry')"
      >
        {{ t('Retry') }}
      </Button>
    </AlertDescription>
  </Alert>
</template>
