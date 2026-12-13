<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import SectionCard from '@/components/app/SectionCard.vue'
import SecretField from '@/components/app/SecretField.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  deleteEntra,
  getEntra,
  saveEntra,
  saveEntraDomains,
  syncEntra,
  type EntraConfig,
  type EntraGroupInfo,
  type EntraReply,
  type EntraSaveBody,
  type EntraSyncCounts,
} from '@/api/entra'
import { useSessionStore } from '@/stores/session'
import EntraConfirm from './EntraConfirm.vue'
import EntraGroupPicker, { type EntraGroup } from './EntraGroupPicker.vue'
import { errText, messageOr } from '@/lib/httpError'

/** Directory sync card (old Entra.vue main card). Emits the main GET's error so the page gate can show 404/403 states. */
const emit = defineEmits<{ loadFailed: [unknown] }>()
const { t } = useI18n()
const session = useSessionStore()
const TOAST = { duration: 2000 }
const formId = `entra-form-${useId()}`
const domainFormId = `entra-domain-form-${useId()}`
// Status 0 from PUT when the config was stored but the cron could not be registered (ruling §1.8-1).
const CRON_FAILED = 'Config saved, but scheduling the sync job failed'

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const syncing = ref(false)
const configured = ref(false)
const canEditDomains = ref(false)
const tenantId = ref('')
const clientId = ref('')
const clientSecret = ref('')
const hasSecret = ref(false)
const domains = ref<string[]>([])
const newDomain = ref('')
const domainSaving = ref(false)
const deltaSync = ref(false)
const nestedGroups = ref(false)
const syncAllUsers = ref(false)
const savedSyncAllUsers = ref(false)
const selectedGroups = ref<string[]>([])
const groupNames = ref<Record<string, string>>({})
const groupCounts = ref<Record<string, number | null>>({})
const last = ref<Pick<EntraConfig, 'lastSyncTime' | 'lastFullSyncTime' | 'lastSyncMode' | 'lastSyncStatus' | 'lastSyncMessage'>>({})
const syncResult = ref<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null)
const touched = ref(false)
const blurred = ref<Record<string, boolean>>({})
const showErr = (f: 'tenantId' | 'clientId' | 'clientSecret') => (touched.value || blurred.value[f] ? errors.value[f] : '')

const modeDialog = ref(false)
const groupDialog = ref(false)
const groupToRemove = ref<string | null>(null)
const domainDialog = ref(false)
const domainToRemove = ref<string | null>(null)
const removeDialog = ref(false)
const removing = ref(false)
const blockedDialog = ref(false)
const blockedText = ref('')

const blank = (v: string) => !String(v ?? '').trim()
const errors = computed(() => ({
  tenantId: blank(tenantId.value) ? t('Required') : '',
  clientId: blank(clientId.value) ? t('Required') : '',
  clientSecret: !hasSecret.value && blank(clientSecret.value) ? t('Required') : '',
}))
const valid = computed(() => !errors.value.tenantId && !errors.value.clientId && !errors.value.clientSecret)
const canAddDomain = computed(() => !!newDomain.value.trim() && configured.value && !loadError.value && !domainSaving.value)

const isMainDomain = (d: string) => String(d).toLowerCase() === String(session.mainDomain || '').toLowerCase()
const groupName = (id: string) => groupNames.value[id] || id
function groupLabel(id: string | null) {
  if (!id) return ''
  const n = groupName(id)
  const c = groupCounts.value[id]
  if (c === null || c === undefined) return n
  return `${n} (${t('{n} members', { n: c })})`
}
function formatTime(v: string) {
  const d = new Date(v)
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString()
}

