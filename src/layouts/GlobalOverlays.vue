<script setup lang="ts">
import ActionDialog from '@/components/app/ActionDialog.vue'
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import { Toaster } from '@/components/ui/sonner'
import NetworkErrorDialog from './NetworkErrorDialog.vue'
import SessionExpiredDialog from './SessionExpiredDialog.vue'

/** Toaster offset (see toastOffset.ts); undefined = vue-sonner's default. */
defineProps<{ toastOffset?: { right: number } }>()
</script>

<template>
  <NetworkErrorDialog />
  <SessionExpiredDialog />
  <ConfirmDialog />
  <ActionDialog />
  <Toaster :offset="toastOffset" />
</template>
