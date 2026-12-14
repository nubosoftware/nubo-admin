<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2 } from 'lucide-vue-next'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { AdminPages } from '@/api/plugins'
import { adminPagesBadge } from './status'

/**
 * The "Admin pages" badge of a plugin (ruling C13). `inline` (the Plugin page) prints the message under the badge;
 * otherwise (the list) a badge with a message is a button that shows it in a dialog. Build output is preformatted
 * and scrolls.
 */
const props = defineProps<{ adminPages?: AdminPages; pluginName?: string; inline?: boolean; dataTest: string }>()
const { t } = useI18n()
const badge = computed(() => adminPagesBadge(props.adminPages))
const message = computed(() => (typeof props.adminPages?.message === 'string' ? props.adminPages.message.trim() : ''))
const show = ref(false)
</script>

<template>
  <div
    class="grid min-w-0 gap-2"
    :data-test="dataTest"
    :data-status="badge.status"
  >
    <component
      :is="!inline && message ? 'button' : 'span'"
      :type="!inline && message ? 'button' : undefined"
      class="inline-flex w-fit items-center"
      :class="!inline && message && 'cursor-pointer underline decoration-dotted underline-offset-4'"
      :title="!inline && message ? t('Show details') : undefined"
      :data-test="!inline && message ? `${dataTest}-details` : undefined"
      @click.stop="!inline && message && (show = true)"
    >
      <ToneBadge
        :tone="badge.tone"
        :label="t(badge.labelKey)"
        :icon="badge.status === 'building' ? Loader2 : undefined"
        variant="chip"
      />
    </component>
    <pre
      v-if="inline && message"
      class="max-h-72 overflow-auto whitespace-pre rounded-md border bg-muted p-3 font-mono text-xs"
      :data-test="`${dataTest}-message`"
    >{{ message }}</pre>
    <Dialog
      v-if="!inline && message"
      :open="show"
      @update:open="(o) => (show = o)"
    >
      <DialogContent
        class="max-w-3xl"
        :data-test="`${dataTest}-dialog`"
      >
        <DialogHeader>
          <DialogTitle>{{ pluginName ? `${pluginName}: ${t(badge.labelKey)}` : t(badge.labelKey) }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Admin pages') }}
          </DialogDescription>
        </DialogHeader>
        <pre
          class="max-h-[60vh] overflow-auto whitespace-pre rounded-md border bg-muted p-3 font-mono text-xs"
          :data-test="`${dataTest}-message`"
        >{{ message }}</pre>
      </DialogContent>
    </Dialog>
  </div>
</template>
