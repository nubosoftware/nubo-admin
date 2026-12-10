<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * Two-stage upload progress (inv §1.3): the browser upload fills 0-50 %, the server's processing 50-100 %.
 * `pct` is the progress inside the current phase (0-100).
 */
const props = defineProps<{ phase: 'upload' | 'server' | 'done' | 'error'; pct: number; message?: string }>()
const { t } = useI18n()

const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0))
const overall = computed(() => {
  if (props.phase === 'done') return 100
  if (props.phase === 'server') return Math.round(50 + clamp(props.pct) / 2)
  return Math.round(clamp(props.pct) / 2)
})
const text = computed(() => {
  if (props.message) return props.message
  if (props.phase === 'upload') return t('Uploading')
  if (props.phase === 'server') return t('Processing on server')
  if (props.phase === 'done') return t('Upload complete')
  return t('Upload failed')
})
</script>

<template>
  <div
    class="space-y-1"
    data-test="upload-progress"
  >
    <div
      class="bg-muted h-2 w-full overflow-hidden rounded-full"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="overall"
    >
      <div
        data-test="upload-progress-bar"
        class="h-full transition-[width]"
        :class="phase === 'error' ? 'bg-destructive' : 'bg-primary'"
        :style="{ width: `${overall}%` }"
      />
    </div>
    <p
      data-test="upload-progress-text"
      class="text-sm"
      :class="phase === 'error' ? 'text-destructive' : 'text-muted-foreground'"
    >
      {{ text }}
    </p>
  </div>
</template>
