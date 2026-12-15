<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const ui = useUiStore()
const router = useRouter()

function confirm() {
  ui.sessionExpired = false
  void router.push('/Login')
}
</script>

<template>
  <AlertDialog :open="ui.sessionExpired">
    <AlertDialogContent data-test="session-expired">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('Session Expired') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ t('Your session has timed out due to inactivity. Please log in again.') }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogAction
          data-test="session-expired-login"
          @click.prevent="confirm"
        >
          {{ t('Log In') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
