<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Ban, Check, Play, Square } from 'lucide-vue-next'
import DataTable from '@/components/app/DataTable.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import { stickyToast } from '@/components/app/stickyToast'
import { Button } from '@/components/ui/button'
import { useActions } from '@/composables/useActions'
import { useConfirm } from '@/composables/useConfirm'
import { usePolling } from '@/composables/usePolling'
import { disablePlatform, enablePlatform, listPlatforms, startPlatform, stopPlatform, type PlatformRow, type PlatId } from '@/api/platforms'
import { getLongOperation } from '@/api/longOperations'
import { bytes, fromNow, percent } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const askAction = useActions()
const confirm = useConfirm()

const TOAST = { duration: 2000 }
const ok = (r: { status: string | number }) => Number(r.status) === 1

interface Row extends PlatformRow {
  mem: number | null
  cpu: number | null
  started: number | null
}
const num = (v: unknown): number | null => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const toTime = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null
  const n = Number(v)
  const d = Number.isNaN(n) ? new Date(String(v)).getTime() : n
  return Number.isNaN(d) ? null : d
}

const rows = ref<Row[]>([])
const loading = ref(true)
const selected = ref<string[]>([])

const RUNNING = ['running', 'error', 'revive']
const STARTABLE = ['available', 'not_available']

watch(
  () => session.productName,
  () => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Platforms'), to: '/Platforms' }]),
  { immediate: true },
)

async function refresh() {
  const d = await listPlatforms()
  rows.value = ok(d)
    ? d.platforms.map((p) => ({
        ...p,
        mem: num(p.params?.memAvailable),
        cpu: num(p.params?.currentLoad),
        started: toTime(p.params?.startTime),
      }))
    : []
  loading.value = false
}
const poll = usePolling(async () => {
  try {
    await refresh()
  } catch (e) {
    loading.value = false
    throw e // backoff + retry in usePolling
  }
}, { intervalMs: 5000 })
poll.start()

// Selection is kept by platID; the rows it refers to are always the freshest ones.
const selectedRows = computed(() => rows.value.filter((r) => selected.value.includes(String(r.platID))))
watch(rows, (rs) => {
  const keep = selected.value.filter((id) => rs.some((r) => String(r.platID) === id))
  if (keep.length !== selected.value.length) selected.value = keep
})
const eligible = (statuses: string[], not = false) => selectedRows.value.filter((r) => statuses.includes(r.status) !== not)
const canStart = computed(() => eligible(STARTABLE).length > 0)
const canStop = computed(() => eligible(RUNNING).length > 0)
const canEnable = computed(() => eligible(['not_available']).length > 0)
const canDisable = computed(() => eligible(['not_available'], true).length > 0)

// Long operations: one shared 5 s loop over all pending tokens; a promise per token resolves with the outcome.
interface Pending {
  title: string
  resolve: (ok: boolean) => void
}
const pending = new Map<string, Pending>()
const opPoll = usePolling(async () => {
  for (const [token, p] of [...pending]) {
    const r = await getLongOperation(token)
    if (Number(r.status) === 50) continue
    pending.delete(token)
    const good = Number(r.status) === 1
    stickyToast({ title: p.title, description: r.message, tone: good ? 'success' : 'error' })
    p.resolve(good)
  }
  if (pending.size === 0) opPoll.stop()
}, { intervalMs: 5000, immediate: false })
function waitOperation(token: string, title: string): Promise<boolean> {
  return new Promise((resolve) => {
    pending.set(token, { title, resolve })
    if (!opPoll.running.value) opPoll.start()
  })
}
onScopeDispose(() => {
  for (const p of pending.values()) p.resolve(false)
  pending.clear()
})

const label = (key: string, id: PlatId) => `${t(key)} ${id}`

/** Resolves true when the platform was started/stopped (including its long operation) successfully. */
async function runOp(kind: 'start' | 'stop', id: PlatId, gracefully = false): Promise<boolean> {
  const title = label(kind === 'start' ? 'Starting platform' : 'Stopping platform', id)
  try {
    const r = kind === 'start' ? await startPlatform(id) : await stopPlatform(id, gracefully)
    if (!ok(r)) {
      toast.error(t('Error'), TOAST)
      return false
    }
    toast.success(title, TOAST)
    if (!r.notifToken) return true
    return await waitOperation(r.notifToken, title)
  } catch {
    toast.error(t('Error'), TOAST)
    return false
  }
}

