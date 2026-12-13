<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

/**
 * Entra's confirm dialogs keep the old page's `data-test` ids on the text and buttons, which the shared `useConfirm`
 * cannot carry. Escape (and, unless `persistent`, any other close) counts as Cancel.
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    okText: string
    okTest: string
    cancelTest?: string
    textTest?: string
    destructive?: boolean
    persistent?: boolean
    dataTest?: string
  }>(),
  { cancelTest: undefined, textTest: undefined, destructive: true, persistent: false, dataTest: undefined },
)
const emit = defineEmits<{ ok: []; cancel: [] }>()
const { t } = useI18n()

function onOpenChange(open: boolean) {
  if (!open) emit('cancel')
}
function onEscape(e: KeyboardEvent) {
  if (props.persistent) e.preventDefault()
}
</script>

<template>
  <AlertDialog
    :open="open"
    @update:open="onOpenChange"
  >
    <AlertDialogContent
      :data-test="dataTest"
      @escape-key-down="onEscape"
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{{ title }}</AlertDialogTitle>
        <AlertDialogDescription
          as="div"
          :data-test="textTest"
        >
          <slot />
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          variant="outline"
          :data-test="cancelTest"
          @click="emit('cancel')"
        >
          {{ t('Cancel') }}
        </Button>
        <Button
          :variant="destructive ? 'destructive' : 'default'"
          :data-test="okTest"
          @click="emit('ok')"
        >
          {{ okText }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
