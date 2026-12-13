<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import type { MenuOptions } from '@/nav/menu'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import ChatBody from './chat/ChatBody.vue'

/**
 * The AI assistant panel (inv §4, plan Task 6). On lg+ screens a column beside the content (the content shrinks); it is
 * the shell's last flex child, so it sits on the right in LTR and on the left in RTL. Below lg it is a Sheet overlay.
 * Shown only when `chat.enabled` (ruling B1); losing the plugin or the permission closes it (`chatbotOpen=false`).
 */
defineProps<{ menuOptions: MenuOptions }>()
const { t, locale } = useI18n()
const chat = useChatStore()
const session = useSessionStore()
const wide = useMediaQuery('(min-width: 1024px)')
const rtl = computed(() => ['iw', 'he'].includes(locale.value))
const shown = computed(() => chat.enabled && chat.open)

// The plugin went away or the permission was lost while logged in → close and persist it (old App.vue:449-458).
// Logged out: hidden, but the saved open state is kept for the next login (old behaviour).
watch(
  () => [session.isAuthenticated, chat.enabled, chat.open] as const,
  ([auth, enabled, open]) => {
    if (auth && !enabled && open) chat.close()
  },
  { immediate: true },
)

// Opened (or restored open on load) with no chat → a new chat + the history.
watch(
  shown,
  (v) => {
    if (!v || chat.currentChat) return
    chat.newChat()
    void chat.loadHistory()
  },
  { immediate: true },
)

// Another org or another login: the history is per org, so drop the open chat and the list.
watch(
  () => `${session.adminLoginToken}|${session.mainDomain}`,
  () => {
    chat.reset()
    if (shown.value) {
      chat.newChat()
      void chat.loadHistory()
    }
  },
)

// ── resize (pointer drag on the inner edge, or ←/→ when the handle is focused); saved on drag end ──
let dragging = false
let panelEl: HTMLElement | null = null
function widthAt(clientX: number): number {
  const r = panelEl!.getBoundingClientRect()
  return rtl.value ? clientX - r.left : r.right - clientX
}
function onPointerMove(e: PointerEvent) {
  if (dragging) chat.setWidth(widthAt(e.clientX))
}
function endDrag() {
  if (!dragging) return
  dragging = false
  document.body.style.removeProperty('user-select')
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  chat.commitWidth()
}
function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  panelEl = (e.currentTarget as HTMLElement).parentElement
  if (!panelEl) return
  e.preventDefault()
  dragging = true
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}
const STEP = 16
function onResizeKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  // The handle is on the panel's inner edge: towards the content (left in LTR, right in RTL) grows the panel.
  const grow = (e.key === 'ArrowLeft') !== rtl.value
  chat.setWidth(chat.width + (grow ? STEP : -STEP))
  chat.commitWidth()
}
onBeforeUnmount(endDrag)

function onSheetOpen(v: boolean) {
  if (!v) chat.close()
}
</script>

<template>
  <template v-if="shown">
    <aside
      v-if="wide"
      data-test="chat-panel"
      class="bg-background sticky top-0 flex h-svh shrink-0 flex-col border-s"
      :style="{ width: `${chat.width}px` }"
      :aria-label="t('AI Assistant')"
    >
      <div
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="t('Resize the assistant panel')"
        :aria-valuenow="chat.width"
        aria-valuemin="280"
        aria-valuemax="800"
        data-test="chat-resize"
        class="hover:bg-primary/20 focus-visible:bg-primary/30 absolute inset-y-0 -start-1.5 z-10 w-3 cursor-col-resize touch-none outline-none"
        @pointerdown="onPointerDown"
        @keydown="onResizeKey"
      />
      <ChatBody
        :menu-options="menuOptions"
        @close="chat.close()"
      />
    </aside>
    <Sheet
      v-else
      :open="true"
      @update:open="onSheetOpen"
    >
      <SheetContent
        :side="rtl ? 'left' : 'right'"
        data-test="chat-panel"
        class="w-full gap-0 p-0 sm:max-w-md [&>button]:hidden"
      >
        <SheetTitle class="sr-only">
          {{ t('AI Assistant') }}
        </SheetTitle>
        <SheetDescription class="sr-only">
          {{ t('How can I help you with Nubo Admin today?') }}
        </SheetDescription>
        <ChatBody
          :menu-options="menuOptions"
          @close="chat.close()"
        />
      </SheetContent>
    </Sheet>
  </template>
</template>
