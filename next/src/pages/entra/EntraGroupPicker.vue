<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Input } from '@/components/ui/input'
import { searchEntraGroups } from '@/api/entra'
import { errText, messageOr } from '@/lib/httpError'

export interface EntraGroup {
  id: string
  displayName: string
}

/**
 * Entra group search (old `v-autocomplete`, inv §1.2/§1.3): the first focus lists the first page (`search=""`, once),
 * typing searches after 300 ms, stale answers are dropped, a pick emits the group and clears the box. The kit's
 * AsyncAutocomplete only handles strings and has neither the first-page load nor the no-data row.
 */
const props = defineProps<{ disabled?: boolean; label: string }>()
const emit = defineEmits<{ pick: [EntraGroup] }>()
const { t } = useI18n()
const TOAST = { duration: 2000 }
const DEBOUNCE = 300

const text = ref('')
const items = ref<EntraGroup[]>([])
const loading = ref(false)
const loaded = ref(false)
const open = ref(false)
const active = ref(-1)
const listId = `entra-group-list-${useId()}`
const optionId = (i: number) => `${listId}-opt-${i}`
const activeId = computed(() => (open.value && active.value >= 0 && active.value < items.value.length ? optionId(active.value) : undefined))
let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0
// A new list resets the active option.
watch(items, () => (active.value = -1))

async function search(q: string) {
  const mine = ++seq
  loading.value = true
  try {
    const r = await searchEntraGroups(q)
    if (mine !== seq) return
    if (Number(r.status) === 1) {
      loaded.value = true
      items.value = r.groups ?? []
    } else {
      toast.error(messageOr(r.message, t('Error')), TOAST)
    }
  } catch (e) {
    if (mine === seq) toast.error(errText(e, t('Error')), TOAST)
  } finally {
    if (mine === seq) loading.value = false
  }
}

function onFocus() {
  open.value = true
  if (props.disabled || loaded.value || loading.value) return
  void search('')
}
function onInput(v: string | number) {
  text.value = String(v)
  open.value = true
  clearTimeout(timer)
  if (props.disabled) return
  timer = setTimeout(() => void search(text.value), DEBOUNCE)
}
/** ArrowUp/Down move the active option, Enter picks it, Escape closes the list. */
function onKeydown(e: KeyboardEvent) {
  if (props.disabled) return
  const n = items.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) {
      open.value = true
      return
    }
    if (!n) return
    const step = e.key === 'ArrowDown' ? 1 : -1
    active.value = active.value < 0 ? (step > 0 ? 0 : n - 1) : (active.value + step + n) % n
  } else if (e.key === 'Enter') {
    // Never submits a surrounding form.
    e.preventDefault()
    const g = open.value && active.value >= 0 ? items.value[active.value] : undefined
    if (g) pick(g)
  } else if (e.key === 'Escape') {
    if (open.value) {
      e.preventDefault()
      e.stopPropagation()
    }
    open.value = false
    active.value = -1
  }
}
function pick(g: EntraGroup) {
  active.value = -1
  emit('pick', g)
  clearTimeout(timer)
  text.value = ''
  open.value = false
}
function clear() {
  clearTimeout(timer)
  text.value = ''
  void search('')
}
watch(
  () => props.disabled,
  (d) => {
    if (d) {
      clearTimeout(timer)
      open.value = false
    }
  },
)
onBeforeUnmount(() => {
  clearTimeout(timer)
  seq++
})
</script>

<template>
  <div class="relative">
    <Input
      :model-value="text"
      :placeholder="label"
      :aria-label="label"
      :disabled="disabled"
      role="combobox"
      :aria-expanded="open"
      :aria-controls="listId"
      aria-autocomplete="list"
      :aria-activedescendant="activeId"
      autocomplete="off"
      class="pe-14"
      data-test="entra-group-search"
      @update:model-value="onInput"
      @focus="onFocus"
      @click="onFocus"
      @blur="open = false"
      @keydown="onKeydown"
    />
    <div class="absolute inset-y-0 end-2 flex items-center gap-1">
      <Loader2
        v-if="loading"
        class="text-muted-foreground size-4 animate-spin"
        data-test="entra-group-search-loading"
      />
      <button
        v-if="text && !disabled"
        type="button"
        class="text-muted-foreground hover:text-foreground"
        :aria-label="t('Clear')"
        data-test="entra-group-search-clear"
        @mousedown.prevent="clear"
      >
        <X class="size-4" />
      </button>
    </div>
    <ul
      v-if="open && !disabled"
      :id="listId"
      role="listbox"
      class="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border p-1 shadow-md"
      data-test="entra-group-list"
    >
      <li
        v-for="(g, i) in items"
        :id="optionId(i)"
        :key="g.id"
        role="option"
        :aria-selected="i === active"
        class="hover:bg-accent cursor-pointer rounded-sm px-2 py-1.5 text-sm"
        :class="{ 'bg-accent': i === active }"
        :data-test="`entra-group-option-${g.id}`"
        @mousedown.prevent="pick(g)"
      >
        {{ g.displayName }}
      </li>
      <li
        v-if="items.length === 0"
        class="text-muted-foreground px-2 py-1.5 text-sm"
        data-test="entra-group-nodata"
      >
        {{ loading ? t('Searching...') : t('No groups found') }}
      </li>
    </ul>
  </div>
</template>
