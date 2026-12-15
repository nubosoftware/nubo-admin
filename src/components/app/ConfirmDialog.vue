<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import i18n from '@/i18n'
import { cn } from '@/lib/utils'
import { confirmState, settleConfirm } from '@/composables/useConfirm'
import { KIT_DIALOG_Z, kitOverlayClass } from '@/lib/dialogStack'

const t = i18n.global.t

function onOpenChange(open: boolean) {
  // Escape / overlay / any close that was not a confirm click resolves false.
  if (!open) settleConfirm(false)
}
</script>

<template>
  <AlertDialog
    :open="confirmState.open"
    @update:open="onOpenChange"
  >
    <AlertDialogContent
      data-kit-dialog
      data-test="confirm-dialog"
      :class="KIT_DIALOG_Z"
      :overlay-class="kitOverlayClass(confirmState.stacked)"
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{{ confirmState.options.title }}</AlertDialogTitle>
        <AlertDialogDescription v-if="confirmState.options.description">
          {{ confirmState.options.description }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel data-test="confirm-cancel">
          {{ t('Cancel') }}
        </AlertDialogCancel>
        <AlertDialogAction
          data-test="confirm-ok"
          :class="cn(confirmState.options.destructive && buttonVariants({ variant: 'destructive' }))"
          @click.capture="settleConfirm(true)"
        >
          {{ confirmState.options.confirmText ?? t('Confirm') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
