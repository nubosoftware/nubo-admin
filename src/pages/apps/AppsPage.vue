<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Globe, Trash2, UploadCloud } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { getExtensions } from '@/extensions/registry'
import type { AppSourceInfo } from '@/extensions/types'
import type { Tone } from '@/lib/tones'
import AppIcon from '@/components/app/AppIcon.vue'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { deleteApp, listApps, type AppRow } from '@/api/apps'
import { enc } from '@/api/util'
import { isHttpError } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import { usePageState } from '@/composables/usePageState'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import { useAppSources } from './useAppSources'
import AppUploadDialog from './AppUploadDialog.vue'
import WebAppDialog from './WebAppDialog.vue'
import { APP_SIZES, defaultAppsState, sanitizeAppsState, type AppsOpts } from './state'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const TOAST = { duration: 2000 }

const page = usePageState('Apps', defaultAppsState(), ['options', 'searchApps', 'rebuildImage'], sanitizeAppsState)
const canWrite = computed(() => session.checkPermission('/apps', 'w'))

const sources = useAppSources()
const hasSources = getExtensions('apps.source').length > 0
const TONE: Record<string, Tone> = { ok: 'ok', warn: 'warn', error: 'bad', muted: 'neutral' }
const toneOf = (i: AppSourceInfo): Tone => TONE[i.statusTone ?? ''] ?? 'neutral'
// Managed apps (e.g. built by App Builder) are removed from their source's own tab, not from here.
const managed = (pkg: string) => sources.infoFor(pkg)?.managed === true

const rows = ref<AppRow[]>([])
const loading = ref(true)
let seq = 0
async function refresh() {
  const mine = ++seq
  loading.value = true
  try {
    const d = await listApps()
    if (mine !== seq) return
    rows.value = Number(d.status) === 1 ? d.apps : []
    void sources.load(rows.value.map((a) => a.packageName))
  } catch {
    if (mine === seq) rows.value = []
  } finally {
    if (mine === seq) loading.value = false
  }
}
onMounted(() => {
  ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Apps'), to: '/Apps' }])
  void refresh()
})

const state = computed<TableState>(() => ({
  pageIndex: page.value.options.page - 1,
  pageSize: page.value.options.itemsPerPage,
  sorting: page.value.options.sortBy.map((id, i) => ({ id, desc: !!page.value.options.sortDesc[i] })),
  globalFilter: page.value.searchApps,
}))
function onState(s: TableState | undefined) {
  if (!s) return
  const options: AppsOpts = {
    page: s.pageIndex + 1,
    itemsPerPage: s.pageSize,
    sortBy: s.sorting.map((x) => x.id),
    sortDesc: s.sorting.map((x) => x.desc),
  }
  page.value = { ...page.value, options, searchApps: s.globalFilter }
}
function onSearch(q: string) {
  if (q === page.value.searchApps) return
  page.value = { ...page.value, searchApps: q, options: { ...page.value.options, page: 1 } }
}

const columns = computed<ColumnDef<AppRow>[]>(() => [
  {
    id: 'imageUrl',
    accessorKey: 'imageUrl',
    header: t('Icon'),
    enableSorting: false,
    cell: (c) => h(AppIcon, { src: c.row.original.imageUrl, size: 40 }),
  },
  { id: 'appName', accessorKey: 'appName', header: t('Name') },
  { id: 'packageName', accessorKey: 'packageName', header: t('Package') },
  ...(hasSources ? [{ id: 'source', header: t('Source'), enableSorting: false }] : []),
  { id: 'actions', header: t('Actions'), enableSorting: false },
])

const open = (a: AppRow) => router.push(`/App/${enc(a.packageName)}`)

// Chat context (inv §4.8-D): the app list (package, name, version only; no descriptions) and the search.
usePageContext('page', () => ({
  view: 'list',
  summary: { total: rows.value.length, canUpload: canWrite.value, canDelete: canWrite.value, isMobile: session.isMobile, isDesktop: session.isDesktop },
  items: {
    kind: 'app',
    total: rows.value.length,
    sample: rows.value.map((a) => ({ packageName: a.packageName, appName: a.appName, versionName: a.versionName })),
  },
  filters: { search: page.value.searchApps },
}))

