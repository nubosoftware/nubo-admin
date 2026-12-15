<script setup lang="ts">
import { ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    dataTest: string
    /**
     * Shortest non-empty query emitted (useDebouncedSearch `minLength`). Default 1: client-side tables filter on
     * every keystroke. Pass 2 for a server search (old admin parity, SysAid 13821 GAP-A20/B23).
     */
    minLength?: number
  }>(),
  { placeholder: undefined, minLength: 1 },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()

const text = ref(props.modelValue)
// The value this toolbar emitted last: when the parent hands it back, the box keeps what was typed (a query shorter
// than minLength is emitted as '' but stays in the box, e.g. "ab" → Backspace → "a").
let emitted: string | null = null
watch(() => props.modelValue, (v) => {
  if (v === emitted) return
  emitted = null
  if (v !== text.value) text.value = v
})
useDebouncedSearch(text, (q) => { emitted = q; emit('update:modelValue', q) }, { minLength: props.minLength })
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
