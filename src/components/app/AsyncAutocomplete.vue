<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, X } from 'lucide-vue-next'
import { Input } from '@/components/ui/input'

/** Type-to-search field: `load(q)` is debounced, stale answers are dropped, `clearable` shows a clear button. */
const props = withDefaults(
  defineProps<{ load: (q: string) => Promise<string[]>; placeholder?: string; clearable?: boolean; debounceMs?: number; dataTest: string }>(),
  { placeholder: undefined, clearable: true, debounceMs: 250 },
)
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const options = ref<string[]>([])
const loading = ref(false)
const open = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0

function onInput(v: string | number) {
  model.value = String(v)
  open.value = true
  clearTimeout(timer)
  timer = setTimeout(run, props.debounceMs)
}
async function run() {
  const mine = ++seq
  loading.value = true
  try {
    const r = await props.load(model.value)
    if (mine === seq) options.value = r
  } catch {
    if (mine === seq) options.value = []
  } finally {
    if (mine === seq) loading.value = false
  }
}
function pick(v: string) {
  model.value = v
  open.value = false
}
function clear() {
  clearTimeout(timer)
  seq++
  loading.value = false
  model.value = ''
  options.value = []
}
onBeforeUnmount(() => { clearTimeout(timer); seq++ })
</script>

<template>
  <div class="relative">
    <Input
      :model-value="model"
      :placeholder="placeholder"
      :data-test="dataTest"
      autocomplete="off"
      class="pr-14"
      @update:model-value="onInput"
      @focus="open = true"
      @blur="open = false"
    />
    <div class="absolute inset-y-0 right-2 flex items-center gap-1">
      <Loader2
        v-if="loading"
        class="text-muted-foreground size-4 animate-spin"
        :data-test="`${dataTest}-loading`"
      />
      <button
        v-if="clearable && model"
        type="button"
        class="text-muted-foreground hover:text-foreground"
        :aria-label="t('Clear')"
        :data-test="`${dataTest}-clear`"
        @mousedown.prevent="clear"
      >
        <X class="size-4" />
      </button>
    </div>
    <ul
      v-if="open && options.length"
      class="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border p-1 shadow-md"
      :data-test="`${dataTest}-list`"
    >
      <li
        v-for="o in options"
        :key="o"
        class="hover:bg-accent cursor-pointer rounded-sm px-2 py-1.5 text-sm"
        :data-test="`${dataTest}-option`"
        @mousedown.prevent="pick(o)"
      >
        {{ o }}
      </li>
    </ul>
  </div>
</template>
