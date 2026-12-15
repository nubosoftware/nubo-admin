<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>()
</script>

<template>
  <div class="flex items-start justify-between gap-4 pb-4">
    <div class="min-w-0">
      <h1 class="text-2xl font-semibold tracking-tight">
        {{ title }}
      </h1>
      <p
        v-if="subtitle"
        class="text-sm text-muted-foreground"
      >
        {{ subtitle }}
      </p>
    </div>
    <div
      v-if="$slots.actions"
      class="flex shrink-0 items-center gap-2"
    >
      <slot name="actions" />
    </div>
  </div>
</template>
