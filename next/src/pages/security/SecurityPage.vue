<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue'
import axios from 'axios'
import { useI18n } from 'vue-i18n'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs from '@/components/app/PageTabs.vue'
import { getAuthentication, getDeviceApproval, getDeviceRules } from '@/api/security'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import AdminAuthTab from './AdminAuthTab.vue'
import AuthenticationTab from './AuthenticationTab.vue'
import DeviceApprovalTab from './DeviceApprovalTab.vue'
import DeviceRulesTab from './DeviceRulesTab.vue'
import { useLoad } from './useLoad'

// Core page (not enterprise-gated): the server gates it with `/ w`. No page state (inv §5.4).
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Security Settings'), to: '/Security' }]))

const approval = useLoad(getDeviceApproval)
const auth = useLoad(getAuthentication)
const rules = useLoad(getDeviceRules)

// Each GET is independent (one Save per tab, each enabled by its own load).
onMounted(() => {
  void approval.load()
  void auth.load()
  if (session.isMobile) void rules.load()
})

// The session's device types can arrive after mount: load the rules once the server turns out to be mobile.
watch(
  () => session.isMobile,
  (m) => {
    if (m && !rules.loaded.value) void rules.load()
  },
)

const tab = ref('approval')
const tabs = computed(() => [
  { value: 'approval', label: t('Device approval') },
  { value: 'auth', label: t('Authentication') },
  { value: 'adminauth', label: t('Admin authentication') },
  ...(session.isMobile ? [{ value: 'rules', label: t('Device rules') }] : []),
])
watch(tabs, (list) => {
  if (!list.some((x) => x.value === tab.value)) tab.value = 'approval'
})

// Ruling §5.8-12: an HTTP 403 on any load → the permission EmptyState instead of silent empty forms.
const is403 = (e: unknown) => axios.isAxiosError(e) && e.response?.status === 403
const gateError = computed(() => [approval.error.value, auth.error.value, rules.error.value].find(is403))
</script>

<template>
  <div data-test="security-page">
    <PageHeader :title="t('Security Settings')" />
    <EnterpriseGate
      :error="gateError"
      data-test="security-gate"
    >
      <div class="rounded-xl border bg-card">
        <PageTabs
          v-model="tab"
          :tabs="tabs"
          data-test="security-tab"
          class="border-b"
        />
        <div class="p-5">
          <DeviceApprovalTab
            v-show="tab === 'approval'"
            :res="approval"
          />
          <AuthenticationTab
            v-show="tab === 'auth'"
            :res="auth"
          />
          <AdminAuthTab
            v-show="tab === 'adminauth'"
            :res="auth"
          />
          <DeviceRulesTab
            v-if="session.isMobile"
            v-show="tab === 'rules'"
            :res="rules"
          />
        </div>
      </div>
    </EnterpriseGate>
  </div>
</template>
