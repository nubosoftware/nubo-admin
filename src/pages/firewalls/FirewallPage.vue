<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ShieldCheck } from 'lucide-vue-next'
import PageTabs, { type PageTab } from '@/components/app/PageTabs.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  addFirewallGroup,
  addFirewallUser,
  deleteRule,
  getFirewall,
  isNewRule,
  removeFirewallGroup,
  removeFirewallUser,
  renameFirewall,
  saveRule,
  type FirewallDetails,
  type FirewallRule,
} from '@/api/firewalls'
import type { GroupRef } from '@/api/groups'
import type { StatusReply } from '@/api/util'
import { enc } from '@/api/util'
import { usePageState } from '@/composables/usePageState'
import { usePolling } from '@/composables/usePolling'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import FirewallGroupsTab from './FirewallGroupsTab.vue'
import FirewallProfilesTab from './FirewallProfilesTab.vue'
import FirewallRulesTab from './FirewallRulesTab.vue'
import RuleDialog from './RuleDialog.vue'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const TOAST = { duration: 2000 }

type Tab = 'details' | 'rules' | 'profiles' | 'groups'
const TABS: Tab[] = ['details', 'rules', 'profiles', 'groups']
const labels: Record<Tab, string> = { details: 'Details', rules: 'Rules', profiles: 'Profiles', groups: 'Groups' }

// Own key `page_data_Firewall` (the old page shared `page_data_AppDetails` with the App page, ruling §8.7-5).
const page = usePageState<{ tab: Tab }>('Firewall', { tab: 'details' }, ['tab'], (v) =>
  TABS.includes(v.tab) ? v : { ...v, tab: 'details' },
)
const tabModel = computed({ get: () => page.value.tab, set: (v: string) => (page.value.tab = v as Tab) })

const id = computed(() => {
  const p = route.params.firewall_id
  return (Array.isArray(p) ? p[0] : p) ?? ''
})
const fw = ref<FirewallDetails>({ status: 1 })
const loaded = ref(false)
const nameInput = ref('')
const savingName = ref(false)

const ruleOpen = ref(false)
const editing = ref<FirewallRule | null>(null)
const pickOpen = ref(false)
const groupsOpen = ref(false)
// Polling would re-render lists under a user who is editing (ruling §8.7-2).
const dialogOpen = computed(() => ruleOpen.value || pickOpen.value || groupsOpen.value)

const title = computed(() => fw.value.firewall_name ?? '')
const rules = computed(() => fw.value.rules ?? [])
const users = computed(() => fw.value.users ?? [])
const groups = computed(() => fw.value.groups ?? [])
const pageTabs = computed<PageTab[]>(() =>
  TABS.map((k) => ({
    value: k,
    label: t(labels[k]),
    count: loaded.value && k !== 'details' ? { rules, profiles: users, groups }[k].value.length : undefined,
  })),
)

watch(
  [id, title],
  () =>
    ui.setBreadcrumbs([
      { title: session.productName, to: '/' },
      { title: t('Firewalls'), to: '/Firewalls' },
      { title: title.value || id.value, to: `/Firewall/${enc(id.value)}` },
    ]),
  { immediate: true },
)

// Network errors throw (the poller backs off and keeps the shown data); only a failing first load leaves the page.
// 'notfound' = the module answered status != 1 on the first load (incl. "Firewall not found!"); auth failures
// are handled by the session watch, not here. 'error' = first load failed on the network (Retry).
const polling = usePolling(() => load(), { intervalMs: 5000, paused: dialogOpen })
const failure = ref<'notfound' | 'error' | null>(null)
let seq = 0
async function load() {
  const my = id.value
  const mine = ++seq
  let d: FirewallDetails
  try {
    d = await getFirewall(my)
  } catch (e) {
    // Only the newest request may set the error state (an older failing load must not flash it).
    if (my === id.value && mine === seq && !loaded.value) failure.value = 'error'
    throw e
  }
  // A newer request (e.g. the reload after a mutation) wins over this older response.
  if (my !== id.value || mine !== seq) return
  if (d.status == 1) {
    const first = !loaded.value
    fw.value = d
    loaded.value = true
    failure.value = null
    if (first) nameInput.value = d.firewall_name ?? ''
  } else if (!loaded.value) {
    failure.value = 'notfound'
    polling.stop()
  }
}

function retry() {
  failure.value = null
  polling.start()
}

// The enterprise flag may arrive after the page mounted (session refresh): load as soon as it turns true.
watch(
  [id, () => session.isEnterprise],
  ([nid, enterprise], old) => {
    const idChanged = !old || old[0] !== nid
    if (idChanged) {
      fw.value = { status: 1 }
      loaded.value = false
      failure.value = null
      nameInput.value = ''
    }
    if (!enterprise || !nid) polling.stop()
    else if (idChanged || !polling.running.value) polling.start()
  },
  { immediate: true },
)

