<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * Labelled single-choice toolbar filter (native select: keyboard and screen readers for free). "All" (empty value)
 * clears it. Options carry the real values the server compares (ruling B9).
 */
withDefaults(defineProps<{ label: string; options: { value: string; label: string }[]; dataTest: string; disabled?: boolean; title?: string }>(), {
  disabled: false,
  title: undefined,
})
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const id = `ai-filter-${useId()}`
</script>

<template>
  <div class="flex flex-col gap-1">
    <label
      :for="id"
      class="text-muted-foreground text-xs font-medium"
    >{{ label }}</label>
    <select
      :id="id"
      v-model="model"
      :disabled="disabled"
      :title="title"
      :data-test="dataTest"
      class="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-44 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <option value="">
        {{ t('All') }}
      </option>
      <option
        v-for="o in options"
        :key="o.value"
        :value="o.value"
      >
        {{ o.label }}
      </option>
    </select>
  </div>
</template>
