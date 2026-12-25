<script setup lang="ts">
import { computed, h, markRaw, ref, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { PackageSearch } from 'lucide-vue-next'
import AppIcon from '@/components/app/AppIcon.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import PageTabs, { type PageTab } from '@/components/app/PageTabs.vue'
import { Badge } from '@/components/ui/badge'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import { useActions } from '@/composables/useActions'
import { useConfirm } from '@/composables/useConfirm'
import { usePageState } from '@/composables/usePageState'
import {
  getAppDetails, installAppToGroup, installAppToProfiles, saveAppDetails, uninstallAppFromGroup, uninstallAppFromProfile,
  type AppDetailsBody, type AppDetailsData, type AppDetailsReply,
} from '@/api/appDetails'
import type { GroupRef } from '@/api/groups'
import { enc } from '@/api/util'
import { isHttpError } from '@/lib/httpError'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import { appTabSource, getExtensions } from '@/extensions/registry'
import { useAppSources } from './useAppSources'
import AppDetailsTab from './AppDetailsTab.vue'
import AppGroupsTab from './AppGroupsTab.vue'
import AppProfilesTab from './AppProfilesTab.vue'

const route = useRoute()
const { t, te } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()
const act = useActions()
const TOAST = { duration: 2000 }
const ok = (r: { status: string | number }) => Number(r.status) === 1

const pkg = computed(() => {
  const p = route.params.packageName
  return (Array.isArray(p) ? p[0] : p) ?? ''
})
const canWrite = computed(() => session.checkPermission('/apps', 'w'))
const canInstall = computed(() => session.checkPermission('/apps', 'i'))

type Tab = 'details' | 'profiles' | 'groups'
const TABS: Tab[] = ['details', 'profiles', 'groups']
// Own page-state key (the old page shared `page_data_AppDetails` with Firewall: ruling §2.4).
const pageState = usePageState('AppDetails', { tab: 'details' as Tab }, ['tab'], (v) => ({ tab: TABS.includes(v.tab) ? v.tab : 'details' }))
// A plugin tab (`app.tabs`) is kept apart from the persisted core tab, which only knows the three core values.
const pluginTab = ref<string | null>(null)
const tab = computed({
  get: (): string => pluginTab.value ?? pageState.value.tab,
  set: (v: string) => {
    if (TABS.includes(v as Tab)) {
      pluginTab.value = null
      pageState.value = { tab: v as Tab }
    } else pluginTab.value = v
  },
})

interface ExtTab { value: string; label: string; component: Component }
const extTabs = ref<ExtTab[]>([])
const sources = useAppSources()
// "Managed" (a source such as App Builder owns the app) comes only from a successful lookup. It only picks the header
// version here; Profiles and Groups are assigned like any app, and core Delete stays hidden (AppsPage).
const managed = computed(() => loaded.value && sources.infoFor(pkg.value)?.managed === true)
// Header version of a managed app: the source's own label + version (the APK version is only the wrapper's).
const managedVersion = computed(() => {
  const i = sources.infoFor(pkg.value)
  return managed.value && i ? [i.label, i.version].filter(Boolean).join(' ') : ''
})
const runsOn = computed(() => (loaded.value && sources.infoFor(pkg.value)?.runsOn) || '')
/** False only when the source says the app has no Android package (then there is no wrapper). */
const packaged = computed(() => sources.infoFor(pkg.value)?.packaged !== false)
const SOURCE_TIMEOUT = 5000
// A plugin tab's label: `plugins.<plugin id>.<labelKey>` when the plugin's locales define it, else core message / plain text.
function extLabel(labelKey: string, source: string | undefined): string {
  const own = source ? `plugins.${source}.${labelKey}` : ''
  return own && (te(own) || te(own, 'en')) ? t(own) : t(labelKey)
}
async function appliesTo(tb: { appliesTo(p: string): Promise<boolean> }, p: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), SOURCE_TIMEOUT) })
    return (await Promise.race([Promise.resolve().then(() => tb.appliesTo(p)), timeout])) === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
async function loadExtensions() {
  const mine = pkg.value
  const defs = getExtensions('app.tabs')
  const [flags] = await Promise.all([
    Promise.all(defs.map((d) => appliesTo(d, mine))),
    sources.load([mine]),
  ])
  if (pkg.value !== mine) return
  extTabs.value = defs
    .filter((_, i) => flags[i])
    .map((d) => ({ value: d.value, label: extLabel(d.labelKey, appTabSource(d.value)), component: markRaw(d.component) }))
  applyQueryTab()
}
// `?tab=<value>`: a core tab or a loaded plugin tab. A plugin value that is not loaded yet is applied by loadExtensions.
function applyQueryTab() {
  const want = route.query?.tab
  const wanted = Array.isArray(want) ? want[0] : want
  if (!wanted) return
  if (TABS.includes(wanted as Tab) || extTabs.value.some((x) => x.value === wanted)) tab.value = wanted
}
watch(() => route.query?.tab, applyQueryTab)

