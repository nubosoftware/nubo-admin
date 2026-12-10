<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { bytes } from '@/lib/format'

const props = defineProps<{ accept: string; maxBytes?: number; dataTest: string }>()
const model = defineModel<File | null>({ default: null })
const { t } = useI18n()
const input = ref<HTMLInputElement>()
const error = ref('')

function onChange(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  error.value = ''
  if (f && props.maxBytes !== undefined && f.size > props.maxBytes) {
    error.value = `${t('File too large')} (${bytes(f.size)} > ${bytes(props.maxBytes)})`
    model.value = null
    if (input.value) input.value.value = ''
    return
  }
  model.value = f
}
function clear() {
  model.value = null
  error.value = ''
  if (input.value) input.value.value = ''
}
</script>

<template>
  <div class="space-y-1">
    <div class="flex items-center gap-2">
      <input
        ref="input"
        type="file"
        class="hidden"
        :accept="accept"
        :data-test="`${dataTest}-input`"
        @change="onChange"
      >
      <Button
        type="button"
        variant="outline"
        :data-test="`${dataTest}-choose`"
        @click="input?.click()"
      >
        {{ t('Choose file') }}
      </Button>
      <span
        v-if="model"
        class="text-sm"
        :data-test="`${dataTest}-name`"
      >{{ model.name }} <span class="text-muted-foreground">({{ bytes(model.size) }})</span></span>
      <Button
        v-if="model"
        type="button"
        variant="ghost"
        size="icon"
        :aria-label="t('Remove file')"
        :data-test="`${dataTest}-clear`"
        @click="clear"
      >
        <X class="size-4" />
      </Button>
    </div>
    <p
      v-if="error"
      class="text-destructive text-sm"
      :data-test="`${dataTest}-error`"
    >
      {{ error }}
    </p>
  </div>
</template>
