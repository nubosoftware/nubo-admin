<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { actionState, settleAction } from '@/composables/useActions'
import { KIT_DIALOG_Z, kitOverlayClass } from '@/lib/dialogStack'
</script>

<template>
  <Dialog
    :open="actionState.open"
    @update:open="(o) => { if (!o) settleAction(null) }"
  >
    <DialogContent
      data-test="action-dialog"
      data-kit-dialog
      :class="KIT_DIALOG_Z"
      :overlay-class="kitOverlayClass(actionState.stacked)"
    >
      <DialogHeader>
        <DialogTitle>{{ actionState.options.title }}</DialogTitle>
        <DialogDescription :class="!actionState.options.description && 'sr-only'">
          {{ actionState.options.description ?? actionState.options.title }}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter class="gap-2 sm:flex-wrap">
        <Button
          v-for="a in actionState.options.actions"
          :key="a.id"
          :variant="a.variant ?? 'outline'"
          :data-test="`action-dialog-${a.id}`"
          @click="settleAction(a.id)"
        >
          {{ a.label }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
