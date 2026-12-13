<script setup lang="ts">
import { computed } from 'vue'
import { Copy } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * Read-only value with a copy button (Clipboard API, `execCommand('copy')` fallback over plain http). Toasts "Copied"
 * or "Error". `dataTest` / `copyDataTest` let pages keep legacy ids (the copy button defaults to `<dataTest>-copy`).
 */
const props = withDefaults(defineProps<{ value: string; label?: string; mono?: boolean; dataTest?: string; copyDataTest?: string }>(), {
  label: undefined,
  mono: true,
  dataTest: 'copy-field',
  copyDataTest: undefined,
})
const { t } = useI18n()
const TOAST = { duration: 2000 }
const btnTest = computed(() => props.copyDataTest ?? `${props.dataTest}-copy`)

function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.select()
    return document.execCommand('copy')
  } finally {
    ta.remove()
  }
}

async function copy() {
  if (!props.value) return
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(props.value)
    else if (!legacyCopy(props.value)) throw new Error('copy failed')
    toast.success(t('Copied'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
}
</script>

<template>
  <div class="space-y-2">
    <label
      v-if="label"
      class="text-sm font-medium"
      :for="`${dataTest}-input`"
    >{{ label }}</label>
    <div class="flex gap-2">
      <Input
        :id="`${dataTest}-input`"
        :model-value="value"
        readonly
        :class="{ 'font-mono text-xs': mono }"
        :data-test="dataTest"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        :aria-label="t('Copy')"
        :title="t('Copy')"
        :disabled="!value"
        :data-test="btnTest"
        @click="copy"
      >
        <Copy class="size-4" />
      </Button>
    </div>
  </div>
</template>
