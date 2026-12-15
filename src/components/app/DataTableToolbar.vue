<script setup lang="ts">
import { ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'

const props = defineProps<{ modelValue: string; placeholder?: string; dataTest: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()

const text = ref(props.modelValue)
watch(() => props.modelValue, (v) => { if (v !== text.value) text.value = v })
useDebouncedSearch(text, (q) => emit('update:modelValue', q))
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <div class="relative w-64 max-w-full">
      <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <Input
        v-model="text"
        :data-test="`${dataTest}-search`"
        :placeholder="placeholder ?? t('Search')"
        class="pl-8"
      />
    </div>
    <div class="ms-auto flex items-center gap-2">
      <slot />
    </div>
  </div>
</template>