const details = ref<AppDetailsData>({})
const profiles = ref<NonNullable<AppDetailsReply['emails']>>([])
const groups = ref<GroupRef[]>([])
const total = ref(0)
// True only after a successful load for the current package; Save/assign/remove stay off until then.
const loaded = ref(false)
const notFound = ref(false)
const saving = ref(false)
const pickOpen = ref(false)
const groupsTab = ref<InstanceType<typeof AppGroupsTab>>()

const title = computed(() => details.value.appname || pkg.value)

// Chat context (inv §4.8-D): the app header; each tab adds its own section while it is open.
usePageContext('page', () => {
  const d = details.value
  const base = d.base_image_app
  return {
    view: 'details',
    tab: tab.value,
    summary: {
      packageName: pkg.value,
      appName: d.appname ?? null,
      versionName: d.versionname ?? null,
      versionCode: d.versioncode ?? null,
      displayProtocol: d.displayprotocol ?? null,
      baseImageApp: base === undefined || base === null ? null : base === true || base === 'true' || Number(base) === 1,
      totalProfiles: loaded.value ? total.value : null,
      loaded: loaded.value,
      notFound: notFound.value,
      canEdit: canWrite.value,
      canInstall: canInstall.value,
    },
  }
})
function setCrumbs() {
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Apps'), to: '/Apps' },
    { title: loaded.value ? title.value : pkg.value, to: `/App/${enc(pkg.value)}` },
  ])
}

async function fetchApp() {
  const mine = pkg.value
  try {
    const r = await getAppDetails(mine)
    if (pkg.value !== mine) return
    if (!ok(r) || !r.appDetails) {
      notFound.value = true
      return
    }
    details.value = r.appDetails
    profiles.value = r.emails ?? []
    groups.value = r.groups ?? []
    total.value = r.totalNumOfUsers ?? 0
    notFound.value = false
    loaded.value = true
    setCrumbs()
    void loadExtensions()
  } catch {
    /* no response: the shell shows the network dialog, the page stays blank */
  }
}

watch(
  pkg,
  () => {
    loaded.value = false
    notFound.value = false
    details.value = {}
    profiles.value = []
    groups.value = []
    total.value = 0
    pickOpen.value = false
    extTabs.value = []
    pluginTab.value = null
    setCrumbs()
    void fetchApp()
  },
  { immediate: true },
)