function applyGroupsInfo(list?: EntraGroupInfo[]) {
  const names: Record<string, string> = {}
  const counts: Record<string, number | null> = {}
  for (const g of list ?? []) {
    names[g.id] = g.displayName
    counts[g.id] = g.memberCount === undefined ? null : g.memberCount
  }
  groupNames.value = { ...groupNames.value, ...names }
  groupCounts.value = counts
}
function applyLast(c: EntraConfig) {
  last.value = {
    lastSyncTime: c.lastSyncTime,
    lastFullSyncTime: c.lastFullSyncTime,
    lastSyncMode: c.lastSyncMode,
    lastSyncStatus: c.lastSyncStatus,
    lastSyncMessage: c.lastSyncMessage,
  }
}
function applyConfig(r: Omit<EntraReply, 'status'>) {
  canEditDomains.value = !!r.canEditDomains
  applyGroupsInfo(r.selectedGroupsInfo)
  const c = r.config
  configured.value = !!c
  if (!c) return
  tenantId.value = c.tenantId ?? ''
  clientId.value = c.clientId ?? ''
  hasSecret.value = !!c.hasSecret
  clientSecret.value = ''
  domains.value = c.allowedDomains ?? []
  deltaSync.value = !!c.deltaSync
  nestedGroups.value = !!c.nestedGroups
  syncAllUsers.value = savedSyncAllUsers.value = !!c.syncAllUsers
  selectedGroups.value = c.selectedGroups ?? []
  applyLast(c)
  touched.value = false
  blurred.value = {}
}

async function load() {
  loading.value = true
  try {
    const r = await getEntra()
    if (Number(r.status) === 1) {
      loadError.value = ''
      applyConfig(r)
    } else {
      loadError.value = messageOr(r.message, t('Error'))
    }
  } catch (e) {
    loadError.value = errText(e, t('Error'))
    emit('loadFailed', e)
  } finally {
    loading.value = false
  }
}

/** After a sync: only the last-sync fields, errors ignored (old `refreshLastSync`). */
async function refreshLastSync() {
  try {
    const r = await getEntra()
    if (Number(r.status) === 1 && r.config) applyLast(r.config)
  } catch {
    /* ignored */
  }
}

function onDelta(v: boolean | 'indeterminate') {
  deltaSync.value = v === true
  if (deltaSync.value) nestedGroups.value = false
}
function onNested(v: boolean | 'indeterminate') {
  nestedGroups.value = v === true
  if (nestedGroups.value) deltaSync.value = false
}
// Switching the saved mode either way changes which users are synced: confirm first; nested is unchecked only once
// the switch is confirmed, so Cancel leaves every option as it was.
function onSyncAllUsers(v: boolean | 'indeterminate') {
  syncAllUsers.value = v === true
  if (configured.value && syncAllUsers.value !== savedSyncAllUsers.value) modeDialog.value = true
  else applyMode()
}
function applyMode() {
  if (syncAllUsers.value) nestedGroups.value = false
}
function confirmMode() {
  modeDialog.value = false
  applyMode()
}
function cancelMode() {
  modeDialog.value = false
  syncAllUsers.value = savedSyncAllUsers.value
}

function addGroup(g: EntraGroup) {
  groupNames.value = { ...groupNames.value, [g.id]: g.displayName }
  if (!selectedGroups.value.includes(g.id)) selectedGroups.value = [...selectedGroups.value, g.id]
}
function askRemoveGroup(id: string) {
  groupToRemove.value = id
  groupDialog.value = true
}
function removeGroup() {
  selectedGroups.value = selectedGroups.value.filter((g) => g !== groupToRemove.value)
  groupDialog.value = false
}

