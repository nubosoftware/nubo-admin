<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import type { ColumnDef } from '@tanstack/vue-table'
import { CircleAlert, Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { createKey, deleteKey, listKeys, type MonitorAuthKey } from '@/api/sessionMonitor'
import { useConfirm } from '@/composables/useConfirm'
import { usePageContext } from '@/composables/usePageContext'
import { errText } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { copyText } from '@/lib/clipboard'
import { fmtTime } from '@/lib/format'
import { KEY_SIZES, isGateError, maskKey } from './state'

// Ingestion keys (inv §1.3 Auth Keys). Shown masked with Copy (the full key) and a reveal toggle (ruling B4). Never in
// the chat context.
const emit = defineEmits<{ 'gate-error': [e: unknown] }>()
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const canWrite = computed(() => session.checkPermission('/', 'w'))

const query = useQuery({
  queryKey: computed(() => ['sessionMonitor', 'keys', session.mainDomain]),
  queryFn: listKeys,
})
watch(
  () => query.error.value,
  (e) => {
    if (e && isGateError(e)) emit('gate-error', e)
  },
)
const errorText = computed(() => {
  const e = query.error.value
  if (e) return isGateError(e) ? '' : errText(e, t('Could not load auth keys'))
  const d = query.data.value
  return d && Number(d.status) !== 1 ? t('Could not load auth keys') : ''
})
const rows = computed<MonitorAuthKey[]>(() => (errorText.value ? [] : (query.data.value?.auth_keys ?? [])))

const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const columns = computed<ColumnDef<MonitorAuthKey>[]>(() => [
  { id: 'auth_key', accessorKey: 'auth_key', header: t('Auth Key'), enableSorting: false },
  { id: 'createdAt', accessorKey: 'createdAt', header: t('Created') },
  { id: 'actions', header: () => t('Actions'), enableSorting: false },
])

const revealed = ref<string[]>([])
const toggle = (id: string) => {
  revealed.value = revealed.value.includes(id) ? revealed.value.filter((x) => x !== id) : [...revealed.value, id]
}

async function copy(k: MonitorAuthKey) {
  if (await copyText(k.auth_key)) toast.success(t('Auth key copied to clipboard'), TOAST)
  else toast.error(t('Failed to copy auth key'), TOAST)
}

const creating = ref(false)
async function add() {
  if (!canWrite.value || creating.value) return
  creating.value = true
  try {
    const r = await createKey()
    if (Number(r.status) === 1) {
      toast.success(t('Auth key created successfully'), TOAST)
      await query.refetch()
    } else toast.error(t('Could not create the auth key'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not create the auth key')), TOAST)
  } finally {
    creating.value = false
  }
}

const deleting = ref(false)
async function remove(k: MonitorAuthKey) {
  if (!canWrite.value) return
  const yes = await confirm({
    title: t('Delete Auth Key'),
    description: `${t('Are you sure you want to delete this authentication key?')} ${maskKey(k.auth_key)} ${t('This action cannot be undone.')}`,
    confirmText: t('Delete'),
    destructive: true,
  })
  if (!yes || deleting.value) return
  deleting.value = true
  try {
    const r = await deleteKey(k.auth_key)
    if (Number(r.status) === 1) {
      toast.success(t('Auth key deleted successfully'), TOAST)
      revealed.value = revealed.value.filter((x) => x !== k.id)
      await query.refetch()
    } else toast.error(t('Could not delete the auth key'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not delete the auth key')), TOAST)
  } finally {
    deleting.value = false
  }
}

// The count only: keys are credentials and never reach the chat (not even masked).
usePageContext('authKeys', () =>
  errorText.value
    ? { view: 'error', tab: 'keys', error: errorText.value }
    : { view: 'keys', tab: 'keys', summary: { keyCount: rows.value.length } },
)
</script>

<template>
  <SectionCard
    :title="t('API Authentication Keys')"
    :description="t('Keys are the ingestion credentials (x-api-key) that recorders use to send sessions')"
    data-test="sm-keys"
  >
    <template #actions>
      <Button
        :disabled="!canWrite || creating"
        data-test="sm-keys-add"
        @click="add"
      >
        <Plus class="size-4" />{{ t('Add New Key') }}
      </Button>
    </template>
    <Alert
      v-if="errorText"
      variant="destructive"
      role="alert"
      class="mb-3"
      data-test="sm-keys-error"
    >
      <CircleAlert />
      <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ errorText }}</span>
        <Button
          variant="outline"
          size="sm"
          data-test="sm-keys-retry"
          @click="query.refetch()"
        >
          {{ t('Retry') }}
        </Button>
      </AlertDescription>
    </Alert>
    <div class="pb-4">
      <DataTable
        v-model:state="state"
        :columns="columns"
        :data="rows"
        mode="client"
        :loading="query.isPending.value && !query.error.value"
        :page-size-options="KEY_SIZES"
        :row-key="(r: MonitorAuthKey) => String(r.id)"
        :empty-text="errorText ? '' : t('No auth keys found')"
        data-test="sm-keys-table"
      >
        <template #cell-auth_key="{ row }">
          <div class="flex items-center gap-1">
            <code
              class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs"
              data-test="sm-keys-key"
            >{{ revealed.includes(row.id) ? row.auth_key : maskKey(row.auth_key) }}</code>
            <Button
              variant="ghost"
              size="icon"
              :aria-label="revealed.includes(row.id) ? t('Hide key') : t('Show key')"
              :title="revealed.includes(row.id) ? t('Hide key') : t('Show key')"
              data-test="sm-keys-reveal"
              @click.stop="toggle(row.id)"
            >
              <EyeOff
                v-if="revealed.includes(row.id)"
                class="size-4"
              />
              <Eye
                v-else
                class="size-4"
              />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              :aria-label="t('Copy to clipboard')"
              :title="t('Copy to clipboard')"
              data-test="sm-keys-copy"
              @click.stop="copy(row)"
            >
              <Copy class="size-4" />
            </Button>
          </div>
        </template>
        <template #cell-createdAt="{ row }">
          <span class="whitespace-nowrap">{{ fmtTime(row.createdAt) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <Button
            variant="ghost"
            size="icon"
            class="text-destructive"
            :aria-label="t('Delete key')"
            :title="t('Delete key')"
            :disabled="!canWrite || deleting"
            data-test="sm-keys-delete"
            @click.stop="remove(row)"
          >
            <Trash2 class="size-4" />
          </Button>
        </template>
      </DataTable>
    </div>
  </SectionCard>
</template>
