<script setup lang="ts">
withDefaults(
  defineProps<{ items: { label: string; value?: string | number | null; mono?: boolean }[]; columns?: 2 | 3 }>(),
  { columns: 2 },
)
</script>

<template>
  <dl
    class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2"
    :class="columns === 3 && 'lg:grid-cols-3'"
    data-test="description-list"
  >
    <div
      v-for="it in items"
      :key="it.label"
      class="min-w-0"
      data-test="description-item"
    >
      <dt class="text-muted-foreground text-xs">
        {{ it.label }}
      </dt>
      <dd
        class="truncate text-sm"
        :class="it.mono && 'font-mono'"
      >
        {{ it.value === undefined || it.value === null || it.value === '' ? '—' : it.value }}
      </dd>
    </div>
  </dl>
</template>
