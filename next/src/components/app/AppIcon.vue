<script setup lang="ts">
import { ref, watch } from 'vue'
import { Package } from 'lucide-vue-next'

/**
 * App icon from the appstore. A missing icon (404) or an empty `src` shows a neutral rounded tile with a package glyph
 * instead of the browser's broken-image box (the old admin showed nothing).
 */
const props = withDefaults(defineProps<{ src?: string | null; size?: number; alt?: string }>(), { src: '', size: 40, alt: '' })
const failed = ref(false)
watch(() => props.src, () => (failed.value = false))
</script>

<template>
  <img
    v-if="src && !failed"
    :src="src"
    :width="size"
    :height="size"
    :alt="alt"
    class="shrink-0 rounded-md object-cover"
    :style="{ width: `${size}px`, height: `${size}px` }"
    @error="failed = true"
  >
  <div
    v-else
    class="bg-muted text-muted-foreground grid shrink-0 place-items-center rounded-md"
    :style="{ width: `${size}px`, height: `${size}px` }"
    :role="alt ? 'img' : undefined"
    :aria-label="alt || undefined"
    :aria-hidden="alt ? undefined : 'true'"
    data-fallback="true"
  >
    <Package :style="{ width: `${Math.round(size / 2)}px`, height: `${Math.round(size / 2)}px` }" />
  </div>
</template>
