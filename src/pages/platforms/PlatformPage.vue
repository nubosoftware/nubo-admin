<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Server, ShieldAlert, Square } from 'lucide-vue-next'
import DataTable from '@/components/app/DataTable.vue'
import DescriptionList from '@/components/app/DescriptionList.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfirm } from '@/composables/useConfirm'
import { isForbidden, usePolling } from '@/composables/usePolling'
import { endSession, getPlatform, savePlatform, type PlatformDetails, type PlatformSession } from '@/api/platforms'
import { enc } from '@/api/util'
import { bytes, dateTimeSeconds, fromNow, percent } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'

const route = useRoute()
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()

const TOAST = { duration: 2000 }
const ok = (r: { status: string | number }) => Number(r.status) === 1

const id = computed(() => {
  const p = route.params.platID
  return String((Array.isArray(p) ? p[0] : p) ?? '')
})
const canEndSession = computed(() => session.checkPermission('/profiles', 'w'))

const details = ref<PlatformDetails | null>(null)
// True only after a successful load for the current id; Save stays off until then.
const loaded = ref(false)
const notFound = ref(false)
const saving = ref(false)
const ip = ref('')
const vmname = ref('')
const sendLogs = ref(false)
let gen = 0

function setCrumbs() {
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('Platforms'), to: '/Platforms' },
    { title: id.value, to: `/Platform/${enc(id.value)}` },
  ])
}

const on = (v: unknown) => v === true || v === 'true' || Number(v) === 1
function fillFields(d: PlatformDetails) {
  ip.value = String(d.params?.ip ?? '')
  vmname.value = String(d.params?.vmname ?? '')
  sendLogs.value = on(d.params?.send_logs)
}

/** Reads the platform; static fields are (re)filled on the first load and when `refill` (after Save), never by polls. */
async function load(refill = false) {
  const my = gen
  let d: PlatformDetails
  try {
    d = await getPlatform(id.value)
  } catch (e) {
    if (my !== gen) return
    if (isForbidden(e)) {
      // 403: polling again every 10 s cannot help; show "not permitted" with Retry instead.
      denied.value = true
      poll.stop()
      return
    }
    throw e
  }
  if (my !== gen) return // stale: the platform changed meanwhile
  if (!ok(d)) {
    if (!loaded.value) {
      // Not found on the first load: polling every 10 s cannot bring it back; a new platform id restarts the loop.
      notFound.value = true
      poll.stop()
    }
    return
  }
  details.value = d
  notFound.value = false
  if (!loaded.value || refill) fillFields(d)
  loaded.value = true
}

const poll = usePolling(() => load(), { intervalMs: 10_000, immediate: false })
const denied = ref(false)
function retry() {
  denied.value = false
  load().catch(() => undefined)
  poll.start()
}

watch(
  id,
  () => {
    gen++
    loaded.value = false
    notFound.value = false
    denied.value = false
    details.value = null
    ip.value = vmname.value = ''
    sendLogs.value = false
    setCrumbs()
    poll.stop()
    load().catch(() => undefined) // a failed first load is retried by the loop
    poll.start()
  },
  { immediate: true },
)

