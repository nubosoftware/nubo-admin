<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { CheckCircle2, XCircle } from 'lucide-vue-next'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { useSessionStore } from '@/stores/session'
import logoUrl from '@/assets/logo.png'

/**
 * Public result page (`#/Message?message=…&status=…`): management 302-redirects here after an emailed admin link
 * (password unlock, device activation). Shown without the app shell, signed in or not (`meta.bare`). `status` 0 is
 * success, anything else an error (old Message.vue's loose `== 0`). The message is always plain text.
 */
const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()

const first = (v: unknown): string => {
  const x = Array.isArray(v) ? v[0] : v
  return x == null ? '' : String(x)
}
const success = computed(() => first(route.query.status).trim() === '0')
const text = computed(() => first(route.query.message))
</script>

<template>
  <div
    data-test="message-page"
    class="bg-muted flex min-h-svh items-center justify-center p-4 sm:p-6"
  >
    <Card class="w-full max-w-md gap-5 shadow-md">
      <CardHeader class="items-center justify-items-center gap-3 text-center">
        <img
          :src="logoUrl"
          alt="Nubo"
          class="h-12 w-auto rounded-md"
        >
        <h1 class="text-lg font-semibold tracking-tight">
          {{ session.isAuthenticated && session.productName ? session.productName : t('control-panel') }}
        </h1>
      </CardHeader>
      <CardContent class="flex flex-col gap-4">
        <Alert
          data-test="message-alert"
          :data-status="success ? 'success' : 'error'"
          :variant="success ? 'default' : 'destructive'"
          :class="success ? 'text-success' : 'border-destructive/40'"
        >
          <CheckCircle2 v-if="success" />
          <XCircle v-else />
          <AlertTitle>{{ success ? t('message-success') : t('message-error') }}</AlertTitle>
          <AlertDescription
            data-test="message-text"
            class="whitespace-pre-line break-words"
          >
            {{ text || t('message-empty') }}
          </AlertDescription>
        </Alert>
        <Button
          as-child
          data-test="message-continue"
        >
          <RouterLink :to="session.isAuthenticated ? '/' : { name: 'Login' }">
            {{ session.isAuthenticated ? t('message-to-dashboard') : t('message-to-login') }}
          </RouterLink>
        </Button>
      </CardContent>
    </Card>
  </div>
</template>
