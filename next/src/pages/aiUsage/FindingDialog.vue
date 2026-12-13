<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ExternalLink } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Frame of the violation / prompt / exposure details dialogs (inv §3B–3D): title, body, "View Full Session" (when the
 * finding has a session) and Close. Not persistent: Esc and an outside click close it (ruling 3.8-23).
 */
const props = defineProps<{ title: string; description?: string; sessionId?: string | null; dataTest: string }>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const router = useRouter()

function viewSession() {
  if (!props.sessionId) return
  open.value = false
  void router.push({ name: 'SessionView', params: { id: props.sessionId } })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[90vh] overflow-y-auto sm:max-w-[900px]"
      :data-test="dataTest"
    >
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ description || title }}
        </DialogDescription>
      </DialogHeader>
      <div class="space-y-5">
        <slot />
      </div>
      <DialogFooter class="gap-2">
        <Button
          v-if="sessionId"
          variant="outline"
          :data-test="`${dataTest}-view-session`"
          @click="viewSession"
        >
          <ExternalLink class="size-4" />
          {{ t('View Full Session') }}
        </Button>
        <Button
          :data-test="`${dataTest}-close`"
          @click="open = false"
        >
          {{ t('Close') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
