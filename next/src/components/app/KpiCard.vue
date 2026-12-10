<script setup lang="ts">
import { computed, type Component } from 'vue'
import { Card } from '@/components/ui/card'

const props = defineProps<{
  title: string
  value: string | number
  suffix?: string
  hint?: string
  icon?: Component
  progress?: number
  tone?: 'ok' | 'warn' | 'bad' | 'neutral'
}>()

const pct = computed(() => Math.max(0, Math.min(100, props.progress ?? 0)))
const bar = computed(
  () =>
    ({ ok: 'bg-success', warn: 'bg-warning', bad: 'bg-destructive', neutral: 'bg-primary' })[
      props.tone ?? 'neutral'
    ],
)
</script>

<template>
  <Card
    class="gap-2 p-4"
    :data-tone="tone"
  >
    <div class="flex items-center justify-between text-sm text-muted-foreground">
      <span>{{ title }}</span>
      <component
        :is="icon"
        v-if="icon"
        class="size-4"
        aria-hidden="true"
      />
    </div>
    <div class="flex items-baseline gap-1.5">
      <span
        class="text-2xl font-semibold tabular-nums"
        data-test="kpi-value"
      >{{ value }}</span>
      <span
        v-if="suffix"
        class="text-sm text-muted-foreground"
      >{{ suffix }}</span>
    </div>
    <div
      v-if="progress !== undefined"
      class="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div
        class="h-full rounded-full"
        :class="bar"
        :style="{ width: pct + '%' }"
        data-test="kpi-progress"
      />
    </div>
    <p
      v-if="hint"
      class="text-xs text-muted-foreground"
    >
      {{ hint }}
    </p>
  </Card>
</template>
