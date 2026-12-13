<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * Labelled single-choice filter for the Syslog toolbar (ruling §7.8-21). The first option ("All") clears it.
 * A native select: keyboard and screen-reader behaviour for free, and no portal.
 */
defineProps<{ label: string; options: { value: string; label: string }[]; dataTest: string }>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const id = `logs-filter-${useId()}`
</script>

<template>
  <div class="flex flex-col gap-1">
    <label
      :for="id"
      class="text-xs font-medium text-muted-foreground"
    >{{ label }}</label>
    <select
      :id="id"
      v-model="model"
      :data-test="dataTest"
      class="border-input dark:bg-input/30 h-9 w-44 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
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