async function save() {
  touched.value = true
  // After a failed load the form does not show the stored config: saving would overwrite it.
  if (loadError.value || !valid.value || saving.value) return
  saving.value = true
  const body: EntraSaveBody = {
    tenantId: tenantId.value.trim(),
    clientId: clientId.value.trim(),
    selectedGroups: selectedGroups.value,
    deltaSync: deltaSync.value,
    nestedGroups: nestedGroups.value,
    syncAllUsers: syncAllUsers.value,
  }
  if (clientSecret.value) body.clientSecret = clientSecret.value
  try {
    const r = await saveEntra(body)
    if (Number(r.status) === 1) {
      applyConfig({ config: r.config, selectedGroupsInfo: r.selectedGroupsInfo, canEditDomains: canEditDomains.value })
      toast.success(t('Saved'), TOAST)
    } else {
      toast.error(messageOr(r.message, t('Error')), TOAST)
      // The config was stored even though the reply is status 0: show what the server now has.
      if (messageOr(r.message, '').startsWith(CRON_FAILED)) await load()
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    saving.value = false
  }
}

async function saveDomains(list: string[]) {
  domainSaving.value = true
  try {
    const r = await saveEntraDomains(list)
    if (Number(r.status) === 1) {
      domains.value = r.config?.allowedDomains ?? list
      toast.success(t('Saved'), TOAST)
    } else {
      toast.error(messageOr(r.message, t('Error')), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    domainSaving.value = false
  }
}
/** Its own form (ruling §1.8-3/4): Enter adds only, with the same guards as the button. */
function addDomain() {
  if (!canAddDomain.value) return
  const d = newDomain.value.trim().toLowerCase()
  newDomain.value = ''
  if (!domains.value.includes(d)) void saveDomains([...domains.value, d])
}
function askRemoveDomain(d: string) {
  if (domainSaving.value) return
  domainToRemove.value = d
  domainDialog.value = true
}
function removeDomain() {
  const d = domainToRemove.value
  domainDialog.value = false
  void saveDomains(domains.value.filter((x) => x !== d))
}

function formatCounts(c?: EntraSyncCounts) {
  if (!c) return ''
  const parts: string[] = []
  const add = (n: number | undefined, key: string) => {
    if (n) parts.push(`${n} ${t(key)}`)
  }
  add(c.created, 'new')
  add(c.updated, 'updated')
  add(c.disabled, 'disabled')
  add(c.skipped, 'skipped')
  add(c.failed, 'failed')
  return parts.length ? ` (${parts.join(', ')})` : ''
}

async function syncNow(force: boolean) {
  blockedDialog.value = false
  if (syncing.value) return
  syncing.value = true
  syncResult.value = null
  try {
    const r = await syncEntra(force)
    if (Number(r.status) !== 1) {
      syncResult.value = { type: 'error', text: messageOr(r.message, t('Error')) }
      return
    }
    const res = r.result ?? ({} as NonNullable<typeof r.result>)
    const counts = formatCounts(res.counts)
    const resMsg = messageOr(res.message, '')
    if (res.status === 'ok') {
      syncResult.value = { type: 'success', text: t('Sync completed') + counts }
    } else if (res.status === 'partial') {
      syncResult.value = { type: 'warning', text: t('Sync completed with errors') + counts + (resMsg ? `: ${resMsg}` : '') }
    } else if (res.status === 'busy') {
      syncResult.value = { type: 'warning', text: messageOr(res.message, t('A sync is already running')) }
    } else if (res.status === 'blocked') {
      blockedText.value = `${messageOr(res.message, t('This sync would disable many users.'))} ${t('Run anyway?')}`
      blockedDialog.value = true
      syncResult.value = { type: 'warning', text: resMsg ? `${t('Sync blocked')}: ${resMsg}` : t('Sync blocked') }
    } else {
      syncResult.value = { type: 'error', text: messageOr(res.message, t('Sync failed')) }
    }
    await refreshLastSync()
  } catch (e) {
    syncResult.value = { type: 'error', text: errText(e, t('Error')) }
  } finally {
    syncing.value = false
  }
}

async function removeConfig() {
  removeDialog.value = false
  if (removing.value) return
  removing.value = true
  try {
    const r = await deleteEntra()
    if (Number(r.status) === 1) {
      toast.success(t('Entra configuration removed'), TOAST)
      configured.value = false
      tenantId.value = clientId.value = clientSecret.value = ''
      hasSecret.value = false
      selectedGroups.value = []
      domains.value = []
      deltaSync.value = nestedGroups.value = syncAllUsers.value = savedSyncAllUsers.value = false
      last.value = {}
      syncResult.value = null
      touched.value = false
      blurred.value = {}
    } else {
      toast.error(messageOr(r.message, t('Error')), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    removing.value = false
  }
}

const resultClass = computed(() => {
  const type = syncResult.value?.type
  if (type === 'success') return 'sync-success border-success/40 text-success'
  if (type === 'warning') return 'sync-warning border-warning/40 text-warning'
  return 'sync-error border-destructive/40 text-destructive'
})

onMounted(load)
</script>

<template>
  <SectionCard
    :title="t('Directory sync')"
    data-test="entra-sync-card"
  >
    <div
      v-if="loading"
      class="flex justify-center py-8"
      data-test="entra-loading"
    >
      <Loader2 class="text-muted-foreground size-6 animate-spin" />
    </div>
    <div
      v-else
      class="space-y-6"
    >
      <Alert
        v-if="loadError"
        variant="destructive"
        data-test="entra-load-error"
      >
        <AlertDescription>{{ loadError }}</AlertDescription>
      </Alert>

      <form
        :id="formId"
        class="space-y-3"
        novalidate
        @submit.prevent="save"
      >
        <h3 class="text-sm font-semibold">
          {{ t('Credentials') }}
        </h3>
        <div class="space-y-2">
          <Label for="entra-tenant">{{ t('Tenant ID') }}</Label>
          <Input
            id="entra-tenant"
            v-model="tenantId"
            :aria-invalid="showErr('tenantId') ? true : undefined"
            data-test="entra-tenant"
            @blur="blurred.tenantId = true"
          />
          <p
            v-if="showErr('tenantId')"
            class="text-destructive text-sm"
            data-test="entra-tenant-error"
          >
            {{ errors.tenantId }}
          </p>
        </div>
        <div class="space-y-2">
          <Label for="entra-client">{{ t('Client ID') }}</Label>
          <Input
            id="entra-client"
            v-model="clientId"
            :aria-invalid="showErr('clientId') ? true : undefined"
            data-test="entra-client"
            @blur="blurred.clientId = true"
          />
          <p
            v-if="showErr('clientId')"
            class="text-destructive text-sm"
            data-test="entra-client-error"
          >
            {{ errors.clientId }}
          </p>
        </div>
        <SecretField
          id="entra-secret"
          v-model="clientSecret"
          :label="t('Client secret')"
          :placeholder="hasSecret ? t('Saved - leave empty to keep') : ''"
          :error="showErr('clientSecret')"
          data-test="entra-secret"
          @blur="blurred.clientSecret = true"
        />
        <Alert data-test="entra-permissions">
          <AlertDescription>
            <span>
              {{ t('Grant the app registration these Microsoft Graph application permissions (admin consent required):') }}
              <b>GroupMember.Read.All</b>, <b>User.Read.All</b>
            </span>
          </AlertDescription>
        </Alert>
      </form>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold">
          {{ t('Email domains') }}
        </h3>
        <div
          class="flex flex-wrap gap-1"
          data-test="entra-domains"
        >
          <span
            v-for="d in domains"
            :key="d"
            class="bg-muted inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm"
            :data-test="`entra-domain-${d}`"
          >
            {{ d }}
            <button
              v-if="canEditDomains && !isMainDomain(d)"
              type="button"
              :disabled="domainSaving"
              class="text-muted-foreground hover:text-foreground"
              :aria-label="t('Remove')"
              :data-test="`entra-domain-close-${d}`"
              @click="askRemoveDomain(d)"
            >
              <X class="size-3.5" />
            </button>
          </span>
          <span
            v-if="domains.length === 0"
            class="text-sm"
          >{{ session.mainDomain }} ({{ t('organization domain') }})</span>
        </div>
        <form
          v-if="canEditDomains"
          :id="domainFormId"
          class="flex items-center gap-2"
          novalidate
          @submit.prevent="addDomain"
        >
          <Input
            v-model="newDomain"
            :placeholder="t('Add email domain')"
            :aria-label="t('Add email domain')"
            class="max-w-sm"
            data-test="entra-new-domain"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            :disabled="!canAddDomain"
            data-test="entra-add-domain"
          >
            {{ t('Add') }}
          </Button>
        </form>
        <p
          v-else
          class="text-muted-foreground text-xs"
          data-test="entra-domains-readonly"
        >
          {{ t('Only a super administrator can change the email domains.') }}
        </p>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold">
          {{ t('Sync options') }}
        </h3>
        <label class="flex items-center gap-2 text-sm">
          <Checkbox
            :model-value="deltaSync"
            data-test="entra-delta"
            @update:model-value="onDelta"
          />
          {{ t('Delta sync (only changes since the last sync)') }}
        </label>
        <label class="flex items-center gap-2 text-sm">
          <Checkbox
            :model-value="nestedGroups"
            :disabled="syncAllUsers"
            data-test="entra-nested"
            @update:model-value="onNested"
          />
          {{ t('Include nested groups') }}
        </label>
        <p class="text-muted-foreground text-xs">
          {{ t('The two options are mutually exclusive. With delta sync select every group to sync, including nested ones.') }}
        </p>
        <label class="flex items-center gap-2 pt-2 text-sm">
          <Checkbox
            :model-value="syncAllUsers"
            data-test="entra-all-users"
            @update:model-value="onSyncAllUsers"
          />
          {{ t('Sync all users in the tenant') }}
        </label>
        <p
          v-if="syncAllUsers"
          class="text-muted-foreground text-xs"
          data-test="entra-all-users-hint"
        >
          {{ t('Guest users are not synced. Selected groups are kept, but ignored while all users are synced.') }}
        </p>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold">
          {{ t('Groups to sync') }}
        </h3>
        <EntraGroupPicker
          :label="t('Search Entra groups')"
          :disabled="!configured || syncAllUsers"
          @pick="addGroup"
        />
        <p
          v-if="!configured"
          class="text-muted-foreground text-xs"
          data-test="entra-group-hint"
        >
          {{ t('Save the credentials first to search groups') }}
        </p>
        <div
          class="flex flex-wrap gap-1"
          data-test="entra-selected-groups"
        >
          <span
            v-for="id in selectedGroups"
            :key="id"
            class="bg-muted inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm"
            :class="{ 'opacity-50': syncAllUsers }"
            :data-test="`entra-group-chip-${id}`"
          >
            {{ groupLabel(id) }}
            <button
              v-if="!syncAllUsers"
              type="button"
              class="text-muted-foreground hover:text-foreground"
              :aria-label="t('Remove')"
              :data-test="`entra-group-close-${id}`"
              @click="askRemoveGroup(id)"
            >
              <X class="size-3.5" />
            </button>
          </span>
          <span
            v-if="selectedGroups.length === 0"
            class="text-muted-foreground text-sm"
          >{{ t('No groups selected') }}</span>
        </div>
      </section>

      <div class="space-y-1">
        <Button
          type="submit"
          :form="formId"
          :disabled="!valid || !!loadError || saving"
          data-test="entra-save"
        >
          <Loader2
            v-if="saving"
            class="size-4 animate-spin"
          />
          {{ t('Save') }}
        </Button>
        <p
          class="text-muted-foreground text-xs"
          data-test="entra-save-caption"
        >
          {{ t('Saving starts a sync when groups are selected or all users are synced') }}
        </p>
        <p
          v-if="saving"
          class="text-muted-foreground text-xs"
          data-test="entra-save-progress"
        >
          {{ t('This can take up to a minute') }}
        </p>
      </div>

      <section class="space-y-2 border-t pt-6">
        <h3 class="text-sm font-semibold">
          {{ t('Synchronization') }}
        </h3>
        <div
          v-if="configured"
          class="text-sm"
          data-test="entra-last-sync"
        >
          <div v-if="last.lastSyncTime">
            {{ t('Last sync') }}: {{ formatTime(last.lastSyncTime) }} - {{ t('mode') }}: {{ last.lastSyncMode ? t(last.lastSyncMode) : '' }},
            <b>{{ last.lastSyncStatus ? t(last.lastSyncStatus) : '' }}</b><span v-if="last.lastSyncMessage"> - {{ last.lastSyncMessage }}</span>
          </div>
          <div v-else>
            {{ t('Not synced yet') }}
          </div>
          <div v-if="last.lastFullSyncTime">
            {{ t('Last full sync') }}: {{ formatTime(last.lastFullSyncTime) }}
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <Button
            :disabled="!configured || !!loadError || syncing"
            data-test="entra-sync"
            @click="syncNow(false)"
          >
            <Loader2
              v-if="syncing"
              class="size-4 animate-spin"
            />
            {{ t('Sync now') }}
          </Button>
          <span
            v-if="syncing"
            class="text-muted-foreground text-xs"
            data-test="entra-sync-progress"
          >{{ t('Syncing… this can take several minutes') }}</span>
        </div>
        <div
          v-if="syncResult"
          role="status"
          class="rounded-lg border px-4 py-3 text-sm"
          :class="resultClass"
          :data-type="syncResult.type"
          data-test="entra-sync-result"
        >
          {{ syncResult.text }}
        </div>
      </section>

      <div class="border-t pt-6">
        <Button
          variant="outline"
          class="border-destructive/50 text-destructive hover:text-destructive"
          :disabled="!configured || !!loadError || removing"
          data-test="entra-remove"
          @click="removeDialog = true"
        >
          {{ t('Remove Entra configuration') }}
        </Button>
      </div>
    </div>

    <EntraConfirm
      :open="removeDialog"
      :title="t('Remove Entra configuration?')"
      :ok-text="t('Remove')"
      ok-test="entra-remove-ok"
      cancel-test="entra-remove-cancel"
      @ok="removeConfig"
      @cancel="removeDialog = false"
    >
      {{ t('Synced users and groups are kept, but no longer synchronized.') }}
    </EntraConfirm>

    <EntraConfirm
      :open="groupDialog"
      :title="t('Remove group from sync?')"
      :ok-text="t('Remove')"
      ok-test="entra-group-remove-ok"
      cancel-test="entra-group-remove-cancel"
      text-test="entra-group-remove-text"
      @ok="removeGroup"
      @cancel="groupDialog = false"
    >
      {{ t('Users who belong only to this group will be disabled at the next sync after you save.') }}
      <b data-test="entra-group-remove-name">{{ groupLabel(groupToRemove) }}</b>
    </EntraConfirm>

    <EntraConfirm
      :open="modeDialog"
      :title="syncAllUsers ? t('Sync all users in the tenant?') : t('Sync only the selected groups?')"
      :ok-text="t('Continue')"
      :destructive="false"
      persistent
      ok-test="entra-mode-ok"
      cancel-test="entra-mode-cancel"
      text-test="entra-mode-text"
      @ok="confirmMode"
      @cancel="cancelMode"
    >
      {{ syncAllUsers
        ? t('At the next sync, the Entra groups synced to Nubo are kept with their apps, but their members are removed. Every user of the tenant in the allowed email domains is synced. Guest users are not synced, and existing guest users will be disabled.')
        : t('At the next sync, users who are not in a selected group will be disabled.') }}
    </EntraConfirm>

    <EntraConfirm
      :open="domainDialog"
      :title="t('Remove email domain?')"
      :ok-text="t('Remove')"
      ok-test="entra-domain-remove-ok"
      cancel-test="entra-domain-remove-cancel"
      text-test="entra-domain-remove-text"
      @ok="removeDomain"
      @cancel="domainDialog = false"
    >
      {{ t('Users with this domain will be disabled at the next sync.') }}
      <b>{{ domainToRemove }}</b>
    </EntraConfirm>

    <EntraConfirm
      :open="blockedDialog"
      :title="t('Sync blocked')"
      :ok-text="t('Run anyway')"
      ok-test="entra-force-sync"
      cancel-test="entra-blocked-cancel"
      text-test="entra-blocked-text"
      @ok="syncNow(true)"
      @cancel="blockedDialog = false"
    >
      {{ blockedText }}
    </EntraConfirm>
  </SectionCard>
</template>