// Delete: the checkbox is the persisted "rebuild image" flag shared with the upload dialog (old page).
const delTarget = ref<AppRow | null>(null)
const deleting = ref(false)
async function confirmDelete() {
  const a = delTarget.value
  if (!a) return
  deleting.value = true
  try {
    const r = await deleteApp(a.packageName, page.value.rebuildImage)
    if (Number(r.status) === 1) {
      toast.success(t('Deleted'), TOAST)
      delTarget.value = null
      void refresh()
    } else {
      toast.error(r.message ? `${t('Error')} - ${r.message}` : t('Error'), TOAST)
      delTarget.value = null
    }
  } catch (e) {
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
    delTarget.value = null
  } finally {
    deleting.value = false
  }
}

const uploadOpen = ref(false)
const webOpen = ref(false)
const rebuild = computed({
  get: () => page.value.rebuildImage,
  set: (v: boolean) => (page.value = { ...page.value, rebuildImage: v }),
})
</script>

<template>
  <div data-test="apps-page">
    <PageHeader :title="t('Apps')" />
    <DataTable
      :columns="columns"
      :data="rows"
      mode="client"
      :loading="loading"
      :page-size-options="APP_SIZES"
      :row-key="(a: AppRow) => a.packageName"
      :state="state"
      data-test="apps"
      @update:state="onState"
      @row-click="open"
    >
      <template #toolbar>
        <DataTableToolbar
          :model-value="page.searchApps"
          data-test="apps"
          @update:model-value="onSearch"
        >
          <Button
            v-if="canWrite && session.isMobile"
            variant="outline"
            data-test="apps-webapp"
            @click="webOpen = true"
          >
            <Globe class="size-4" />{{ t('Generate Web App') }}
          </Button>
          <Button
            v-if="canWrite"
            data-test="apps-upload"
            @click="uploadOpen = true"
          >
            <UploadCloud class="size-4" />{{ t('App Upload') }}
          </Button>
        </DataTableToolbar>
      </template>
      <template #cell-source="{ row }">
        <span
          class="inline-flex flex-wrap items-center gap-2"
          :data-test="`app-source-${row.packageName}`"
        >
          <template v-if="sources.infoFor(row.packageName)">
            <Badge variant="secondary">{{ sources.infoFor(row.packageName)!.label }}</Badge>
            <Badge
              v-if="sources.infoFor(row.packageName)!.runsOn"
              variant="outline"
              :data-test="`app-runs-on-${row.packageName}`"
            >
              {{ sources.infoFor(row.packageName)!.runsOn }}
            </Badge>
            <span
              v-if="sources.infoFor(row.packageName)!.version"
              class="text-xs text-muted-foreground"
            >{{ ` ${sources.infoFor(row.packageName)!.version}` }}</span>
            <ToneBadge
              v-if="sources.infoFor(row.packageName)!.status"
              variant="chip"
              :tone="toneOf(sources.infoFor(row.packageName)!)"
              :label="sources.infoFor(row.packageName)!.status"
            />
          </template>
        </span>
      </template>
      <template #cell-actions="{ row }">
        <Button
          v-if="canWrite && !managed(row.packageName)"
          variant="ghost"
          size="icon"
          class="text-destructive"
          :aria-label="t('Delete')"
          data-test="apps-delete"
          @click.stop="delTarget = row"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>

    <Dialog
      :open="!!delTarget"
      @update:open="(o) => { if (!o) delTarget = null }"
    >
      <DialogContent data-test="apps-delete-dialog">
        <DialogHeader>
          <DialogTitle>{{ t('Delete deleteAppName', { deleteAppName: delTarget?.appName ?? '' }) }}</DialogTitle>
          <DialogDescription>
            {{ t('Are you sure you want to delete', { deleteAppName: delTarget?.appName ?? '' }) }}
          </DialogDescription>
        </DialogHeader>
        <label class="flex items-center gap-2 text-sm">
          <Checkbox
            v-model="rebuild"
            data-test="apps-delete-rebuild"
          />{{ t('Rebuild platform image after delete') }}
        </label>
        <DialogFooter>
          <Button
            variant="outline"
            data-test="apps-delete-cancel"
            @click="delTarget = null"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            variant="destructive"
            :disabled="deleting"
            data-test="apps-delete-confirm"
            @click="confirmDelete"
          >
            {{ t('OK') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AppUploadDialog
      v-model:open="uploadOpen"
      v-model:rebuild-image="rebuild"
      @installed="refresh"
    />
    <WebAppDialog
      v-model:open="webOpen"
      @built="refresh"
    />
  </div>
</template>