async function enable(id: PlatId): Promise<boolean> {
  try {
    const r = await enablePlatform(id)
    if (!ok(r)) {
      toast.error(t('Error'), TOAST)
      return false
    }
    toast.success(label('Enabled platform', id), TOAST)
    return true
  } catch {
    toast.error(t('Error'), TOAST)
    return false
  }
}

async function disable(id: PlatId): Promise<boolean> {
  try {
    const r = await disablePlatform(id)
    if (!ok(r)) {
      toast.error(t('Error'), TOAST)
      return false
    }
    toast.success(label('Disabled platform', id), TOAST)
    return true
  } catch {
    toast.error(t('Error'), TOAST)
    return false
  }
}

async function start(r: PlatformRow) {
  if (r.status === 'not_available' && !(await enable(r.platID))) return false
  return runOp('start', r.platID)
}

/** Stop (when the platform runs) and only after its long operation finished, disable. */
async function stopThenDisable(r: PlatformRow) {
  if (RUNNING.includes(r.status) && !(await runOp('stop', r.platID, false))) return false
  return disable(r.platID)
}

const settle = () => refresh().catch(() => undefined)

async function startNew() {
  const first = rows.value.find((r) => r.status === 'available')
  if (!first) {
    toast.error(t('Cannot find available platform'), TOAST)
    return
  }
  await start(first)
  await settle()
}

async function rowStop(r: PlatformRow) {
  const running = r.status === 'running'
  const choice = await askAction({
    title: t('Stop platform', { stopPlatID: r.platID }),
    actions: [
      { id: 'cancel', label: t('Cancel'), variant: 'outline' },
      ...(running ? [{ id: 'graceful', label: t('Stop Gracefully'), variant: 'secondary' as const }] : []),
      { id: 'now', label: t('Stop Now'), variant: 'secondary' },
      { id: 'stopDisable', label: t('Stop and Disable'), variant: 'destructive' },
    ],
  })
  if (choice === 'graceful') await runOp('stop', r.platID, true)
  else if (choice === 'now') await runOp('stop', r.platID, false)
  else if (choice === 'stopDisable') await stopThenDisable(r)
  else return
  await settle()
}

async function rowDisable(r: PlatformRow) {
  if (RUNNING.includes(r.status)) return rowStop(r)
  const choice = await askAction({
    title: t('Disable platform', { stopPlatID: r.platID }),
    actions: [
      { id: 'cancel', label: t('Cancel'), variant: 'outline' },
      { id: 'disable', label: t('Disable'), variant: 'destructive' },
    ],
  })
  if (choice !== 'disable') return
  await disable(r.platID)
  await settle()
}

async function rowEnable(r: PlatformRow) {
  await enable(r.platID)
  await settle()
}
async function rowStart(r: PlatformRow) {
  await start(r)
  await settle()
}

type Bulk = 'start' | 'stop' | 'enable' | 'disable'
const BULK_TITLE: Record<Bulk, string> = {
  start: 'Start selected platforms?',
  stop: 'Stop selected platforms?',
  enable: 'Enable selected platforms?',
  disable: 'Disable selected platforms?',
}
const BULK_LABEL: Record<Bulk, string> = { start: 'Start', stop: 'Stop', enable: 'Enable', disable: 'Disable' }
async function bulk(kind: Bulk) {
  const yes = await confirm({ title: t(BULK_TITLE[kind]), confirmText: t(BULK_LABEL[kind]), destructive: kind === 'stop' || kind === 'disable' })
  if (!yes) return
  const targets = {
    start: () => eligible(STARTABLE),
    stop: () => eligible(RUNNING),
    enable: () => eligible(['not_available']),
    disable: () => eligible(['not_available'], true),
  }[kind]()
  // Platforms run in parallel; each platform's own steps (stop, then disable) stay sequential.
  await Promise.all(
    targets.map((r) => (kind === 'start' ? start(r) : kind === 'stop' ? runOp('stop', r.platID, false) : kind === 'enable' ? enable(r.platID) : stopThenDisable(r))),
  )
  await settle()
}

function statusTone(s: string): 'ok' | 'warn' | 'bad' | 'neutral' {
  return s === 'running' ? 'ok' : s === 'error' ? 'bad' : ['revive', 'starting', 'stopping'].includes(s) ? 'warn' : 'neutral'
}
const STATUS_LABEL: Record<string, string> = {
  running: 'Running', error: 'Error', revive: 'Revive', starting: 'Starting', stopping: 'Stopping', available: 'Available', not_available: 'Disabled',
}
const statusLabel = (s: string) => t(STATUS_LABEL[s] ?? s)

