<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Bot, History, MessageSquareText, Plus, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import type { ChatSummary } from '@/api/chatbot'
import { useConfirm } from '@/composables/useConfirm'
import { adminContext } from '@/lib/chatContext'
import { buildChatRoutes, resolveChatNavigation } from '@/nav/chatRoutes'
import type { MenuOptions } from '@/nav/menu'
import { routes as appRoutes } from '@/router/routes'
import { useChatStore } from '@/stores/chat'
import { usePageContextStore } from '@/stores/pageContext'
import { usePluginsStore } from '@/stores/plugins'
import { useSessionStore } from '@/stores/session'
import ChatComposer from './ChatComposer.vue'
import ChatHistoryList from './ChatHistoryList.vue'
import ChatIconButton from './ChatIconButton.vue'
import ChatMessage from './ChatMessage.vue'

const props = defineProps<{ menuOptions: MenuOptions }>()
const { t } = useI18n()
const router = useRouter()
const chat = useChatStore()
const session = useSessionStore()
const plugins = usePluginsStore()
const pageContext = usePageContextStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

const showHistory = ref(false)
const scroller = ref<HTMLElement | null>(null)
const composer = ref<InstanceType<typeof ChatComposer> | null>(null)
/** Follow new text unless the user scrolled up. */
const stick = ref(true)

const messages = computed(() => chat.currentChat?.messages ?? [])
const lastBot = computed(() => {
  const m = messages.value
  for (let i = m.length - 1; i >= 0; i--) if (m[i]!.sender === 'bot' && !m[i]!.notice) return m[i]!
  return undefined
})
/** "Thinking…" only until the first frame of the answer; the empty bubble is not shown alongside. */
const thinking = computed(() => chat.generating && !!lastBot.value && !lastBot.value.started)
const visible = computed(() => messages.value.filter((m) => m.sender === 'user' || m.notice || m.started || m.content || m.status))

function onScroll() {
  const s = scroller.value
  if (s) stick.value = s.scrollHeight - s.scrollTop - s.clientHeight < 40
}
function scrollToEnd() {
  const s = scroller.value
  if (s) s.scrollTop = s.scrollHeight
}
watch(
  () => [messages.value.length, lastBot.value?.content.length, chat.generating, showHistory.value],
  () => void nextTick(() => stick.value && scrollToEnd()),
)

function toggleHistory() {
  showHistory.value = !showHistory.value
  if (showHistory.value) void chat.loadHistory()
}

function startNew() {
  chat.newChat()
  showHistory.value = false
  stick.value = true
  void nextTick(() => composer.value?.focus())
}

async function openFromHistory(id: string) {
  if (await chat.openChat(id)) {
    showHistory.value = false
    stick.value = true
    void nextTick(scrollToEnd)
  } else toast.error(t('Could not load the chat'), TOAST)
}

async function remove(c: ChatSummary) {
  const ok = await confirm({
    title: t('Delete this chat?'),
    description: t('The chat is deleted for every administrator of this organization.'),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!ok) return
  try {
    await chat.removeChat(c.id)
    toast.success(t('Chat deleted'), TOAST)
  } catch {
    toast.error(t('Could not delete the chat'), TOAST)
  }
}

function buildContext() {
  return pageContext.snapshot(router.currentRoute.value, {
    org: { mainDomain: session.mainDomain, orgName: session.orgname },
    admin: adminContext(session),
    routes: buildChatRoutes(session, props.menuOptions, appRoutes, plugins.chatRoutes).map((r) => ({ ...r })),
  })
}

/** The bot's `navigate` event (ruling 4.7-8): only permitted routes, by name, params from the resolver. */
function navigate(pageName: string): string | null {
  const target = resolveChatNavigation(pageName, buildChatRoutes(session, props.menuOptions, appRoutes, plugins.chatRoutes), { session })
  if ('error' in target) return t("I can't open {name}", { name: target.name || pageName })
  const resolved = router.resolve({ name: target.name, params: target.params })
  const key = resolved.meta.titleKey
  const title = key ? t(key) : target.name
  router.push({ name: target.name, params: target.params }).then(
    (failure) => {
      if (!failure) toast.success(t('Opened {title}', { title }), TOAST)
    },
    () => {},
  )
  return null
}

function send(text: string) {
  stick.value = true
  void chat.send(text, { context: buildContext, navigate })
}

defineEmits<{ close: [] }>()
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex h-14 shrink-0 items-center gap-1 border-b ps-4 pe-2">
      <Bot class="text-primary size-5" />
      <h2 class="flex-1 truncate font-semibold">
        {{ t('AI Assistant') }}
      </h2>
      <ChatIconButton
        :label="t('New chat')"
        data-test="chat-new"
        @click="startNew"
      >
        <Plus class="size-4" />
      </ChatIconButton>
      <ChatIconButton
        :label="showHistory ? t('Back to chat') : t('Chat history')"
        :aria-pressed="showHistory"
        data-test="chat-history-toggle"
        @click="toggleHistory"
      >
        <MessageSquareText
          v-if="showHistory"
          class="size-4"
        />
        <History
          v-else
          class="size-4"
        />
      </ChatIconButton>
      <ChatIconButton
        :label="t('Close AI assistant')"
        data-test="chat-close"
        @click="$emit('close')"
      >
        <X class="size-4" />
      </ChatIconButton>
    </div>

    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto"
      data-test="chat-scroll"
      @scroll="onScroll"
    >
      <ChatHistoryList
        v-if="showHistory"
        :items="chat.history"
        :loading="chat.historyLoading"
        :error="chat.historyError"
        :current-id="chat.currentChat?.id"
        @open="openFromHistory"
        @delete="remove"
        @retry="chat.loadHistory()"
      />
      <div
        v-else-if="!messages.length"
        class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center"
        data-test="chat-welcome"
      >
        <Bot class="text-muted-foreground size-16" />
        <h3 class="text-lg font-semibold">
          {{ t('Welcome to the AI Assistant') }}
        </h3>
        <p class="text-muted-foreground text-sm">
          {{ t('How can I help you with Nubo Admin today?') }}
        </p>
      </div>
      <div
        v-else
        class="flex flex-col gap-3 p-4"
        aria-live="polite"
      >
        <ChatMessage
          v-for="m in visible"
          :key="m.id"
          :message="m"
          :streaming="chat.generating && m === lastBot && !m.status"
        />
        <div
          v-if="thinking"
          class="text-muted-foreground flex items-center gap-2 text-sm"
          data-test="chat-thinking"
        >
          <span class="flex gap-1">
            <span class="bg-muted-foreground size-1.5 animate-bounce rounded-full" />
            <span class="bg-muted-foreground size-1.5 animate-bounce rounded-full [animation-delay:150ms]" />
            <span class="bg-muted-foreground size-1.5 animate-bounce rounded-full [animation-delay:300ms]" />
          </span>
          {{ t('Thinking...') }}
        </div>
      </div>
    </div>

    <ChatComposer
      v-if="!showHistory"
      ref="composer"
      :generating="chat.generating"
      @send="send"
      @stop="chat.stop()"
    />
  </div>
</template>
