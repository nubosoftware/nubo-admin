<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { Check, Lock, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import PluginGate from '@/components/app/PluginGate.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { deleteAiService, listAiServices, type AiRegistryQuery, type AiService } from '@/api/aiUsage'
import { usePageContext } from '@/composables/usePageContext'
import { useConfirm } from '@/composables/useConfirm'
import { errText, httpStatus } from '@/lib/httpError'
import { accessMethodTones, enumOptions, registryCategoryTones, registryStatusTones, severityTones } from '@/lib/tones'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import AiRegistryDialog from './AiRegistryDialog.vue'
import { dbBool } from '@/lib/format'
import { replyText, triState } from './AiRegistryRules'

// AI Service Registry tab (inv §3E): server-paged, always ordered by name (the server ignores any other sort, 3.8-13);
// filters send DB values and tri-state booleans as 'true'/'false' (B9); writes need `/ w` (3.8-2).
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const canWrite = computed(() => session.checkPermission('/', 'w'))

// ---- filters ------------------------------------------------------------------------------------------------
const category = ref('')
const risk = ref('')
const allowed = ref('')
const builtIn = ref('')

const categoryOptions = computed(() => enumOptions(registryCategoryTones, t))
const riskOptions = computed(() => enumOptions(severityTones, t))
const filters = computed(() => {
  const f: Pick<AiRegistryQuery, 'category' | 'risk_level' | 'allowed' | 'is_built_in'> = {}
  if (category.value) f.category = category.value as AiRegistryQuery['category']
  if (risk.value) f.risk_level = risk.value as AiRegistryQuery['risk_level']
  const a = triState(allowed.value)
  if (a !== null) f.allowed = a
  const b = triState(builtIn.value)
  if (b !== null) f.is_built_in = b
  return f
})

// ---- list ---------------------------------------------------------------------------------------------------
// Name is the one sortable column and the server always returns it ascending, so the sort state stays fixed.
const FIXED_SORT = [{ id: 'name', desc: false }]
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: FIXED_SORT, globalFilter: '' })
const queryClient = useQueryClient()
const active = computed(() => session.activePlugins.includes('session-monitor'))

// One vue-query per page/filter state (cached per org); a non-1 reply is an error with the plugin's text.
const query = useQuery({
  queryKey: computed(() => [
    'aiUsage',
    'registry',
    session.mainDomain,
    state.value.pageIndex,
    state.value.pageSize,
    filters.value,
  ]),
  placeholderData: keepPreviousData,
  // PluginGate contract: the error goes to the gate below, so the query never runs without the plugin.
  enabled: active,
  queryFn: async () => {
    const d = await listAiServices({
      offset: state.value.pageIndex * state.value.pageSize,
      limit: state.value.pageSize,
      ...filters.value,
    })
    if (Number(d?.status) !== 1) throw new Error(replyText(d) ?? t('Could not load the AI service registry'))
    return { services: d.services ?? [], count: Number(d.count ?? 0) }
  },
})
const rows = computed<AiService[]>(() => query.data.value?.services ?? [])
const total = computed(() => query.data.value?.count ?? 0)
const loading = computed(() => query.isFetching.value)
/** A plugin 403 or core 404 on load → the PluginGate's EmptyState (as the findings tabs). */
const gateError = computed(() => {
  const s = httpStatus(query.error.value)
  return s === 403 || s === 404 ? query.error.value : undefined
})
const loadError = computed(() =>
  query.error.value && !gateError.value ? errText(query.error.value, t('Could not load the AI service registry')) : '',
)
function load() {
  void query.refetch()
}
/** After a write: the registry pages and the findings tabs' service-name options. */
function invalidate() {
  void queryClient.invalidateQueries({ queryKey: ['aiUsage', 'registry'] })
  void queryClient.invalidateQueries({ queryKey: ['aiUsage', 'serviceNames'] })
}

function onState(s: TableState | undefined) {
  if (!s) return
  state.value = { ...s, sorting: FIXED_SORT }
}
function onFilter() {
  state.value = { ...state.value, pageIndex: 0 }
}

const columns = computed<ColumnDef<AiService>[]>(() => [
  { id: 'name', accessorKey: 'name', header: t('Name'), sortDescFirst: false },
  { id: 'category', accessorKey: 'category', header: t('Category'), enableSorting: false },
  { id: 'riskLevel', accessorKey: 'riskLevel', header: t('Risk Level'), enableSorting: false },
  { id: 'accessMethod', accessorKey: 'accessMethod', header: t('Access Method'), enableSorting: false },
  { id: 'allowed', accessorKey: 'allowed', header: t('Allowed'), enableSorting: false },
  { id: 'status', accessorKey: 'status', header: t('Status'), enableSorting: false },
  { id: 'isBuiltIn', accessorKey: 'isBuiltIn', header: t('Built-in'), enableSorting: false },
  { id: 'actions', header: () => (canWrite.value ? t('Actions') : ''), enableSorting: false, cell: () => h('span') },
])

// ---- dialog / delete ----------------------------------------------------------------------------------------
const dialogOpen = ref(false)
const editing = ref<AiService | null>(null)
function openAdd() {
  editing.value = null
  dialogOpen.value = true
}
function openEdit(s: AiService) {
  editing.value = s
  dialogOpen.value = true
}

