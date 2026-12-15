<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import UploadProgress from '@/components/app/UploadProgress.vue'
import type { UploadStage } from './useAppUpload'

defineProps<{ stage: UploadStage; pct: number; message: string; packageName?: string; dataTest: string }>()
const emit = defineEmits<{ goto: [] }>()
const { t } = useI18n()
</script>

<template>
  <div
    v-if="stage !== 'idle'"
    class="space-y-2"
    :data-test="`${dataTest}-status`"
  >
    <UploadProgress
      :phase="stage"
      :pct="pct"
      :message="message"
    />
    <Button
      v-if="stage === 'done' && packageName"
      variant="outline"
      :data-test="`${dataTest}-goto`"
      @click="emit('goto')"
    >
      {{ t('Go to App') }}
    </Button>
  </div>
</template>