async function save() {
  if (!loaded.value || saving.value) return
  saving.value = true
  const my = gen
  try {
    const r = await savePlatform(id.value, { ip: ip.value, vmname: vmname.value, send_logs: sendLogs.value })
    if (my !== gen) return
    if (ok(r)) {
      toast.success(t('Static Parameters Saved'), TOAST)
      await load(true).catch(() => undefined) // the save succeeded; a failed re-read keeps the old values
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

async function end(s: PlatformSession) {
  const yes = await confirm({
    title: t('End this session?'),
    description: t('End session description'),
    confirmText: t('End Session'),
    destructive: true,
  })
  if (!yes) return
  try {
    const r = await endSession(s.email, s.imei)
    if (ok(r)) {
      toast.success(t('Session closed'), TOAST)
      await load().catch(() => undefined)
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

const STATUS_LABEL: Record<string, string> = {
  running: 'Running', error: 'Error', revive: 'Revive', starting: 'Starting', stopping: 'Stopping', available: 'Available', not_available: 'Disabled',
}
const statusKey = computed(() => String(details.value?.platform_status ?? '').toLowerCase())
const statusLabel = computed(() => {
  const s = statusKey.value
  return STATUS_LABEL[s] ? t(STATUS_LABEL[s]) : s.charAt(0).toUpperCase() + s.slice(1)
})
const tone = computed(() =>
  statusKey.value === 'running' ? 'ok' : statusKey.value === 'error' ? 'bad' : ['revive', 'starting', 'stopping'].includes(statusKey.value) ? 'warn' : 'neutral',
)

const startTime = computed(() => details.value?.params?.startTime)
const when = (v: unknown) => (v === undefined || v === '' ? '' : dateTimeSeconds(typeof v === 'string' && !Number.isNaN(Number(v)) ? Number(v) : (v as string | number)))
const metrics = computed(() => {
  const d = details.value
  const p = d?.params ?? {}
  return [
    { label: t('Up Time'), value: fromNow(startTime.value) },
    { label: t('Start Time'), value: when(startTime.value) },
    { label: t('IP Address'), value: d?.platform_ip },
    { label: t('Last Check Time'), value: when(p.lastCheckTime) },
    { label: t('Last Check Status'), value: String(p.lastCheckStatus ?? '').toUpperCase() },
    { label: t('CPU Load'), value: percent(p.currentLoad) },
    { label: t('Total Memory'), value: bytes(p.memTotal as number) },
    { label: t('Active Memory'), value: bytes(p.memActive as number) },
    { label: t('Available Memory'), value: bytes(p.memAvailable as number) },
    { label: t('Created Sessions'), value: d?.created_sessions_cnt },
    { label: t('Current Sessions'), value: d?.sessions?.length ?? 0 },
  ]
})

const sessions = computed(() => details.value?.sessions ?? [])

// Chat context (inv §4.8-D): the polled platform metrics and a sessions sample {email, deviceName}. No IP addresses,
// no IMEI (ruling B2), and nothing on leave (the old "page_closed" action is gone: the entry is just unregistered).
const numOrNull = (v: unknown) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
usePageContext('page', () => {
  const d = details.value
  const p = d?.params ?? {}
  return {
    view: 'details',
    summary: {
      platID: id.value,
      loaded: loaded.value,
      notFound: notFound.value,
      denied: denied.value,
      status: d?.platform_status ?? null,
      type: d?.platform_type ?? null,
      uptime: d ? fromNow(startTime.value) || null : null,
      cpuLoad: numOrNull(p.currentLoad),
      memTotal: numOrNull(p.memTotal),
      memAvailable: numOrNull(p.memAvailable),
      memActive: numOrNull(p.memActive),
      lastCheckStatus: p.lastCheckStatus ?? null,
      createdSessions: d?.created_sessions_cnt ?? null,
      sessionCount: sessions.value.length,
      canEndSession: canEndSession.value,
    },
    items: {
      kind: 'session',
      total: sessions.value.length,
      sample: sessions.value.map((x) => ({ email: x.email, deviceName: x.devicename ?? null })),
    },
  }
})
const columns = computed<ColumnDef<PlatformSession>[]>(() => [
  { id: 'firstname', accessorFn: (s) => s.user?.firstname ?? '', header: t('First Name') },
  { id: 'lastname', accessorFn: (s) => s.user?.lastname ?? '', header: t('Last Name') },
  { accessorKey: 'email', header: t('Email') },
  { accessorKey: 'imei', header: t('Device ID') },
  { accessorKey: 'devicename', header: t('Device Name') },
  { accessorKey: 'localid', header: t('Local ID') },
  { accessorKey: 'gateway', header: t('Gateway') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])
</script>

<template>
  <div
    class="grid gap-4"
    data-test="platform-page"
  >
    <EmptyState
      v-if="denied"
      :icon="ShieldAlert"
      :title="t('Not permitted')"
      :description="t('Your administrator role does not allow viewing platforms.')"
      data-test="platform-denied"
    >
      <template #action>
        <Button
          variant="outline"
          data-test="platform-retry"
          @click="retry"
        >
          {{ t('Retry') }}
        </Button>
      </template>
    </EmptyState>
    <EmptyState
      v-else-if="notFound"
      :icon="Server"
      :title="t('Platform not found')"
      data-test="platform-notfound"
    />
    <template v-else>
      <div
        class="rounded-xl border bg-card text-card-foreground"
        data-test="platform-header"
      >
        <div class="flex flex-wrap items-center gap-4 px-6 py-5">
          <div
            class="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            <Server class="size-5" />
          </div>
          <div class="min-w-0">
            <h1 class="truncate text-xl font-semibold tracking-tight">
              {{ t('Platform ID') }} {{ id }}
            </h1>
            <div
              v-if="loaded"
              class="mt-0.5 flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground"
            >
              <StatusBadge
                :tone="tone"
                :label="statusLabel"
                data-test="platform-status"
              />
              <span
                v-if="details?.platform_type"
                class="inline-flex items-center rounded-full border px-2 py-px text-xs font-medium text-foreground"
                data-test="platform-type"
              >{{ details.platform_type }}</span>
            </div>
          </div>
        </div>
      </div>

      <SectionCard
        v-if="startTime"
        :title="t('Platform status')"
        data-test="platform-metrics"
      >
        <DescriptionList
          :items="metrics"
          :columns="3"
        />
      </SectionCard>

      <SectionCard
        :title="t('Static Parameters')"
        data-test="platform-static"
      >
        <div class="grid max-w-xl gap-4">
          <div class="grid gap-1.5">
            <Label for="platform-ip">{{ t('Static IP') }}</Label>
            <Input
              id="platform-ip"
              v-model="ip"
              :disabled="!loaded"
              data-test="platform-ip"
            />
          </div>
          <div class="grid gap-1.5">
            <Label for="platform-vmname">{{ t('VM Name') }}</Label>
            <Input
              id="platform-vmname"
              v-model="vmname"
              :disabled="!loaded"
              data-test="platform-vmname"
            />
          </div>
          <div class="flex items-center gap-2">
            <Checkbox
              id="platform-sendlogs"
              v-model="sendLogs"
              :disabled="!loaded"
              data-test="platform-sendlogs"
            />
            <Label for="platform-sendlogs">{{ t('Send logs') }}</Label>
          </div>
        </div>
        <template #footer>
          <Button
            :disabled="!loaded || saving"
            data-test="platform-save"
            @click="save"
          >
            {{ t('Save') }}
          </Button>
        </template>
      </SectionCard>

      <SectionCard
        v-if="sessions.length"
        :title="t('Current Sessions')"
        data-test="platform-sessions-card"
      >
        <DataTable
          :columns="columns"
          :data="sessions"
          mode="client"
          :page-size-options="[100]"
          :row-key="(s: PlatformSession) => `${s.email}|${s.imei}`"
          data-test="platform-sessions"
        >
          <template #cell-actions="{ row }">
            <Button
              v-if="canEndSession"
              variant="ghost"
              size="icon"
              class="size-8"
              :aria-label="t('End Session')"
              :data-test="`platform-sessions-end-${sessions.indexOf(row)}`"
              @click="end(row)"
            >
              <Square class="size-4" />
            </Button>
          </template>
        </DataTable>
      </SectionCard>
    </template>
  </div>
</template>
