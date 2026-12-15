<script setup lang="ts">
defineProps<{ label: string; value?: string | number; dataTest: string }>()
</script>

<template>
  <div class="grid gap-1">
    <span class="text-sm font-medium">{{ label }}</span>
    <div
      class="min-h-9 rounded-md border bg-muted/40 px-3 py-2 text-sm"
      :data-test="dataTest"
    >
      <slot>{{ value }}</slot>
    </div>
  </div>
</template>
