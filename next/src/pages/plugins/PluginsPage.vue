<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Hourglass, Power, PowerOff, RotateCw, ShieldAlert, Trash2, UploadCloud } from 'lucide-vue-next'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { deletePlugin, listPlugins, setPluginActive, type AdminPagesStatus, type PluginDetails, type PluginRow } from '@/api/plugins'
import { enc } from '@/api/util'
import { useConfirm } from '@/composables/useConfirm'
import { usePageContext } from '@/composables/usePageContext'
import { usePageState } from '@/composables/usePageState'
import { errText, httpStatus, replyError } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePluginsStore } from '@/stores/plugins'
import AdminPagesBadge from './AdminPagesBadge.vue'
import PluginUploadDialog from './PluginUploadDialog.vue'
import { adminPagesBadge, adminPagesSettled, isActive, pluginStatus } from './status'
import { useAdminPagesWatch, type WatchKind } from './useAdminPagesWatch'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const pluginsStore = usePluginsStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

// Menu gate (`@/ rw`, site admin) holds for the page too, also by URL: no API call without it.
const allowed = computed(() => session.checkPermission('@/', 'rw'))

// Own page-state key (the old page saved under `Apps`, FLAG 1-1).
const page = usePageState('Plugins', { search: '' }, ['search'], (s) => ({ search: typeof s.search === 'string' ? s.search : '' }))

const rows = ref<PluginRow[]>([])
const loading = ref(false)
const loadError = ref('')
const denied = ref(false)
let seq = 0
async function refresh() {
  if (!allowed.value) return
  const mine = ++seq
  loading.value = true
  try {
    const d = await listPlugins()
    if (mine !== seq) return
    if (Number(d.status) === 1) {
      rows.value = d.results
      loadError.value = ''
      for (const r of d.results) if (!adminPagesSettled(adminPagesBadge(r.adminPages).status) && !pw.isWatching(r.id)) pw.watch(r.id, 'building')
    } else {
      loadError.value = replyError(d, t)
    }
  } catch (e) {
    if (mine !== seq) return
    if (httpStatus(e) === 403) denied.value = true
    else loadError.value = errText(e, t('Error'))
  } finally {
    if (mine === seq) loading.value = false
  }
}

/** Plugins whose build settled at `ok` (after activate/upload) or that were deactivated: a reload shows the change. */
const reloadFor = ref<string[]>([])
/** Plugins still `pending`/`building` after the 5 min watch. */
const stillBuilding = ref<string[]>([])
const pw = useAdminPagesWatch({
  onUpdate: (p: PluginDetails) => {
    // A new array: the table watches the data reference.
    rows.value = rows.value.map((r) => (r.id === p.id ? { ...r, active: p.active, status: p.status, error: p.error, adminPages: p.adminPages } : r))
  },
  onSettled: (id: string, status: AdminPagesStatus, kind: WatchKind, timedOut: boolean) => {
    if (timedOut) {
      if (!stillBuilding.value.includes(id)) stillBuilding.value = [...stillBuilding.value, id]
      return
    }
    stillBuilding.value = stillBuilding.value.filter((x) => x !== id)
    const wasLoaded = pluginsStore.record(id)?.status === 'loaded'
    if ((status === 'ok' && kind !== 'deactivate') || (kind === 'deactivate' && wasLoaded)) {
      if (!reloadFor.value.includes(id)) reloadFor.value = [...reloadFor.value, id]
    }
  },
})
const reload = () => location.reload()

onMounted(() => {
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Plugins'), to: '/Plugins' }])
  void refresh()
})

const nameOf = (p: Pick<PluginRow, 'id' | 'name'>) => p.name || p.id
const busy = ref<string | null>(null)

