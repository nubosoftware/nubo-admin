<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** An icon button with a tooltip; the label is also its aria-label. */
defineOptions({ inheritAttrs: false })
defineProps<{ label: string; disabled?: boolean; variant?: 'ghost' | 'default' | 'destructive' | 'outline' }>()
defineEmits<{ click: [e: MouseEvent] }>()
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button
        :variant="variant ?? 'ghost'"
        size="icon"
        class="size-8"
        :aria-label="label"
        :disabled="disabled"
        v-bind="$attrs"
        @click="$emit('click', $event)"
      >
        <slot />
      </Button>
    </TooltipTrigger>
    <TooltipContent>{{ label }}</TooltipContent>
  </Tooltip>
</template>
