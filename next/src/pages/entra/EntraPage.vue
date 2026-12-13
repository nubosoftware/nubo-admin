<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import EntraSigninCard from './EntraSigninCard.vue'
import EntraSsoCard from './EntraSsoCard.vue'
import EntraSyncCard from './EntraSyncCard.vue'

// Microsoft Entra ID (old views/Entra.vue + components/EntraSsoCard.vue, inv §1). Every load lives in a card inside
// the gate's slot, so a non-enterprise server makes no request; the directory card hands its GET error to the gate
// (404 = expired licence → module-missing state, 403 → permission state). Sign-in and SSO load on their own.
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
// Follows locale and product name changes.
watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Microsoft Entra ID'), to: '/Entra' }]))

const mainError = ref<unknown>()
</script>

<template>
  <div data-test="entra-page">
    <PageHeader :title="t('Microsoft Entra ID')" />
    <EnterpriseGate
      require-enterprise
      :error="mainError"
      data-test="entra-gate"
    >
      <div class="space-y-6">
        <EntraSyncCard @load-failed="mainError = $event" />
        <EntraSigninCard />
        <EntraSsoCard />
      </div>
    </EnterpriseGate>
  </div>
</template>
