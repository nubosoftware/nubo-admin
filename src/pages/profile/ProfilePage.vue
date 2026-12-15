<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Mail, UserPlus } from 'lucide-vue-next'
import ActionMenu, { type ActionMenuItem } from '@/components/app/ActionMenu.vue'
import PageTabs, { type PageTab } from '@/components/app/PageTabs.vue'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import type { PageContextSection } from '@/stores/pageContext'
import { createProfile, deleteProfile, getProfile, inviteProfile, updateProfile, type ProfileBody, type ProfileDetails } from '@/api/profiles'
import { deleteStorage, getStorage } from '@/api/storage'
import { enc } from '@/api/util'
import { formatStorage } from '@/lib/format'
import { isHttpError } from '@/lib/httpError'
import ProfileDetailsTab from './ProfileDetailsTab.vue'
import ProfileDeleteDialog from './ProfileDeleteDialog.vue'
import ProfileActivityTab from './ProfileActivityTab.vue'
import ProfileAppsTab from './ProfileAppsTab.vue'
import ProfileDevicesTab from './ProfileDevicesTab.vue'
import ProfileGroupsTab from './ProfileGroupsTab.vue'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()

const TOAST = { duration: 2000 }
const ok = (r: { status: string | number }) => Number(r.status) === 1

const id = computed(() => {
  const p = route.params.id
  return (Array.isArray(p) ? p[0] : p) ?? ''
})
const isNew = computed(() => id.value === '')
const canWrite = computed(() => session.checkPermission('/profiles', 'w'))

type Tab = 'details' | 'activity' | 'apps' | 'devices' | 'groups'
const tab = ref<Tab>('details')
const tabs = computed<Tab[]>(() => (isNew.value ? ['details'] : ['details', 'activity', 'apps', 'devices', 'groups']))
const tabLabels: Record<Tab, string> = {
  details: 'Details',
  activity: 'Activity',
  apps: 'Apps',
  devices: 'Devices',
  groups: 'Groups',
}

const details = ref<Record<string, unknown>>({ isActive: true })
const profile = ref<Required<Pick<ProfileDetails, 'apps' | 'devices' | 'groups'>>>({ apps: [], devices: [], groups: [] })
const generalSize = ref('')
const totalSize = ref('')
const saving = ref(false)
// True only after a successful load for the current id; Save/menu/resets stay off until then.
const loaded = ref(false)
const sizesLoading = ref(false)
const deleteOpen = ref(false)

const title = computed(() =>
  isNew.value ? t('New Profile') : `${details.value.firstname ?? ''} ${details.value.lastname ?? ''}`.trim(),
)
const initials = computed(() => {
  const f = String(details.value.firstname ?? '').trim()
  const l = String(details.value.lastname ?? '').trim()
  return ((f[0] ?? '') + (l[0] ?? '')).toUpperCase() || (id.value[0] ?? '').toUpperCase()
})
const on = (v: unknown) => v === true || v === 'true' || Number(v) === 1
const enabled = computed(() => {
  const a = details.value.isActive
  return a === undefined ? true : on(a)
})
const online = computed(() => profile.value.devices.some((d) => on((d as { isOnline?: unknown }).isOnline)))
// Counts come from the loaded profile; shown only once it loaded (no misleading 0 while loading).
const pageTabs = computed<PageTab[]>(() =>
  tabs.value.map((k) => ({
    value: k,
    label: t(tabLabels[k]),
    count: loaded.value && (k === 'apps' || k === 'devices' || k === 'groups') ? profile.value[k].length : undefined,
  })),
)
const tabModel = computed({ get: () => tab.value, set: (v: string) => (tab.value = v as Tab) })

// Chat context (inv §4.8-D): the profile header; each tab adds its own section while it is open.
usePageContext('page', (): PageContextSection => ({
  view: isNew.value ? 'new' : 'details',
  tab: tab.value,
  summary: isNew.value
    ? { canEdit: canWrite.value }
    : {
        email: id.value,
        name: title.value,
        isActive: enabled.value,
        online: online.value,
        appCount: loaded.value ? profile.value.apps.length : null,
        deviceCount: loaded.value ? profile.value.devices.length : null,
        groupCount: loaded.value ? profile.value.groups.length : null,
        canEdit: canWrite.value,
      },
}))

