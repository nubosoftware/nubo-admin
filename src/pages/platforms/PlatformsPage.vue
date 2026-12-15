<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Ban, Check, Play, ShieldAlert, Square } from 'lucide-vue-next'
import DataTable from '@/components/app/DataTable.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { useActions } from '@/composables/useActions'
import { useConfirm } from '@/composables/useConfirm'
import { isForbidden, usePolling } from '@/composables/usePolling'
import { disablePlatform, enablePlatform, listPlatforms, startPlatform, stopPlatform, type PlatformRow, type PlatId } from '@/api/platforms'
import { isPlatformBusy, waitOperation, withPlatformBusy } from './longOps'
import { bytes, fromNow, percent } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'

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
// A 403 (e.g. a domain admin who opened /Platforms by URL) stops the loop: repeating it every 5 s cannot help.
const denied = ref(false)
const poll = usePolling(async () => {
  try {
    await refresh()
  } catch (e) {
    loading.value = false
    if (isForbidden(e)) {
      denied.value = true
      poll.stop()
      return
    }
    throw e // backoff + retry in usePolling
  }
}, { intervalMs: 5000 })
poll.start()
function retry() {
  denied.value = false
  loading.value = true
  poll.start()
}

// Selection is kept by platID; the rows it refers to are always the freshest ones.
const selectedRows = computed(() => rows.value.filter((r) => selected.value.includes(String(r.platID))))
watch(rows, (rs) => {
  const keep = selected.value.filter((id) => rs.some((r) => String(r.platID) === id))
  if (keep.length !== selected.value.length) selected.value = keep
})
// A platform whose action is still in flight is never eligible (no second stop/disable while its stop runs).
const eligible = (statuses: string[], not = false) =>
  selectedRows.value.filter((r) => statuses.includes(r.status) !== not && !isPlatformBusy(r.platID))
const canStart = computed(() => eligible(STARTABLE).length > 0)
const canStop = computed(() => eligible(RUNNING).length > 0)
const canEnable = computed(() => eligible(['not_available']).length > 0)
const canDisable = computed(() => eligible(['not_available'], true).length > 0)

// Chat context (inv §4.8-D): counts per status, the polled rows (no IP addresses) and the bulk selection.
usePageContext('page', () => {
  const n = (st: string) => rows.value.filter((r) => r.status === st).length
  return {
    view: 'list',
    summary: {
      count: rows.value.length,
      running: n('running'),
      available: n('available'),
      disabled: n('not_available'),
      error: n('error'),
      denied: denied.value,
      canStart: canStart.value,
      canStop: canStop.value,
      canEnable: canEnable.value,
      canDisable: canDisable.value,
    },
    items: {
      kind: 'platform',
      total: rows.value.length,
      sample: rows.value.map((r) => ({ platID: r.platID, status: r.status, sessions: r.sessions ?? null, cpuLoad: r.cpu, memAvailable: r.mem })),
    },
    selection: { kind: 'platform', ids: [...selected.value] },
  }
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

const startingNew = ref(false)
async function startNew() {
  if (startingNew.value) return // repeat clicks while one is starting are ignored
  const first = rows.value.find((r) => r.status === 'available' && !isPlatformBusy(r.platID))
  if (!first) {
    toast.error(t('Cannot find available platform'), TOAST)
    return
  }
  startingNew.value = true
  try {
    await withPlatformBusy(first.platID, () => start(first))
    await settle()
  } finally {
    startingNew.value = false
  }
}

async function rowStop(r: PlatformRow) {
  if (isPlatformBusy(r.platID)) return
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
  if (choice === 'graceful') await withPlatformBusy(r.platID, () => runOp('stop', r.platID, true))
  else if (choice === 'now') await withPlatformBusy(r.platID, () => runOp('stop', r.platID, false))
  else if (choice === 'stopDisable') await withPlatformBusy(r.platID, () => stopThenDisable(r))
  else return
  await settle()
}

async function rowDisable(r: PlatformRow) {
  if (isPlatformBusy(r.platID)) return
  // A running/error/revive row: "Disable platform N?" with only Cancel / Stop and Disable (old isDisableCmd dialog),
  // never the Stop chooser, so a click on disable cannot end as a plain stop.
  const running = RUNNING.includes(r.status)
  const choice = await askAction({
    title: t('Disable platform', { stopPlatID: r.platID }),
    actions: [
      { id: 'cancel', label: t('Cancel'), variant: 'outline' },
      running
        ? { id: 'stopDisable', label: t('Stop and Disable'), variant: 'destructive' }
        : { id: 'disable', label: t('Disable'), variant: 'destructive' },
    ],
  })
  if (running && choice === 'stopDisable') await withPlatformBusy(r.platID, () => stopThenDisable(r))
  else if (!running && choice === 'disable') await withPlatformBusy(r.platID, () => disable(r.platID))
  else return
  await settle()
}

async function rowEnable(r: PlatformRow) {
  await withPlatformBusy(r.platID, () => enable(r.platID))
  await settle()
}
async function rowStart(r: PlatformRow) {
  await withPlatformBusy(r.platID, () => start(r))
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
    targets.map((r) =>
      withPlatformBusy(r.platID, () =>
        kind === 'start' ? start(r) : kind === 'stop' ? runOp('stop', r.platID, false) : kind === 'enable' ? enable(r.platID) : stopThenDisable(r),
      ),
    ),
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
  { id: 'uptime', accessorFn: (r) => (r.started === null ? undefined : Date.now() - r.started), sortUndefined: 'last', header: t('Up Time'), cell: ({ row }) => (row.original.started === null ? '' : fromNow(row.original.started)) },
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
          :disabled="startingNew"
          @click="startNew"
        >
          <Play class="size-4" />{{ t('Start New Platform') }}
        </Button>
      </template>
    </PageHeader>
    <EmptyState
      v-if="denied"
      :icon="ShieldAlert"
      :title="t('Not permitted')"
      :description="t('Your administrator role does not allow viewing platforms.')"
      data-test="platforms-denied"
    >
      <template #action>
        <Button
          variant="outline"
          data-test="platforms-retry"
          @click="retry"
        >
          {{ t('Retry') }}
        </Button>
      </template>
    </EmptyState>
    <DataTable
      v-else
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
            :aria-label="t('Stop')"
            :title="t('Stop')"
            :data-test="`platforms-table-stop-${row.platID}`"
            :disabled="isPlatformBusy(row.platID)"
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
            :disabled="isPlatformBusy(row.platID)"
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
            :disabled="isPlatformBusy(row.platID)"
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
            :disabled="isPlatformBusy(row.platID)"
            @click="rowEnable(row)"
          >
            <Check class="size-4" />
          </Button>
        </div>
      </template>
    </DataTable>
  </div>
</template>