async function onSave(body: AppDetailsBody) {
  const mine = pkg.value
  saving.value = true
  try {
    const r = await saveAppDetails(mine, body)
    if (ok(r)) {
      toast.success(t('Saved'), TOAST)
      if (pkg.value === mine) await fetchApp()
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch (e) {
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

// "Install App" / "Add to Appstore": success is status 1 or 2 (inv §2.2).
async function chooseInstall(what: string): Promise<'install' | 'store' | null> {
  const id = await act({
    title: t('Add App'),
    description: t('Are you sure you want to add app to the', { what }),
    actions: [
      { id: 'cancel', label: t('Cancel'), variant: 'outline' },
      { id: 'install', label: t('Install App'), variant: 'default' },
      { id: 'store', label: t('Add to Appstore'), variant: 'secondary' },
    ],
  })
  return id === 'install' || id === 'store' ? id : null
}
async function runInstall(call: () => Promise<{ status: string | number }>): Promise<boolean> {
  const mine = pkg.value
  try {
    const r = await call()
    const good = Number(r.status) === 1 || Number(r.status) === 2
    if (good) {
      toast.success(t('Added'), TOAST)
      if (pkg.value === mine) await fetchApp()
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch (e) {
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
  }
  return true
}

/**
 * PickProfilesDialog `assign`: the install confirmation opens over the picker (kit dialogs stack above page dialogs).
 * Cancel returns to the picker with its cross-page selection (old page); Install / Add to Appstore runs the call and
 * then the picker closes. Resolves after the whole flow.
 */
async function assignProfiles(emails: string[]): Promise<boolean> {
  if (!loaded.value) return false
  const c = await chooseInstall(t('selected profiles'))
  if (!c) return false // keeps the picker open, selection intact
  return runInstall(() => installAppToProfiles(pkg.value, emails, c === 'store'))
}

/** Add Groups row click: the confirmation opens over the list; the list closes only after Install / Add to Appstore. */
async function pickGroup(g: GroupRef) {
  if (!loaded.value) return
  const c = await chooseInstall(t('selected group', { groupName: g.groupName }))
  if (!c) return // back to the list
  groupsTab.value?.closeAdd()
  await runInstall(() => installAppToGroup(pkg.value, g.groupName, g.adDomain ?? '', c === 'store'))
}

async function uninstall(label: string, call: () => Promise<{ status: string | number }>) {
  if (!loaded.value) return
  const yes = await confirm({
    title: t('Remove App'),
    description: t('Are you sure you want to remove app from', { name: label }),
    confirmText: t('Uninstall App'),
    destructive: true,
  })
  if (!yes) return
  const mine = pkg.value
  try {
    const r = await call()
    if (ok(r)) {
      toast.success(t('App uninstalled'), TOAST)
      if (pkg.value === mine) await fetchApp()
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch (e) {
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
  }
}
const removeProfile = (p: { email: string; firstname?: string; lastname?: string }) =>
  uninstall(`${p.firstname ?? ''} ${p.lastname ?? ''}`.trim() || p.email, () => uninstallAppFromProfile(pkg.value, p.email))
const removeGroup = (g: GroupRef) => uninstall(g.groupName, () => uninstallAppFromGroup(pkg.value, g.groupName, g.adDomain ?? ''))

const pageTabs = computed<PageTab[]>(() => [
  { value: 'details', label: t('Details') },
  { value: 'profiles', label: t('Profiles'), count: loaded.value ? profiles.value.length : undefined },
  { value: 'groups', label: t('Groups'), count: loaded.value ? groups.value.length : undefined },
  ...extTabs.value.map((x) => ({ value: x.value, label: x.label })),
])
const activeExt = computed(() => extTabs.value.find((x) => x.value === tab.value))
const renderExt = () => (activeExt.value ? h(activeExt.value.component, { packageName: pkg.value }) : null)
</script>

<template>
  <div
    class="grid grid-cols-[minmax(0,1fr)] gap-4"
    data-test="app-page"
  >
    <EmptyState
      v-if="notFound"
      :icon="PackageSearch"
      :title="t('App not found')"
      :description="t('The app does not exist or was removed.')"
      data-test="app-notfound"
    />
    <template v-else>
      <div
        class="rounded-xl border bg-card text-card-foreground"
        data-test="app-header"
      >
        <div class="flex flex-wrap items-center gap-4 px-6 py-5">
          <AppIcon
            v-if="loaded"
            :src="details.imageurl"
            :size="64"
            class="rounded-xl"
            data-test="app-icon"
          />
          <div
            v-else
            class="size-16 shrink-0 rounded-xl bg-muted"
            aria-hidden="true"
          />
          <div class="min-w-0">
            <h1
              class="truncate text-xl font-semibold tracking-tight"
              data-test="app-title"
            >
              {{ loaded ? title : pkg }}
            </h1>
            <div class="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span
                class="truncate"
                data-test="app-package"
              >{{ t('App ID') }}: {{ pkg }}</span>
              <template v-if="loaded">
                <template v-if="managedVersion">
                  <span data-test="app-version">{{ managedVersion }}</span>
                  <span
                    v-if="packaged"
                    class="text-xs"
                    data-test="app-wrapper-version"
                  >{{ t('Wrapper') }} {{ details.versionname ?? '' }}</span>
                </template>
                <span
                  v-else
                  data-test="app-version"
                >{{ t('Version Name') }}: {{ details.versionname ?? '' }}</span>
                <Badge
                  v-if="runsOn"
                  variant="outline"
                  data-test="app-runs-on"
                >
                  {{ runsOn }}
                </Badge>
                <span data-test="app-total">{{ t('Profiles') }}: {{ total }}</span>
              </template>
            </div>
          </div>
        </div>
        <PageTabs
          v-model="tab"
          class="border-t"
          :tabs="pageTabs"
          data-test="app-tab"
        />
      </div>

      <AppDetailsTab
        v-if="tab === 'details'"
        :details="details"
        :can-write="canWrite"
        :ready="loaded"
        :saving="saving"
        @save="onSave"
      />
      <AppProfilesTab
        v-else-if="tab === 'profiles'"
        :profiles="profiles"
        :can-install="canInstall && loaded"
        @assign="pickOpen = true"
        @remove="removeProfile"
      />
      <div
        v-else-if="activeExt"
        class="min-w-0"
        data-test="app-ext"
      >
        <component :is="renderExt" />
      </div>
      <AppGroupsTab
        v-else
        ref="groupsTab"
        :groups="groups"
        :can-install="canInstall && loaded"
        @pick="pickGroup"
        @remove="removeGroup"
      />
    </template>

    <PickProfilesDialog
      v-model:open="pickOpen"
      :title="t('Add Profiles')"
      :assign="assignProfiles"
    />
  </div>
</template>
