<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import DatePicker from '@/components/app/DatePicker.vue'
import { computeRange, DATE_PRESETS, type DatePreset, type DateRange } from '@/lib/dateRanges'

const props = withDefaults(defineProps<{ modelValue: DateRange; dataTest?: string; now?: Date }>(), { dataTest: 'daterange', now: undefined })
const emit = defineEmits<{ 'update:modelValue': [v: DateRange] }>()
const { t } = useI18n()

function pick(preset: DatePreset) {
  emit('update:modelValue', computeRange(preset, props.now ?? new Date(), props.modelValue))
}
const setBound = (k: 'from' | 'to', v: string) => emit('update:modelValue', { ...props.modelValue, preset: 'custom', [k]: v })
</script>

<template>
  <div class="flex flex-wrap items-end gap-3">
    <Select
      :model-value="modelValue.preset"
      @update:model-value="(v) => pick(v as DatePreset)"
    >
      <SelectTrigger
        class="w-48"
        :data-test="`${dataTest}-preset`"
        :aria-label="t('Time Period')"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem
          v-for="p in DATE_PRESETS"
          :key="p.id"
          :value="p.id"
        >
          {{ t(p.label) }}
        </SelectItem>
      </SelectContent>
    </Select>
    <template v-if="modelValue.preset === 'custom'">
      <DatePicker
        :model-value="modelValue.from ?? ''"
        :label="t('From')"
        :data-test="`${dataTest}-from`"
        @update:model-value="(v) => setBound('from', v)"
      />
      <DatePicker
        :model-value="modelValue.to ?? ''"
        :label="t('To')"
        :data-test="`${dataTest}-to`"
        @update:model-value="(v) => setBound('to', v)"
      />
    </template>
  </div>
</template>