function setCrumbs() {
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Profiles'), to: '/Profiles' },
    { title: isNew.value ? t('New Profile') : id.value, to: `/Profile/${enc(id.value)}` },
  ])
}

async function sizeOf(email: string, sub?: string): Promise<string> {
  try {
    const r = await getStorage(email, sub)
    return ok(r) && r.data ? formatStorage(r.data) : t('N/A')
  } catch {
    return t('Error')
  }
}

async function loadSizes(email: string) {
  sizesLoading.value = true
  const [total, general] = await Promise.all([sizeOf(email), sizeOf(email, 'general')])
  if (id.value !== email) return
  totalSize.value = total
  generalSize.value = general
  sizesLoading.value = false
}

async function load() {
  tab.value = 'details'
  setCrumbs()
  // A new id never shows (or can save) the previous profile's data.
  loaded.value = isNew.value
  details.value = { isActive: true }
  profile.value = { apps: [], devices: [], groups: [] }
  totalSize.value = generalSize.value = ''
  sizesLoading.value = !isNew.value
  await fetchProfile()
}

/** Reload profile data without touching the tab (after device/app mutations, inv §3.2 #1). */
async function fetchProfile() {
  const email = id.value
  if (!email) {
    details.value = { isActive: true }
    profile.value = { apps: [], devices: [], groups: [] }
    totalSize.value = generalSize.value = ''
    return
  }
  try {
    const r = await getProfile(email)
    if (id.value !== email) return
    if (!ok(r)) {
      sizesLoading.value = false
      return // old page: no user message on failure
    }
    details.value = { ...r.details, email }
    loaded.value = true
    profile.value = { apps: r.apps ?? [], devices: r.devices ?? [], groups: r.groups ?? [] }
    await loadSizes(email)
  } catch {
    if (id.value === email) sizesLoading.value = false /* old page stays blank */
  }
}

watch(() => route.params.id, load, { immediate: true })

