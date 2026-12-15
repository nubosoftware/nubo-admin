<script setup lang="ts">
import { Loader2, Trash2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import type { ChatSummary } from '@/api/chatbot'
import ChatIconButton from './ChatIconButton.vue'

defineProps<{ items: ChatSummary[]; loading: boolean; error: boolean; currentId?: string }>()
defineEmits<{ open: [id: string]; delete: [chat: ChatSummary]; retry: [] }>()
const { t, locale } = useI18n()

function when(ts: string): string {
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale.value === 'iw' ? 'he-IL' : undefined)
}
</script>

<template>
  <div
    class="flex flex-col gap-1 p-2"
    data-test="chat-history"
  >
    <div
      v-if="loading && !items.length"
      class="text-muted-foreground flex items-center justify-center gap-2 py-8 text-sm"
      data-test="chat-history-loading"
    >
      <Loader2 class="size-4 animate-spin" />
      {{ t('Loading...') }}
    </div>
    <div
      v-else-if="error"
      class="flex flex-col items-center gap-2 py-8 text-sm"
      role="alert"
      data-test="chat-history-error"
    >
      <span class="text-destructive">{{ t('Could not load chat history') }}</span>
      <Button
        size="sm"
        variant="outline"
        @click="$emit('retry')"
      >
        {{ t('Retry') }}
      </Button>
    </div>
    <p
      v-else-if="!items.length"
      class="text-muted-foreground py-8 text-center text-sm"
      data-test="chat-history-empty"
    >
      {{ t('No chats yet') }}
    </p>
    <div
      v-for="c in items"
      v-else
      :key="c.id"
      class="hover:bg-accent group flex items-center gap-1 rounded-md"
      :class="c.id === currentId && 'bg-accent'"
    >
      <button
        type="button"
        class="min-w-0 flex-1 px-2 py-1.5 text-start"
        data-test="chat-history-row"
        @click="$emit('open', c.id)"
      >
        <span class="block truncate text-sm font-medium">{{ c.title || t('Untitled chat') }}</span>
        <span class="text-muted-foreground block text-xs">{{ when(c.timestamp) }}</span>
      </button>
      <ChatIconButton
        :label="t('Delete chat')"
        data-test="chat-history-delete"
        @click.stop="$emit('delete', c)"
      >
        <Trash2 class="size-4" />
      </ChatIconButton>
    </div>
  </div>
</template>
