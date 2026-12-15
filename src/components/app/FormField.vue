<script setup lang="ts">
import { FormControl, FormField as VeeField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'

withDefaults(
  defineProps<{ name: string; label: string; type?: string; readonly?: boolean; dataTest: string }>(),
  { type: 'text', readonly: false },
)
</script>

<template>
  <VeeField
    v-slot="{ componentField }"
    :name="name"
  >
    <FormItem>
      <FormLabel>{{ label }}</FormLabel>
      <FormControl>
        <Input
          v-bind="componentField"
          :type="type"
          :readonly="readonly"
          :data-test="dataTest"
        />
      </FormControl>
      <FormMessage :data-test="`${dataTest}-error`" />
    </FormItem>
  </VeeField>
</template>
