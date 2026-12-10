<script setup lang="ts">
import ConfirmDialog from '@/components/app/ConfirmDialog.vue'
import { Toaster } from '@/components/ui/sonner'
import NetworkErrorDialog from './NetworkErrorDialog.vue'
import SessionExpiredDialog from './SessionExpiredDialog.vue'
</script>

<template>
  <NetworkErrorDialog />
  <SessionExpiredDialog />
  <ConfirmDialog />
  <Toaster />
</template>
