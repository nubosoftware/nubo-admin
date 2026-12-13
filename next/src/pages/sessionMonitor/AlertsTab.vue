<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Mail, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import TruncateCell from '@/components/app/TruncateCell.vue'
import { deleteAlert, listAlerts, type MonitorAlert } from '@/api/sessionMonitor'
import { useConfirm } from '@/composables/useConfirm'
import { usePageContext } from '@/composables/usePageContext'
import { errText } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import AlertDialog from './AlertDialog.vue'
import { ALERT_SIZES, ALERT_SORTABLE, fromTableState, isGateError, toTableState, type Opts } from './state'

// Alerts (inv §1.3): client-paged and sorted (ruling §1.8-10), CRUD with `/ w`.
const options = defineModel<Opts>('options', { required: true })
const emit = defineEmits<{ 'gate-error': [e: unknown] }>()
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const canWrite = computed(() => session.checkPermission('/', 'w'))

const query = useQuery({
  queryKey: computed(() => ['sessionMonitor', 'alerts', session.mainDomain]),
  queryFn: listAlerts,
})
watch(
  () => query.error.value,
  (e) => {
    if (e && isGateError(e)) emit('gate-error', e)
  },
)
const errorText = computed(() => {
  const e = query.error.value
  if (e) return isGateError(e) ? '' : errText(e, t('Could not load alerts'))
  const d = query.data.value
  return d && Number(d.status) !== 1 ? t('Could not load alerts') : ''
})
const rows = computed<MonitorAlert[]>(() => (errorText.value ? [] : (query.data.value?.notifications ?? [])))

const state = computed(() => toTableState(options.value))
function onState(s: TableState | undefined) {
  if (s) options.value = fromTableState({ ...s, globalFilter: '', sorting: s.sorting.filter((x) => ALERT_SORTABLE.includes(x.id)) })
}
// A saved page past the end (fewer alerts now) goes to the last page.
watch(
  () => (query.data.value ? rows.value.length : undefined),
  (n) => {
    if (n === undefined) return
    const last = Math.max(1, Math.ceil(n / options.value.itemsPerPage))
    if (options.value.page > last) options.value = { ...options.value, page: last }
  },
)

const columns = computed<ColumnDef<MonitorAlert>[]>(() => [
  { id: 'title', accessorKey: 'title', header: t('Title') },
  { id: 'notify_method', accessorKey: 'notify_method', header: t('Method') },
  { id: 'condition_prompt', accessorKey: 'condition_prompt', header: t('Condition Prompt') },
  { id: 'create_user', accessorKey: 'create_user', header: t('Created By') },
  ...(canWrite.value ? [{ id: 'actions', header: () => t('Actions'), enableSorting: false } as ColumnDef<MonitorAlert>] : []),
])

const dialogOpen = ref(false)
const editing = ref<MonitorAlert | null>(null)
function openNew() {
  editing.value = null
  dialogOpen.value = true
}
function openEdit(a: MonitorAlert) {
  editing.value = a
  dialogOpen.value = true
}

const deleting = ref(false)
async function remove(a: MonitorAlert) {
  const yes = await confirm({
    title: t('Delete Alert'),
    description: t('Are you sure you want to delete this alert?'),
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!yes || deleting.value) return
  deleting.value = true
  try {
    const r = await deleteAlert(a.id)
    if (Number(r.status) === 1) {
      toast.success(t('Deleted'), TOAST)
      await query.refetch()
    } else toast.error(t('Could not delete the alert'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not delete the alert')), TOAST)
  } finally {
    deleting.value = false
  }
}

usePageContext('alerts', () =>
  errorText.value
    ? { view: 'error', tab: 'alerts', error: errorText.value }
    : { view: 'alerts', tab: 'alerts', summary: { alertCount: rows.value.length } },
)
</script>

<template>
  <SectionCard
    :title="t('Alerts')"
    data-test="sm-alerts"
  >
    <template #actions>
      <Button
        v-if="canWrite"
        data-test="sm-alerts-new"
        @click="openNew"
      >
        <Plus class="size-4" />{{ t('New Alert') }}
      </Button>
    </template>
    <Alert
      v-if="errorText"
      variant="destructive"
      role="alert"
      class="mb-3"
      data-test="sm-alerts-error"
    >
      <CircleAlert />
      <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ errorText }}</span>
        <Button
          variant="outline"
          size="sm"
          data-test="sm-alerts-retry"
          @click="query.refetch()"
        >
          {{ t('Retry') }}
        </Button>
      </AlertDescription>
    </Alert>
    <div class="pb-4">
      <DataTable
        :columns="columns"
        :data="rows"
        mode="client"
        :state="state"
        :loading="query.isPending.value && !query.error.value"
        :page-size-options="ALERT_SIZES"
        :row-key="(r: MonitorAlert) => String(r.id)"
        :empty-text="errorText ? '' : t('No alerts found')"
        data-test="sm-alerts-table"
        @update:state="onState"
      >
        <template #cell-notify_method="{ row }">
          <ToneBadge
            :tone="row.notify_method === 'sms' ? 'purple' : 'blue'"
            :icon="row.notify_method === 'sms' ? MessageSquare : Mail"
            :label="row.notify_method === 'sms' ? t('SMS') : row.notify_method === 'email' ? t('E-mail') : String(row.notify_method ?? '')"
            variant="chip"
            data-test="sm-alerts-method"
          />
        </template>
        <template #cell-condition_prompt="{ row }">
          <TruncateCell
            :text="row.condition_prompt"
            max-width="250px"
            data-test="sm-alerts-condition"
          />
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('Edit alert')"
              :title="t('Edit alert')"
              data-test="sm-alerts-edit"
              @click.stop="openEdit(row)"
            >
              <Pencil class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="text-destructive"
              :aria-label="t('Delete alert')"
              :title="t('Delete alert')"
              :disabled="deleting"
              data-test="sm-alerts-delete"
              @click.stop="remove(row)"
            >
              <Trash2 class="size-4" />
            </Button>
          </div>
        </template>
      </DataTable>
    </div>
    <AlertDialog
      v-model:open="dialogOpen"
      :alert="editing"
      @saved="query.refetch()"
    />
  </SectionCard>
</template>
