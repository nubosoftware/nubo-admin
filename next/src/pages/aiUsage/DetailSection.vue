<script setup lang="ts">
/** A titled block of a details dialog. */
defineProps<{ title: string; dataTest?: string }>()
</script>

<template>
  <section
    class="rounded-lg border p-4"
    :data-test="dataTest"
  >
    <h3 class="mb-3 text-sm font-medium">
      {{ title }}
    </h3>
    <slot />
  </section>
</template>
