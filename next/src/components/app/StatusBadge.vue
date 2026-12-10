<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ tone: 'ok' | 'warn' | 'bad' | 'neutral'; label: string }>()

const dot = computed(
  () =>
    ({
      ok: 'bg-success',
      warn: 'bg-warning',
      bad: 'bg-destructive',
      neutral: 'bg-muted-foreground',
    })[props.tone],
)
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 text-sm"
    :data-tone="tone"
  >
    <span
      class="size-2 rounded-full"
      :class="dot"
      aria-hidden="true"
    />
    {{ label }}
  </span>
</template>
