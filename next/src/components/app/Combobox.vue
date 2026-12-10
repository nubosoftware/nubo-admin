<script setup lang="ts">
import { computed, ref } from 'vue'
import { Input } from '@/components/ui/input'

/** Free-text field with preset suggestions. `normalize` runs on commit (blur / Enter / pick), `validate` returns an error text or null. */
const props = defineProps<{
  items: string[]
  placeholder?: string
  normalize?: (v: string) => string
  validate?: (v: string) => string | null
  dataTest: string
}>()
const model = defineModel<string>({ default: '' })
const open = ref(false)
const touched = ref(false)

const error = computed(() => (touched.value && props.validate ? props.validate(model.value) : null))
const norm = (v: string) => (props.normalize ? props.normalize(v) : v)

function commit(v: string) {
  model.value = norm(v)
  touched.value = true
  open.value = false
}
</script>

<template>
  <div class="relative space-y-1">
    <Input
      :model-value="model"
      :placeholder="placeholder"
      :aria-invalid="error ? true : undefined"
      :data-test="dataTest"
      autocomplete="off"
      @update:model-value="(v) => (model = String(v))"
      @focus="open = true"
      @blur="commit(model)"
      @keydown.enter.prevent="commit(model)"
      @keydown.esc="open = false"
    />
    <ul
      v-if="open && items.length"
      class="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border p-1 shadow-md"
      :data-test="`${dataTest}-list`"
    >
      <li
        v-for="it in items"
        :key="it"
        class="hover:bg-accent cursor-pointer rounded-sm px-2 py-1.5 text-sm"
        :data-test="`${dataTest}-option`"
        @mousedown.prevent="commit(it)"
      >
        {{ it }}
      </li>
    </ul>
    <p
      v-if="error"
      class="text-destructive text-sm"
      :data-test="`${dataTest}-error`"
    >
      {{ error }}
    </p>
  </div>
</template>
