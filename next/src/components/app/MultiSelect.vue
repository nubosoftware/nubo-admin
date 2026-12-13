<script setup lang="ts" generic="T extends string | number">
import { computed, ref, useId, useTemplateRef } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { Check, ChevronDown, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { cn } from '@/lib/utils'

/**
 * Multiple choice with chips. Closed, it shows the first chip and "+N more"; open (the chevron, ArrowDown, typing or a
 * click in the field) it shows every chip and the option list, filtered by the typed text (substring, case-insensitive).
 * Values missing from `options` still show, as chips with the raw value. With `freeText`, Enter adds the typed text
 * when `validate` accepts it (else `invalidText` shows). Escape closes only the list; Backspace in an empty input
 * removes the last value.
 */
const props = withDefaults(
  defineProps<{
    options: { value: T; label: string }[]
    placeholder?: string
    clearable?: boolean
    freeText?: boolean
    validate?: (v: string) => boolean
    invalidText?: string
    disabled?: boolean
    dataTest?: string
  }>(),
  { placeholder: '', clearable: true, freeText: false, validate: undefined, invalidText: undefined, disabled: false, dataTest: 'multi-select' },
)
const model = defineModel<T[]>({ default: () => [] })
const { t } = useI18n()

const root = useTemplateRef<HTMLElement>('root')
const inputEl = useTemplateRef<HTMLInputElement>('input')
const open = ref(false)
const text = ref('')
const active = ref(-1)
const invalid = ref(false)
const listId = `ms-list-${useId()}`

const labelOf = (v: T) => props.options.find((o) => o.value === v)?.label ?? String(v)
const selected = (v: T) => model.value.includes(v)
const visible = computed(() => {
  const q = text.value.trim().toLowerCase()
  return props.options.filter((o) => !q || o.label.toLowerCase().includes(q))
})
const shown = computed(() => open.value && visible.value.length > 0)
const chips = computed(() => (open.value ? model.value : model.value.slice(0, 1)))
const more = computed(() => (open.value ? 0 : Math.max(0, model.value.length - 1)))

function close() {
  open.value = false
  active.value = -1
}
onClickOutside(root, close)

function toggleValue(v: T) {
  model.value = selected(v) ? model.value.filter((x) => x !== v) : [...model.value, v]
}
function remove(v: T) {
  model.value = model.value.filter((x) => x !== v)
}
function clear() {
  model.value = []
  text.value = ''
}
function onToggle() {
  if (props.disabled) return
  if (open.value) return close()
  open.value = true
  inputEl.value?.focus()
}
function onInput(e: Event) {
  text.value = (e.target as HTMLInputElement).value
  invalid.value = false
  open.value = true
  active.value = -1
}
function onDown() {
  if (!shown.value) {
    open.value = true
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
  const opt = shown.value && active.value >= 0 ? visible.value[active.value] : undefined
  if (opt) return toggleValue(opt.value)
  const v = text.value.trim()
  if (!v || !props.freeText) return
  if (props.validate && !props.validate(v)) {
    invalid.value = true
    return
  }
  if (!model.value.some((x) => String(x) === v)) model.value = [...model.value, v as T]
  text.value = ''
  invalid.value = false
}
function onBackspace() {
  if (!text.value && model.value.length) model.value = model.value.slice(0, -1)
}
function onEsc(e: KeyboardEvent) {
  // Only the list closes; a surrounding dialog stays open. With the list closed, Escape reaches the dialog.
  if (!open.value) return
  e.stopPropagation()
  e.preventDefault()
  close()
}
</script>

<template>
  <div
    ref="root"
    class="relative space-y-1"
    :data-test="`${dataTest}-root`"
  >
    <div
      :class="cn(
        'border-input dark:bg-input/30 flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border bg-transparent py-1 ps-2 pe-16 text-sm shadow-xs',
        'focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-3',
        invalid && 'border-destructive',
        disabled && 'pointer-events-none opacity-50',
      )"
      @click="!disabled && (open = true, inputEl?.focus())"
    >
      <span
        v-for="v in chips"
        :key="String(v)"
        class="bg-secondary text-secondary-foreground inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        :data-test="`${dataTest}-chip`"
      >
        <span
          class="truncate"
          :data-test="`${dataTest}-chip-label`"
        >{{ labelOf(v) }}</span>
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground rounded-full"
          :aria-label="t('Remove item', { label: labelOf(v) })"
          :disabled="disabled"
          :data-test="`${dataTest}-chip-remove`"
          @click.stop="remove(v)"
        >
          <X class="size-3" />
        </button>
      </span>
      <span
        v-if="more"
        class="text-muted-foreground text-xs"
        :data-test="`${dataTest}-more`"
      >{{ t('more-count', { n: more }) }}</span>
      <input
        ref="input"
        :value="text"
        :placeholder="model.length ? '' : placeholder"
        :disabled="disabled"
        :data-test="`${dataTest}-input`"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="shown"
        :aria-controls="listId"
        :aria-activedescendant="shown && active >= 0 ? `${listId}-${active}` : undefined"
        :aria-invalid="invalid ? true : undefined"
        autocomplete="off"
        class="placeholder:text-muted-foreground min-w-16 flex-1 bg-transparent py-0.5 outline-none"
        @input="onInput"
        @keydown.down.prevent="onDown"
        @keydown.up.prevent="onUp"
        @keydown.enter.prevent="onEnter"
        @keydown.backspace="onBackspace"
        @keydown.esc="onEsc"
      >
      <div class="absolute inset-y-0 end-0 flex h-9 items-center">
        <button
          v-if="clearable && model.length && !disabled"
          type="button"
          class="text-muted-foreground hover:text-foreground flex w-7 items-center justify-center"
          :aria-label="t('Clear')"
          :data-test="`${dataTest}-clear`"
          @click.stop="clear"
        >
          <X class="size-4" />
        </button>
        <button
          type="button"
          tabindex="-1"
          class="text-muted-foreground hover:text-foreground flex w-8 items-center justify-center"
          :aria-label="t('Show options')"
          :aria-controls="listId"
          :aria-expanded="shown"
          :data-test="`${dataTest}-toggle`"
          @mousedown.prevent="onToggle"
          @click.stop
        >
          <ChevronDown class="size-4" />
        </button>
      </div>
    </div>
    <ul
      v-if="shown"
      :id="listId"
      role="listbox"
      aria-multiselectable="true"
      class="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border p-1 shadow-md"
      :data-test="`${dataTest}-list`"
    >
      <!-- mousedown is prevented only to keep the input focused; the pick happens on click. -->
      <li
        v-for="(o, i) in visible"
        :id="`${listId}-${i}`"
        :key="String(o.value)"
        role="option"
        :aria-selected="selected(o.value)"
        class="hover:bg-accent flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm"
        :class="{ 'bg-accent': i === active }"
        :data-test="`${dataTest}-option`"
        @mousedown.prevent
        @click="toggleValue(o.value)"
      >
        <Check
          class="size-4 shrink-0"
          :class="selected(o.value) ? 'opacity-100' : 'opacity-0'"
        />
        <span class="truncate">{{ o.label }}</span>
      </li>
    </ul>
    <p
      v-if="invalid"
      class="text-destructive text-sm"
      :data-test="`${dataTest}-error`"
    >
      {{ invalidText ?? t('Invalid value') }}
    </p>
  </div>
</template>