async function remove(s: AiService) {
  if (dbBool(s.isBuiltIn)) {
    toast.error(t('Built-in services cannot be deleted'), TOAST)
    return
  }
  const ok = await confirm({
    title: t('Delete AI service'),
    description: t('Are you sure you want to delete {name}? This cannot be undone.', { name: s.name }),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!ok) return
  try {
    const r = await deleteAiService(s.id)
    if (Number(r?.status) === 1) {
      toast.success(t('Service deleted successfully'), TOAST)
      invalidate()
    } else toast.error(replyText(r) ?? t('Could not delete the service'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not delete the service')), TOAST)
  }
}

// ---- chat context (runs only when the chat sends) ------------------------------------------------------------
usePageContext('registry', () => ({
  view: 'registry',
  filters: { ...filters.value },
  items: {
    kind: 'aiService',
    total: total.value,
    sample: rows.value.map((s) => ({
      name: s.name,
      category: s.category,
      riskLevel: s.riskLevel,
      allowed: dbBool(s.allowed),
      isBuiltIn: dbBool(s.isBuiltIn),
    })),
  },
  ...(loadError.value ? { error: loadError.value } : {}),
}))
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-registry-gate"
  >
    <div
      class="space-y-3"
      data-test="ai-usage-registry"
    >
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="grid gap-1 text-xs text-muted-foreground">
            {{ t('Category') }}
            <select
              v-model="category"
              class="h-9 min-w-40 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              data-test="ai-registry-filter-category"
              @change="onFilter"
            >
              <option value="">{{ t('All') }}</option>
              <option
                v-for="o in categoryOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            {{ t('Risk Level') }}
            <select
              v-model="risk"
              class="h-9 min-w-32 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              data-test="ai-registry-filter-risk"
              @change="onFilter"
            >
              <option value="">{{ t('All') }}</option>
              <option
                v-for="o in riskOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            {{ t('Allowed') }}
            <select
              v-model="allowed"
              class="h-9 min-w-28 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              data-test="ai-registry-filter-allowed"
              @change="onFilter"
            >
              <option value="">{{ t('All') }}</option>
              <option value="true">{{ t('Allowed') }}</option>
              <option value="false">{{ t('Blocked') }}</option>
            </select>
          </label>
          <label class="grid gap-1 text-xs text-muted-foreground">
            {{ t('Built-in') }}
            <select
              v-model="builtIn"
              class="h-9 min-w-28 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              data-test="ai-registry-filter-builtin"
              @change="onFilter"
            >
              <option value="">{{ t('All') }}</option>
              <option value="true">{{ t('Built-in') }}</option>
              <option value="false">{{ t('ai-builtin-custom') }}</option>
            </select>
          </label>
        </div>
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            data-test="ai-registry-refresh"
            @click="load"
          >
            <RefreshCw class="size-4" />{{ t('Refresh') }}
          </Button>
          <Button
            v-if="canWrite"
            data-test="ai-registry-add"
            @click="openAdd"
          >
            <Plus class="size-4" />{{ t('Add Service') }}
          </Button>
        </div>
      </div>

      <div
        v-if="loadError"
        class="flex items-center justify-between gap-3 rounded-lg border border-destructive/35 px-4 py-2.5 text-sm"
        data-test="ai-registry-error"
      >
        <span class="text-destructive">{{ loadError }}</span>
        <Button
          variant="outline"
          size="sm"
          data-test="ai-registry-retry"
          @click="load"
        >
          {{ t('Retry') }}
        </Button>
      </div>

      <DataTable
        :columns="columns"
        :data="rows"
        mode="server"
        :total="total"
        :loading="loading"
        :page-size-options="[10, 25, 50, 100]"
        :row-key="(r: AiService) => String(r.id)"
        :state="state"
        :empty-text="t('No AI services found')"
        data-test="ai-registry-table"
        @update:state="onState"
      >
        <template #cell-category="{ row }">
          <ToneBadge
            :map="registryCategoryTones"
            :value="row.category"
            variant="chip"
          />
        </template>
        <template #cell-riskLevel="{ row }">
          <ToneBadge
            :map="severityTones"
            :value="row.riskLevel"
            variant="chip"
          />
        </template>
        <template #cell-accessMethod="{ row }">
          <ToneBadge
            :map="accessMethodTones"
            :value="row.accessMethod"
          />
        </template>
        <template #cell-allowed="{ row }">
          <ToneBadge
            :tone="dbBool(row.allowed) ? 'ok' : 'bad'"
            :icon="dbBool(row.allowed) ? Check : X"
            :label="dbBool(row.allowed) ? t('Allowed') : t('Blocked')"
            data-test="ai-registry-allowed"
          />
        </template>
        <template #cell-status="{ row }">
          <ToneBadge
            :map="registryStatusTones"
            :value="row.status"
          />
        </template>
        <template #cell-isBuiltIn="{ row }">
          <ToneBadge
            v-if="dbBool(row.isBuiltIn)"
            tone="slate"
            :icon="Lock"
            :label="t('Built-in')"
            variant="chip"
            data-test="ai-registry-builtin"
          />
        </template>
        <template #cell-actions="{ row }">
          <div
            v-if="canWrite"
            class="flex justify-end gap-1"
          >
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('Edit Service')"
              :title="t('Edit Service')"
              data-test="ai-registry-edit"
              @click.stop="openEdit(row)"
            >
              <Pencil class="size-4" />
            </Button>
            <Button
              v-if="!dbBool(row.isBuiltIn)"
              variant="ghost"
              size="icon"
              :aria-label="t('Delete Service')"
              :title="t('Delete Service')"
              data-test="ai-registry-delete"
              @click.stop="remove(row)"
            >
              <Trash2 class="size-4" />
            </Button>
          </div>
        </template>
      </DataTable>

      <AiRegistryDialog
        v-model:open="dialogOpen"
        :service="editing"
        @saved="invalidate"
      />
    </div>
  </PluginGate>
</template>
