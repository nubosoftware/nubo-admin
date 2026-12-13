<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { copyText } from '@/lib/clipboard'
import { renderMarkdown } from '@/lib/markdown'
import { cn } from '@/lib/utils'
import type { UiChatMessage } from '@/stores/chat'

/**
 * One chat line. User text and client notices are plain text (pre-wrap); bot text goes through `renderMarkdown`
 * (markdown-it, HTML off, + DOMPurify) — the only `v-html` allowed in M4 (ruling B3). Code blocks get a Copy button
 * created here with the DOM API (no markup from the message is ever trusted). While streaming, the markdown is rendered
 * at most every RENDER_MS (the latest text each time); the final text renders at once when the stream ends.
 */
const props = defineProps<{ message: UiChatMessage; streaming?: boolean }>()
const { t } = useI18n()
const RENDER_MS = 100

const isMarkdown = computed(() => props.message.sender === 'bot' && !props.message.notice)
/** The content last handed to the renderer. */
const shown = ref(props.message.content)
let renderTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [props.message.content, props.streaming] as const,
  ([content, streaming]) => {
    if (!streaming) {
      clearTimeout(renderTimer)
      renderTimer = undefined
      shown.value = content
    } else if (renderTimer === undefined) {
      renderTimer = setTimeout(() => {
        renderTimer = undefined
        shown.value = props.message.content
      }, RENDER_MS)
    }
  },
)
const html = computed(() => (isMarkdown.value ? renderMarkdown(shown.value) : ''))
const body = ref<HTMLElement | null>(null)
const copyTimers = new Set<ReturnType<typeof setTimeout>>()

function addCopyButtons() {
  const root = body.value
  if (!root) return
  for (const pre of Array.from(root.querySelectorAll('pre'))) {
    if (pre.querySelector(':scope > button[data-test="chat-copy-code"]')) continue
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.dataset.test = 'chat-copy-code'
    btn.className =
      'bg-background/80 hover:bg-accent absolute end-1 top-1 rounded border px-1.5 py-0.5 text-[11px] font-sans opacity-80 hover:opacity-100'
    btn.textContent = t('Copy')
    btn.setAttribute('aria-label', t('Copy code'))
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent ?? ''
      if (!(await copyText(code))) return
      btn.textContent = t('Copied')
      const timer = setTimeout(() => {
        copyTimers.delete(timer)
        btn.textContent = t('Copy')
      }, 1500)
      copyTimers.add(timer)
    })
    pre.appendChild(btn)
  }
}

onMounted(addCopyButtons)
watch(html, () => void nextTick(addCopyButtons), { flush: 'post' })
onBeforeUnmount(() => {
  clearTimeout(renderTimer)
  for (const timer of copyTimers) clearTimeout(timer)
  copyTimers.clear()
})
</script>

<template>
  <div
    data-test="chat-message"
    :data-sender="message.sender"
    :class="cn('flex', message.sender === 'user' ? 'justify-end' : 'justify-start')"
  >
    <div
      :class="cn(
        'max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words',
        message.sender === 'user' && 'bg-primary text-primary-foreground rounded-ee-sm whitespace-pre-wrap',
        message.sender === 'bot' && !message.notice && 'bg-muted rounded-es-sm',
        message.notice && 'text-muted-foreground border border-dashed italic whitespace-pre-wrap',
      )"
    >
      <template v-if="message.sender === 'user' || message.notice">
        {{ message.content }}
      </template>
      <template v-else>
        <!-- eslint-disable vue/no-v-html -- renderMarkdown output only (sanitised, ruling B3) -->
        <div
          v-if="html"
          ref="body"
          class="chat-md"
          v-html="html"
        />
        <!-- eslint-enable vue/no-v-html -->
        <span
          v-if="streaming"
          class="bg-foreground/60 ms-0.5 inline-block h-3.5 w-1.5 animate-pulse align-middle"
          aria-hidden="true"
        />
        <p
          v-if="message.status === 'stopped'"
          class="text-muted-foreground mt-1 text-xs italic"
          data-test="chat-message-stopped"
        >
          {{ t('Stopped') }}
        </p>
        <p
          v-if="message.status === 'error'"
          class="text-destructive mt-1 text-xs"
          role="alert"
          data-test="chat-message-error"
        >
          {{ message.errorKey ? t(message.errorKey) : t('Error: {message}', { message: message.errorText ?? '' }) }}
        </p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.chat-md :deep(p) { margin: 0.25rem 0; }
.chat-md :deep(p:first-child) { margin-top: 0; }
.chat-md :deep(p:last-child) { margin-bottom: 0; }
.chat-md :deep(ul) { list-style: disc; padding-inline-start: 1.25rem; margin: 0.25rem 0; }
.chat-md :deep(ol) { list-style: decimal; padding-inline-start: 1.25rem; margin: 0.25rem 0; }
.chat-md :deep(a) { text-decoration: underline; color: var(--primary); }
.chat-md :deep(code) { font-family: ui-monospace, monospace; font-size: 0.85em; background: var(--background); border-radius: 0.25rem; padding: 0 0.25rem; }
.chat-md :deep(pre) { position: relative; overflow-x: auto; background: var(--background); border: 1px solid var(--border); border-radius: 0.375rem; padding: 0.5rem; padding-top: 1.75rem; margin: 0.375rem 0; direction: ltr; text-align: left; }
.chat-md :deep(pre code) { padding: 0; background: none; white-space: pre; }
.chat-md :deep(blockquote) { border-inline-start: 3px solid var(--border); padding-inline-start: 0.5rem; color: var(--muted-foreground); }
.chat-md :deep(table) { border-collapse: collapse; font-size: 0.8rem; }
.chat-md :deep(th), .chat-md :deep(td) { border: 1px solid var(--border); padding: 0.125rem 0.375rem; }
.chat-md :deep(h1), .chat-md :deep(h2), .chat-md :deep(h3), .chat-md :deep(h4) { font-weight: 600; margin: 0.375rem 0 0.25rem; }
</style>