async function onSave(email: string, body: ProfileBody) {
  saving.value = true
  try {
    const creating = isNew.value
    const r = creating ? await createProfile(email, body) : await updateProfile(email, body)
    if (ok(r)) {
      toast.success(t(creating ? 'Profile added' : 'Profile saved'), TOAST)
      if (creating) router.replace(`/Profile/${enc(email)}`) // the id watcher reloads and fixes the breadcrumbs
      else await fetchProfile()
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch (e) {
    // No-response failures raise the shared network dialog; HTTP 403/500 get "Error" (old page: log only).
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

async function invite() {
  try {
    const r = await inviteProfile(id.value)
    if (ok(r)) toast.success(t('Invitation sent'), TOAST)
    else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function onDelete(removeStorage: boolean) {
  deleteOpen.value = false
  const email = id.value
  if (removeStorage) {
    try {
      await deleteStorage(email)
    } catch {
      /* old page swallows a storage failure */
    }
  }
  try {
    const r = await deleteProfile(email)
    if (ok(r)) {
      toast.success(t(removeStorage ? 'Profile and device data deleted' : 'Profile deleted'), TOAST)
      router.push('/Profiles')
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function resetStorage(kind: 'general' | 'all') {
  const general = kind === 'general'
  const yes = await confirm({
    title: t(general ? 'Are you sure you want to reset general storage data?' : 'Are you sure you want to reset all storage data?'),
    description: t(
      general
        ? 'This will permanently delete all general storage data for this user (excluding device storage).'
        : 'This will permanently delete ALL storage data for this user, including general storage and all device storage.',
    ),
    confirmText: t(general ? 'Reset General Storage' : 'Reset All Storage'),
    destructive: true,
  })
  if (!yes) return
  const email = id.value
  try {
    const r = await deleteStorage(email, general ? 'general' : undefined)
    if (ok(r)) {
      toast.success(t(general ? 'General storage data reset successfully' : 'All storage data reset successfully'), TOAST)
      await loadSizes(email)
    } else {
      toast.error(t(general ? 'Error resetting general storage data' : 'Error resetting all storage data'), TOAST)
    }
  } catch {
    toast.error(t(general ? 'Error resetting general storage data' : 'Error resetting all storage data'), TOAST)
  }
}

const menuItems = computed<ActionMenuItem[]>(() => [
  { label: t('Delete profile'), onSelect: () => (deleteOpen.value = true), destructive: true, dataTest: 'profile-delete' },
])
const pill = 'inline-flex items-center gap-1.5 rounded-full border px-2 py-px text-xs font-medium'
</script>

<template>
  <div
    class="grid gap-4"
    data-test="profile-page"
  >
    <div
      class="rounded-xl border bg-card text-card-foreground"
      data-test="profile-header"
    >
      <div class="flex flex-wrap items-center gap-4 px-6 py-5">
        <div
          class="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-base font-semibold text-primary-foreground"
          aria-hidden="true"
          data-test="profile-avatar"
        >
          <UserPlus
            v-if="isNew"
            class="size-5"
          />
          <template v-else>
            {{ initials }}
          </template>
        </div>
        <div class="min-w-0">
          <h1 class="truncate text-xl font-semibold tracking-tight">
            {{ title }}
          </h1>
          <div
            v-if="!isNew"
            class="mt-0.5 flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground"
          >
            <span class="truncate">{{ id }}</span>
            <template v-if="loaded">
              <span
                :class="[pill, enabled ? 'border-success/35 bg-success/10 text-success' : 'border-destructive/35 bg-destructive/10 text-destructive']"
                data-test="profile-badge-enabled"
              >
                <span class="size-1.5 rounded-full bg-current" />{{ t(enabled ? 'Enabled' : 'Disabled') }}
              </span>
              <span
                :class="[pill, online ? 'border-success/35 bg-success/10 text-success' : 'text-foreground']"
                data-test="profile-badge-online"
              >
                <span
                  class="size-1.5 rounded-full"
                  :class="online ? 'bg-current' : 'bg-muted-foreground'"
                />{{ t(online ? 'Online' : 'Offline') }}
              </span>
            </template>
          </div>
        </div>
        <div
          v-if="!isNew && canWrite && loaded"
          class="ms-auto flex items-center gap-2"
        >
          <Button
            variant="outline"
            data-test="profile-invite"
            @click="invite"
          >
            <Mail class="size-4" />{{ t('Send invitation') }}
          </Button>
          <ActionMenu
            :items="menuItems"
            data-test="profile-menu"
          />
        </div>
      </div>
      <PageTabs
        v-if="!isNew"
        v-model="tabModel"
        class="border-t"
        :tabs="pageTabs"
        data-test="profile-tab"
      />
    </div>

    <ProfileDetailsTab
      v-if="tab === 'details'"
      :details="details"
      :is-new="isNew"
      :email="id"
      :general-size="generalSize"
      :total-size="totalSize"
      :saving="saving"
      :ready="loaded"
      :sizes-loading="sizesLoading"
      @save="onSave"
      @reset-general="resetStorage('general')"
      @reset-all="resetStorage('all')"
    />
    <ProfileActivityTab
      v-else-if="tab === 'activity'"
      :email="id"
      :details="details"
    />
    <ProfileAppsTab
      v-else-if="tab === 'apps'"
      :email="id"
      :apps="profile.apps"
      @reload="fetchProfile"
    />
    <ProfileDevicesTab
      v-else-if="tab === 'devices'"
      :email="id"
      :devices="profile.devices"
      @reload="fetchProfile"
    />
    <ProfileGroupsTab
      v-else
      :groups="profile.groups"
    />

    <ProfileDeleteDialog
      v-model:open="deleteOpen"
      :profile-name="id"
      @confirm="onDelete"
    />
  </div>
</template>