const columns = computed<ColumnDef<Row>[]>(() => [
  { id: 'platID', accessorFn: (r) => Number(r.platID), header: t('Platform ID') },
  { id: 'status', accessorFn: (r) => r.status, header: t('Status') },
  { id: 'sessions', accessorFn: (r) => r.sessions ?? 0, header: t('Current Sessions') },
  { id: 'created', accessorFn: (r) => r.params?.created_sessions_cnt ?? 0, header: t('Created Sessions') },
  { id: 'memAvailable', accessorFn: (r) => r.mem ?? -1, header: t('Available Memory'), cell: ({ row }) => bytes(row.original.mem) },
  { id: 'cpu', accessorFn: (r) => r.cpu ?? -1, header: t('CPU Load'), cell: ({ row }) => percent(row.original.cpu) },
  { id: 'uptime', accessorFn: (r) => (r.started === null ? Number.MAX_SAFE_INTEGER : r.started), header: t('Up Time'), cell: ({ row }) => (row.original.started === null ? '' : fromNow(row.original.started)) },
  { id: 'ip', accessorFn: (r) => r.platform_ip ?? '', header: t('IP Address') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])
const iconBtn = 'size-8'
</script>

<template>
  <div data-test="platforms-page">
    <PageHeader :title="t('Platforms')">
      <template #actions>
        <Button
          variant="outline"
          data-test="platforms-start-new"
          @click="startNew"
        >
          <Play class="size-4" />{{ t('Start New Platform') }}
        </Button>
      </template>
    </PageHeader>
    <DataTable
      v-model:selected="selected"
      :columns="columns"
      :data="rows"
      mode="client"
      :loading="loading"
      :page-size-options="[20, 50, 100]"
      :row-key="(r: Row) => String(r.platID)"
      selectable
      data-test="platforms-table"
      @row-click="(r: Row) => router.push(`/Platform/${encodeURIComponent(String(r.platID))}`)"
    >
      <template #toolbar>
        <div
          v-if="selectedRows.length"
          class="flex flex-wrap items-center gap-2"
          data-test="platforms-bulk"
        >
          <Button
            v-if="canStart"
            variant="outline"
            size="sm"
            data-test="platforms-start-selected"
            @click="bulk('start')"
          >
            {{ t('Start Selected') }}
          </Button>
          <Button
            v-if="canStop"
            variant="outline"
            size="sm"
            data-test="platforms-stop-selected"
            @click="bulk('stop')"
          >
            {{ t('Stop Selected') }}
          </Button>
          <Button
            v-if="canEnable"
            variant="outline"
            size="sm"
            data-test="platforms-enable-selected"
            @click="bulk('enable')"
          >
            {{ t('Enable Selected') }}
          </Button>
          <Button
            v-if="canDisable"
            variant="outline"
            size="sm"
            data-test="platforms-disable-selected"
            @click="bulk('disable')"
          >
            {{ t('Disable Selected') }}
          </Button>
        </div>
      </template>
      <template #cell-status="{ row }">
        <StatusBadge
          :tone="statusTone(row.status)"
          :label="statusLabel(row.status)"
        />
      </template>
      <template #cell-actions="{ row }">
        <div
          class="flex items-center gap-1"
          @click.stop
        >
          <Button
            v-if="RUNNING.includes(row.status)"
            variant="ghost"
            size="icon"
            :class="iconBtn"
            :aria-label="t('Stop Now')"
            :data-test="`platforms-table-stop-${row.platID}`"
            @click="rowStop(row)"
          >
            <Square class="size-4" />
          </Button>
          <Button
            v-if="STARTABLE.includes(row.status)"
            variant="ghost"
            size="icon"
            :class="iconBtn"
            :aria-label="t('Start')"
            :data-test="`platforms-table-start-${row.platID}`"
            @click="rowStart(row)"
          >
            <Play class="size-4" />
          </Button>
          <Button
            v-if="row.status !== 'not_available'"
            variant="ghost"
            size="icon"
            :class="iconBtn"
            :aria-label="t('Disable')"
            :data-test="`platforms-table-disable-${row.platID}`"
            @click="rowDisable(row)"
          >
            <Ban class="size-4" />
          </Button>
          <Button
            v-else
            variant="ghost"
            size="icon"
            :class="iconBtn"
            :aria-label="t('Enable')"
            :data-test="`platforms-table-enable-${row.platID}`"
            @click="rowEnable(row)"
          >
            <Check class="size-4" />
          </Button>
        </div>
      </template>
    </DataTable>
  </div>
</template>
