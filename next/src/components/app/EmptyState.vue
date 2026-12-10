<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon?: Component; title: string; description?: string }>()
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-2 py-12 text-center">
    <component
      :is="icon"
      v-if="icon"
      class="size-10 text-muted-foreground"
    />
    <h3 class="text-lg font-medium">
      {{ title }}
    </h3>
    <p
      v-if="description"
      class="max-w-sm text-sm text-muted-foreground"
    >
      {{ description }}
    </p>
    <div
      v-if="$slots.action"
      class="mt-2"
    >
      <slot name="action" />
    </div>
  </div>
</template>
