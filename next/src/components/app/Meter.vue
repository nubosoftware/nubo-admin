<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { cn } from '@/lib/utils'
import { meterTone, toneClass } from '@/lib/tones'

/**
 * A 0–100 bar (confidence): ≥ 80 ok, ≥ 60 warn, else bad; label "NN%". A numeric string is parsed ("85"); missing or
 * non-numeric → "N/A". The value is already a percentage: convert a DB 0–1 confidence with `confidencePct` first.
 */
const props = withDefaults(defineProps<{ value?: number | string | null; showLabel?: boolean; dataTest?: string }>(), {
  value: null,
  showLabel: true,
  dataTest: undefined,
})
const { t } = useI18n()
const pct = computed(() => {
  const v = props.value
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null
})
const tone = computed(() => (pct.value === null ? 'neutral' : meterTone(pct.value)))
const sub = (s: string) => (props.dataTest ? `${props.dataTest}-${s}` : undefined)
</script>

<template>
  <span
    class="inline-flex items-center gap-2"
    :data-tone="tone"
    :data-test="dataTest"
  >
    <template v-if="pct !== null">
      <span
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(pct)"
        class="bg-muted relative h-1.5 w-24 overflow-hidden rounded-full"
      >
        <span
          :class="cn('absolute inset-y-0 start-0 rounded-full', toneClass(tone).bar)"
          :style="{ width: `${pct}%` }"
          :data-test="sub('bar')"
        />
      </span>
      <span
        v-if="showLabel"
        class="text-sm tabular-nums"
        :data-test="sub('label')"
      >{{ Math.round(pct) }}%</span>
    </template>
    <span
      v-else
      class="text-muted-foreground text-sm"
    >{{ t('N/A') }}</span>
  </span>
</template>
