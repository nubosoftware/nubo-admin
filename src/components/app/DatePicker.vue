<script setup lang="ts">
import { Input } from '@/components/ui/input'

/** ISO `YYYY-MM-DD` date field (native picker). */
defineProps<{ label?: string; dataTest: string; min?: string; max?: string }>()
const model = defineModel<string>({ default: '' })
</script>

<template>
  <label class="block space-y-1">
    <span
      v-if="label"
      class="text-sm font-medium"
    >{{ label }}</span>
    <Input
      v-model="model"
      type="date"
      :min="min"
      :max="max"
      :data-test="dataTest"
    />
  </label>
</template>
