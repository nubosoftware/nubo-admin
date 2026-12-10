<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'

/**
 * Free-text field with preset suggestions. `normalize` runs on commit (blur / Enter / pick), `validate` returns an
 * error text or null. The list opens only on intent (the chevron, ArrowDown or typing), never on focus, so it does
 * not cover the controls below it; typing filters it (prefix match; the chevron and ArrowDown show every preset)
 * and Escape closes only the list.
 */
const props = defineProps<{
  items: string[]
  placeholder?: string
  normalize?: (v: string) => string
  validate?: (v: string) => string | null
  dataTest: string
}>()
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const open = ref(false)
const touched = ref(false)
const active = ref(-1)
/** True while the list was opened by typing: then it shows only the presets that start with the text. */
const filtering = ref(false)
const listId = `cb-list-${useId()}`

const error = computed(() => (touched.value && props.validate ? props.validate(model.value) : null))
const norm = (v: string) => (props.normalize ? props.normalize(v) : v)
const visible = computed(() => {
  const m = filtering.value ? model.value.trim().toLowerCase() : ''
  return props.items.filter((i) => !m || i.toLowerCase().startsWith(m))
})
const shown = computed(() => open.value && visible.value.length > 0)

function close() {
  open.value = false
  active.value = -1
}
function commit(v: string) {
  model.value = norm(v)
  touched.value = true
  close()
}
function onInput(v: string | number) {
  model.value = String(v)
  open.value = true
  filtering.value = true
  active.value = -1
}
function toggle() {
  if (open.value) return close()
  open.value = true
  filtering.value = false
}
function onDown() {
  if (!shown.value) {
    open.value = true
    filtering.value = false
    active.value = -1
    return
  }
  active.value = (active.value + 1) % visible.value.length
}
function onUp() {
  if (!shown.value) return
  active.value = active.value <= 0 ? visible.value.length - 1 : active.value - 1
}
function onEnter() {
  const pick = shown.value && active.value >= 0 ? visible.value[active.value] : undefined
  commit(pick ?? model.value)
}
function onEsc(e: KeyboardEvent) {
  // Only the list closes; a surrounding dialog stays open. With the list closed, Escape reaches the dialog.
  if (!shown.value) return
  e.stopPropagation()
  e.preventDefault()
  close()
}
</script>

<template>
  <div class="relative space-y-1">
    <div class="relative">
      <Input
        :model-value="model"
        :placeholder="placeholder"
        :aria-invalid="error ? true : undefined"
        :data-test="dataTest"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="shown"
        :aria-controls="listId"
        :aria-activedescendant="shown && active >= 0 ? `${listId}-${active}` : undefined"
        autocomplete="off"
        class="pe-9"
        @update:model-value="onInput"
        @blur="commit(model)"
        @keydown.down.prevent="onDown"
        @keydown.up.prevent="onUp"
        @keydown.enter.prevent="onEnter"
        @keydown.esc="onEsc"
      />
      <button
        type="button"
        tabindex="-1"
        class="text-muted-foreground hover:text-foreground absolute inset-y-0 end-0 flex w-9 items-center justify-center"
        :aria-label="t('Show presets')"
        :aria-controls="listId"
        :aria-expanded="shown"
        :data-test="`${dataTest}-toggle`"
        @mousedown.prevent="toggle"
      >
        <ChevronDown class="size-4" />
      </button>
    </div>
    <ul
      v-if="shown"
      :id="listId"
      role="listbox"
      class="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border p-1 shadow-md"
      :data-test="`${dataTest}-list`"
    >
      <!-- mousedown is prevented only to keep the input focused; the pick happens on click. -->
      <li
        v-for="(it, i) in visible"
        :id="`${listId}-${i}`"
        :key="it"
        role="option"
        :aria-selected="i === active"
        class="hover:bg-accent cursor-pointer rounded-sm px-2 py-1.5 text-sm"
        :class="{ 'bg-accent': i === active }"
        :data-test="`${dataTest}-option`"
        @mousedown.prevent
        @click="commit(it)"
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
