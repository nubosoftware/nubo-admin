<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { SendHorizontal, Square } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import ChatIconButton from './ChatIconButton.vue'

/**
 * Message input: auto-grows up to 200 px; Enter sends, Shift+Enter inserts a newline at the caret; Enter while an IME
 * composition is active is left to the IME. Disabled while the answer is generating; Send turns into Stop.
 */
const props = defineProps<{ generating: boolean }>()
const emit = defineEmits<{ send: [text: string]; stop: [] }>()
const { t } = useI18n()

const MAX_HEIGHT = 200
const text = ref('')
const el = ref<HTMLTextAreaElement | null>(null)
let composing = false
const setComposing = (v: boolean) => (composing = v)

function resize() {
  const ta = el.value
  if (!ta) return
  ta.style.height = 'auto'
  const h = Math.min(ta.scrollHeight, MAX_HEIGHT)
  ta.style.height = `${h}px`
  ta.style.overflowY = ta.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden'
}

function submit() {
  if (props.generating || !text.value.trim()) return
  emit('send', text.value)
  text.value = ''
  void nextTick(resize)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter') return
  // IME: the Enter that commits a composition is not a send (keyCode 229 for browsers that report it that way).
  if (composing || e.isComposing || e.keyCode === 229) return
  e.preventDefault()
  if (e.shiftKey) {
    const ta = el.value!
    const start = ta.selectionStart ?? ta.value.length
    const end = ta.selectionEnd ?? start
    ta.setRangeText('\n', start, end, 'end')
    text.value = ta.value
    void nextTick(resize)
    return
  }
  submit()
}

function focus() {
  el.value?.focus()
}
defineExpose({ focus })
</script>

<template>
  <form
    class="flex items-end gap-2 border-t p-3"
    @submit.prevent="submit"
  >
    <textarea
      ref="el"
      v-model="text"
      rows="1"
      data-test="chat-input"
      :disabled="generating"
      :placeholder="t('Type a message...')"
      :aria-label="t('Type a message...')"
      :title="t('Shift+Enter for a new line')"
      class="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 max-h-[200px] min-h-9 flex-1 resize-none overflow-y-hidden rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50"
      @input="resize"
      @keydown="onKeydown"
      @compositionstart="setComposing(true)"
      @compositionend="setComposing(false)"
    />
    <ChatIconButton
      v-if="generating"
      :label="t('Stop')"
      variant="destructive"
      data-test="chat-stop"
      @click="emit('stop')"
    >
      <Square class="size-4 fill-current" />
    </ChatIconButton>
    <ChatIconButton
      v-else
      :label="t('Send')"
      variant="default"
      type="submit"
      data-test="chat-send"
      :disabled="!text.trim()"
    >
      <SendHorizontal class="size-4 rtl:rotate-180" />
    </ChatIconButton>
  </form>
</template>