async function setActive(p: Pick<PluginRow, 'id' | 'name'>, active: boolean) {
  if (!active) {
    const yes = await confirm({
      title: t('Deactivate pluginName', { pluginName: nameOf(p) }),
      description: t('plugin-deactivate-help'),
      confirmText: t('Deactivate'),
      destructive: true,
    })
    if (!yes) return
  }
  busy.value = p.id
  try {
    const r = await setPluginActive(p.id, active)
    if (Number(r.status) === 1) {
      toast.success(t('Saved'), TOAST)
      reloadFor.value = reloadFor.value.filter((x) => x !== p.id)
      stillBuilding.value = stillBuilding.value.filter((x) => x !== p.id)
      pw.watch(p.id, active ? 'activate' : 'deactivate')
      void refresh()
    } else {
      toast.error(replyError(r, t), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    busy.value = null
  }
}

async function remove(p: PluginRow) {
  const name = nameOf(p)
  const yes = await confirm({
    title: t('Delete pluginName', { pluginName: name }),
    description: t('Are you sure you want to delete plugin', { pluginName: name }),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!yes) return
  busy.value = p.id
  try {
    const r = await deletePlugin(p.id)
    if (Number(r.status) === 1) {
      toast.success(t('Deleted'), TOAST)
      pw.unwatch(p.id)
      reloadFor.value = reloadFor.value.filter((x) => x !== p.id)
      // A deleted plugin that had pages in this console leaves them until a reload.
      if (pluginsStore.record(p.id)?.status === 'loaded') reloadFor.value = [...reloadFor.value, p.id]
      void refresh()
    } else {
      toast.error(replyError(r, t), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    busy.value = null
  }
}

const uploadOpen = ref(false)
const open = (id: string) => router.push(`/Plugin/${enc(id)}`)
function onUploaded(id: string) {
  void refresh()
  // An update of an active plugin rebuilds its pages.
  const row = rows.value.find((r) => r.id === id)
  if (row && isActive(row)) pw.watch(id, 'upload')
}
function activateUploaded(id: string) {
  void setActive({ id, name: rows.value.find((r) => r.id === id)?.name }, true)
}

const columns = computed<ColumnDef<PluginRow>[]>(() => [
  { id: 'id', accessorKey: 'id', header: t('ID') },
  { id: 'name', accessorFn: (r) => r.name ?? '', header: t('Name') },
  { id: 'version', accessorFn: (r) => r.version ?? '', header: t('Version') },
  { id: 'description', accessorFn: (r) => r.description ?? '', header: t('Description') },
  { id: 'active', accessorFn: (r) => (isActive(r) ? 1 : 0), header: t('Active') },
  { id: 'status', accessorFn: (r) => Number(r.status), header: t('Status') },
  { id: 'adminPages', accessorFn: (r) => adminPagesBadge(r.adminPages).status, header: t('Admin pages') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])

const state = ref<TableState>({ pageIndex: 0, pageSize: 20, sorting: [], globalFilter: page.value.search })
function onState(s: TableState | undefined) {
  if (!s) return
  state.value = s
  if (s.globalFilter !== page.value.search) page.value = { search: s.globalFilter }
}
function onSearch(q: string) {
  state.value = { ...state.value, globalFilter: q, pageIndex: 0 }
  page.value = { search: q }
}

// Chat context: counts and rows (no configuration).
usePageContext('page', () =>
  allowed.value
    ? {
        view: 'plugins',
        summary: {
          total: rows.value.length,
          active: rows.value.filter(isActive).length,
          loaded: rows.value.filter((r) => Number(r.status) === 2).length,
          error: rows.value.filter((r) => Number(r.status) === 1).length,
          canManage: allowed.value,
          loadError: loadError.value || null,
        },
        items: {
          kind: 'plugin',
          total: rows.value.length,
          sample: rows.value.map((r) => ({
            id: r.id,
            name: r.name ?? null,
            version: r.version ?? null,
            active: isActive(r),
            status: t(pluginStatus(r.status).labelKey),
            adminPages: adminPagesBadge(r.adminPages).status,
          })),
        },
        filters: { search: page.value.search },
      }
    : undefined,
)
</script>

<template>
  <div
    class="grid gap-4"
    data-test="plugins-page"
  >
    <PageHeader :title="t('Plugins')" />
    <EmptyState
      v-if="!allowed || denied"
      :icon="ShieldAlert"
      :title="t('Not permitted')"
      :description="t('Only site administrators can manage plugins.')"
      data-test="plugins-denied"
    />
    <template v-else>
      <Alert
        v-if="reloadFor.length"
        data-test="plugins-reload"
      >
        <RotateCw />
        <AlertTitle>{{ t('Reload to see the plugin\'s pages') }}</AlertTitle>
        <AlertDescription class="flex flex-wrap items-center gap-3">
          <span>{{ t('plugin-reload-help', { plugins: reloadFor.join(', ') }) }}</span>
          <Button
            size="sm"
            data-test="plugins-reload-button"
            @click="reload"
          >
            {{ t('Reload') }}
          </Button>
        </AlertDescription>
      </Alert>
      <Alert
        v-if="stillBuilding.length"
        data-test="plugins-still-building"
      >
        <Hourglass />
        <AlertTitle>{{ t('Still building — check again later') }}</AlertTitle>
        <AlertDescription>{{ stillBuilding.join(', ') }}</AlertDescription>
      </Alert>
      <Alert
        v-if="loadError"
        variant="destructive"
        data-test="plugins-error"
      >
        <CircleAlert />
        <AlertTitle>{{ t('Could not load the plugins') }}</AlertTitle>
        <AlertDescription class="flex flex-wrap items-center gap-3">
          <span>{{ loadError }}</span>
          <Button
            size="sm"
            variant="outline"
            data-test="plugins-retry"
            @click="refresh"
          >
            {{ t('Retry') }}
          </Button>
        </AlertDescription>
      </Alert>
      <DataTable
        :columns="columns"
        :data="rows"
        mode="client"
        :loading="loading"
        :page-size-options="[20, 50, 100]"
        :row-key="(r: PluginRow) => r.id"
        :state="state"
        :empty-text="t('No plugins installed')"
        data-test="plugins-table"
        @update:state="onState"
        @row-click="(r: PluginRow) => open(r.id)"
      >
        <template #toolbar>
          <DataTableToolbar
            :model-value="page.search"
            data-test="plugins"
            @update:model-value="onSearch"
          >
            <Button
              data-test="plugins-upload"
              @click="uploadOpen = true"
            >
              <UploadCloud class="size-4" />{{ t('Upload New Plugin') }}
            </Button>
          </DataTableToolbar>
        </template>
        <template #cell-active="{ row }">
          <ToneBadge
            :tone="isActive(row) ? 'ok' : 'neutral'"
            :label="isActive(row) ? t('Active') : t('Inactive')"
            :data-test="`plugins-active-${row.id}`"
          />
        </template>
        <template #cell-status="{ row }">
          <span :title="Number(row.status) === 1 && row.error ? row.error : undefined">
            <ToneBadge
              :tone="pluginStatus(row.status).tone"
              :label="t(pluginStatus(row.status).labelKey)"
              :data-test="`plugins-status-${row.id}`"
            />
          </span>
        </template>
        <template #cell-adminPages="{ row }">
          <AdminPagesBadge
            :admin-pages="row.adminPages"
            :plugin-name="nameOf(row)"
            :data-test="`plugins-admin-pages-${row.id}`"
          />
        </template>
        <template #cell-actions="{ row }">
          <div
            class="flex items-center gap-1"
            @click.stop
          >
            <Button
              v-if="isActive(row)"
              variant="ghost"
              size="sm"
              :disabled="busy === row.id"
              :data-test="`plugins-deactivate-${row.id}`"
              @click="setActive(row, false)"
            >
              <PowerOff class="size-4" />{{ t('Deactivate') }}
            </Button>
            <Button
              v-else
              variant="ghost"
              size="sm"
              :disabled="busy === row.id"
              :data-test="`plugins-activate-${row.id}`"
              @click="setActive(row, true)"
            >
              <Power class="size-4" />{{ t('Activate') }}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="size-8 text-destructive"
              :aria-label="t('Delete')"
              :disabled="busy === row.id"
              :data-test="`plugins-delete-${row.id}`"
              @click="remove(row)"
            >
              <Trash2 class="size-4" />
            </Button>
          </div>
        </template>
      </DataTable>
    </template>
    <PluginUploadDialog
      v-model:open="uploadOpen"
      @uploaded="onUploaded"
      @open-plugin="open"
      @activate="activateUploaded"
    />
  </div>
</template>
