<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Slider } from '@/components/ui/slider'

/**
 * Two-thumb range slider (default 0–100, AI Usage "Confidence Range"). Dragging moves the thumbs locally; the new range
 * is emitted once, on commit (pointer up / each keyboard step), so a fetch is not fired per pixel.
 */
const props = withDefaults(
  defineProps<{ modelValue: [number, number]; min?: number; max?: number; step?: number; disabled?: boolean; dataTest?: string }>(),
  { min: 0, max: 100, step: 1, disabled: false, dataTest: undefined },
)
const emit = defineEmits<{ 'update:modelValue': [value: [number, number]] }>()
const { t } = useI18n()

const local = ref<number[]>([...props.modelValue])
watch(
  () => props.modelValue,
  (v) => (local.value = [...v]),
)
function commit(v: number[] | undefined) {
  if (!v || v.length !== 2) return
  emit('update:modelValue', [v[0]!, v[1]!])
}
</script>

<template>
  <div
    class="flex items-center gap-3"
    :data-test="dataTest"
  >
    <Slider
      v-model="local"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      :min-steps-between-thumbs="0"
      :thumb-labels="[t('Minimum'), t('Maximum')]"
      class="min-w-32 flex-1"
      @value-commit="commit"
    />
    <span
      class="text-muted-foreground shrink-0 text-sm tabular-nums"
      :data-test="dataTest ? `${dataTest}-value` : undefined"
    >{{ local[0] }} – {{ local[1] }}</span>
  </div>
</template>
