<script setup lang="ts" generic="P extends string = DatePreset">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import DatePicker from '@/components/app/DatePicker.vue'
import { CUSTOM_PRESET, presetRange, recordingsPresets, type DatePreset, type DateRange, type RangePreset } from '@/lib/dateRanges'

/**
 * Preset select + custom from/to dates. `presets` defaults to the Recordings list (`reportsPresets` / `logsPresets`
 * are the M3 lists). A pick emits `{ preset, from, to }` computed from a fresh `now` (or the `now` prop); pages call
 * `resolveRange` at fetch time for the exact bounds. A custom range with from after to shows an error and is not
 * emitted until it is fixed.
 */
const props = withDefaults(defineProps<{ modelValue: DateRange<P>; presets?: RangePreset[]; dataTest?: string; now?: Date }>(), {
  presets: () => recordingsPresets,
  dataTest: 'daterange',
  now: undefined,
})
const emit = defineEmits<{ 'update:modelValue': [v: DateRange<P>] }>()
const { t } = useI18n()

// The custom bounds as typed (kept while invalid, so the field shows what the admin entered).
const draft = ref({ from: props.modelValue.from ?? '', to: props.modelValue.to ?? '' })
const invalid = ref(false)
watch(
  () => [props.modelValue.from, props.modelValue.to] as const,
  ([from, to]) => {
    draft.value = { from: from ?? '', to: to ?? '' }
    invalid.value = false
  },
)

function pick(id: string) {
  invalid.value = false
  emit('update:modelValue', presetRange(id, props.presets, props.now ?? new Date(), props.modelValue) as DateRange<P>)
}
function setBound(k: 'from' | 'to', v: string) {
  draft.value = { ...draft.value, [k]: v }
  const { from, to } = draft.value
  invalid.value = !!from && !!to && from > to
  if (invalid.value) return
  emit('update:modelValue', { ...props.modelValue, preset: CUSTOM_PRESET as P, from, to })
}
</script>

<template>
  <div class="space-y-1">
    <div class="flex flex-wrap items-end gap-3">
      <Select
        :model-value="modelValue.preset"
        @update:model-value="(v) => pick(String(v))"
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
            v-for="p in presets"
            :key="p.id"
            :value="p.id"
          >
            {{ t(p.labelKey) }}
          </SelectItem>
        </SelectContent>
      </Select>
      <template v-if="modelValue.preset === CUSTOM_PRESET">
        <DatePicker
          :model-value="draft.from"
          :label="t('From')"
          :data-test="`${dataTest}-from`"
          @update:model-value="(v) => setBound('from', v)"
        />
        <DatePicker
          :model-value="draft.to"
          :label="t('To')"
          :data-test="`${dataTest}-to`"
          @update:model-value="(v) => setBound('to', v)"
        />
      </template>
    </div>
    <p
      v-if="invalid && modelValue.preset === CUSTOM_PRESET"
      class="text-destructive text-sm"
      role="alert"
      :data-test="`${dataTest}-error`"
    >
      {{ t('The start date must be on or before the end date') }}
    </p>
  </div>
</template>