/** Runs one mutation: the module answers HTTP 200 `status:"0"` on failure, so the status decides the toast (ruling §8.7-1). */
async function mutate(fn: () => Promise<StatusReply>, okMsg: string): Promise<boolean> {
  try {
    const r = await fn()
    if (r.status != 1) {
      toast.error(t('Error'), TOAST)
      return false
    }
    toast.success(t(okMsg), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
    return false
  }
  try {
    await load()
  } catch {
    /* the next poll retries */
  }
  return true
}

async function saveName() {
  savingName.value = true
  try {
    if (await mutate(() => renameFirewall(id.value, nameInput.value), 'Saved')) nameInput.value = fw.value.firewall_name ?? nameInput.value
  } finally {
    savingName.value = false
  }
}

function openRule(rule: FirewallRule | null) {
  editing.value = rule
  ruleOpen.value = true
}
const onSaveRule = (rule: FirewallRule) => mutate(() => saveRule(id.value, rule), isNewRule(rule) ? 'Added' : 'Updated')
const onRemoveRule = (r: FirewallRule) => mutate(() => deleteRule(id.value, r.rule_id as number | string), 'Removed')
const onRemoveUser = (email: string) => mutate(() => removeFirewallUser(id.value, email), 'Removed')
const onRemoveGroup = (g: { groupname: string; addomain?: string }) =>
  mutate(() => removeFirewallGroup(id.value, g.groupname, g.addomain ?? ''), 'Removed')
const onAddGroup = (g: GroupRef) => mutate(() => addFirewallGroup(id.value, g.groupName, g.adDomain ?? ''), 'Added')

/** Sequential PUTs that continue past a failure and report "x of y added" (ruling §8.7-7). */
async function assignProfiles(emails: string[]): Promise<boolean> {
  let done = 0
  for (const email of emails) {
    try {
      const r = await addFirewallUser(id.value, email)
      if (r.status == 1) done++
    } catch {
      /* counted as not added */
    }
  }
  const msg = t('{n} of {m} added', { n: done, m: emails.length })
  if (done === emails.length) toast.success(msg, TOAST)
  else toast.error(msg, TOAST)
  try {
    await load()
  } catch {
    /* the next poll retries */
  }
  return done > 0
}
</script>

<template>
  <div
    class="grid gap-4"
    data-test="firewall-page"
  >
    <EmptyState
      v-if="!session.isEnterprise"
      :icon="ShieldCheck"
      :title="t('Available in the Enterprise edition')"
      :description="t('Firewalls are part of the Enterprise edition.')"
      data-test="firewall-gate"
    />
    <EmptyState
      v-else-if="failure === 'notfound'"
      :icon="ShieldCheck"
      :title="t('Firewall not found')"
      data-test="firewall-notfound"
    >
      <template #action>
        <Button
          variant="outline"
          data-test="firewall-back"
          @click="router.push('/Firewalls')"
        >
          {{ t('Back to Firewalls') }}
        </Button>
      </template>
    </EmptyState>
    <EmptyState
      v-else-if="failure === 'error' && !loaded"
      :icon="ShieldCheck"
      :title="t('Could not load the firewall')"
      data-test="firewall-error"
    >
      <template #action>
        <Button
          variant="outline"
          data-test="firewall-retry"
          @click="retry"
        >
          {{ t('Retry') }}
        </Button>
      </template>
    </EmptyState>
    <template v-else>
      <div
        class="rounded-xl border bg-card text-card-foreground"
        data-test="firewall-header"
      >
        <div class="flex flex-wrap items-center gap-4 px-6 py-5">
          <div
            class="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            <ShieldCheck class="size-5" />
          </div>
          <div class="min-w-0">
            <h1 class="truncate text-xl font-semibold tracking-tight">
              {{ title }}
            </h1>
            <div class="mt-0.5 text-sm text-muted-foreground">
              {{ t('Firewall') }} {{ id }}
            </div>
          </div>
        </div>
        <PageTabs
          v-model="tabModel"
          class="border-t"
          :tabs="pageTabs"
          data-test="firewall-tab"
        />
      </div>

      <SectionCard
        v-if="page.tab === 'details'"
        :title="t('Details')"
        data-test="firewall-details-card"
      >
        <form
          class="grid max-w-md gap-2"
          novalidate
          @submit.prevent="saveName"
        >
          <Label for="fw-name">{{ t('Firewall Name') }}</Label>
          <Input
            id="fw-name"
            v-model="nameInput"
            data-test="firewall-name"
          />
          <div>
            <Button
              type="submit"
              :disabled="!loaded || savingName"
              data-test="firewall-name-save"
            >
              {{ t('Save') }}
            </Button>
          </div>
        </form>
      </SectionCard>
      <FirewallRulesTab
        v-else-if="page.tab === 'rules'"
        :rules="rules"
        :ready="loaded"
        @add="openRule(null)"
        @edit="openRule"
        @remove="onRemoveRule"
      />
      <FirewallProfilesTab
        v-else-if="page.tab === 'profiles'"
        v-model:open="pickOpen"
        :users="users"
        :ready="loaded"
        :assign="assignProfiles"
        @remove="onRemoveUser"
      />
      <FirewallGroupsTab
        v-else
        v-model:open="groupsOpen"
        :groups="groups"
        :ready="loaded"
        :add="onAddGroup"
        @remove="onRemoveGroup"
      />
      <RuleDialog
        v-model:open="ruleOpen"
        :rule="editing"
        :save="onSaveRule"
      />
    </template>
  </div>
</template>
