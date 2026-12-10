<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useLoginWatch } from '@/composables/useLoginWatch'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const ui = useUiStore()
const watcher = useLoginWatch()

function retry() {
  ui.networkError = false
  watcher.retry()
}
</script>

<template>
  <AlertDialog :open="ui.networkError">
    <AlertDialogContent data-test="network-error">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('Network Error') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ t('The service is not available. Please check your network connection.') }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogAction
          data-test="network-error-retry"
          @click.prevent="retry"
        >
          {{ t('Try Again') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
