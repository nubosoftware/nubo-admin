<script setup lang="ts">
import { computed } from 'vue'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * One-line text cut with an ellipsis; the full text in a tooltip (hover or keyboard focus). Blank text → `empty`,
 * muted, no tooltip. The full text stays in the DOM (screen readers read it whole).
 */
const props = withDefaults(defineProps<{ text?: string | null; empty?: string; maxWidth?: string; dataTest?: string }>(), {
  text: '',
  empty: '',
  maxWidth: '200px',
  dataTest: undefined,
})
const full = computed(() => (typeof props.text === 'string' ? props.text.trim() : ''))
</script>

<template>
  <TooltipProvider
    v-if="full"
    :delay-duration="300"
  >
    <Tooltip>
      <TooltipTrigger as-child>
        <span
          class="block truncate"
          :style="{ maxWidth }"
          tabindex="0"
          :data-test="dataTest"
        >{{ full }}</span>
      </TooltipTrigger>
      <TooltipContent
        class="max-w-md text-start break-words whitespace-pre-line"
        :data-test="dataTest ? `${dataTest}-tooltip` : undefined"
      >
        {{ full }}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
  <span
    v-else
    class="text-muted-foreground"
    :data-test="dataTest ? `${dataTest}-empty` : undefined"
  >{{ empty }}</span>
</template>
