<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { format, isValid, parseISO } from 'date-fns'
import { HardDrive, Server, Smartphone, Users } from 'lucide-vue-next'
import { VisArea, VisAxis, VisLine, VisXYContainer } from '@unovis/vue'
import PageHeader from '@/components/app/PageHeader.vue'
import KpiCard from '@/components/app/KpiCard.vue'
import ChartCard from '@/components/app/ChartCard.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import { Button } from '@/components/ui/button'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { getDashboard } from '@/api/dashboard'
import { gb } from '@/lib/format'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const query = useQuery({
  queryKey: ['dashboard', computed(() => session.mainDomain)],
  queryFn: getDashboard,
})
const data = computed(() => (query.data.value?.status == 1 ? query.data.value : undefined))

// Old behaviour kept: a non-success status sends the admin to Login (inventory §1.2, ruling §1.7-5).
watch(
  () => query.data.value,
  (d) => {
    if (d && d.status != 1) router.push('/Login')
  },
  { immediate: true },
)

const siteAdmin = computed(() => session.checkPermission('@/', 'r'))

// Chat context (inv §4.8-D, old Home.vue dashboardData): the KPI numbers only; read when the chat sends.
const gbRound = (mb?: number) => (mb === undefined || mb === null ? null : Math.round(mb / 1000))
usePageContext('dashboard', () => {
  const d = data.value
  if (!d) return undefined
  return {
    view: 'dashboard',
    summary: {
      usersTotal: d.totalUsers ?? null,
      usersOnline: d.onlineUsers ?? null,
      devicesTotal: d.totalDevices ?? null,
      devicesOnline: d.onlineDevices ?? null,
      android: d.androidDevices ?? null,
      // iOS devices; the chat PII filter drops whole-word "phone" keys, not "iPhone…" (lib/chatContext `isPiiKey`)
      ios: d.iPhoneDevices ?? null,
      platformsTotal: d.availablePlatforms ?? null,
      platformsRunning: d.runningPlatforms ?? null,
      storageTotalGB: gbRound(d.totalSpaceMB),
      storageUsedGB: gbRound(d.totalUsedSpaceMB),
      lastSessions: d.lastSessions?.length ?? 0,
    },
  }
})

const pct = (part?: number, total?: number) =>
  total && part !== undefined ? Math.max(0, Math.min(100, Math.round((part / total) * 100))) : 0
const num = (n?: number) => (n === undefined || n === null ? '—' : String(n))

const usersTone = 'neutral' as const
const platformsTone = computed(() => {
  const running = data.value?.runningPlatforms ?? 0
  const available = data.value?.availablePlatforms ?? 0
  if (available === 0) return 'neutral'
  return running >= available ? 'ok' : 'warn'
})
const storagePct = computed(() => pct(data.value?.totalUsedSpaceMB, data.value?.totalSpaceMB))
const storageTone = computed(() => (storagePct.value >= 90 ? 'bad' : storagePct.value >= 75 ? 'warn' : 'neutral'))

// lastSessions arrives newest-first: chart chronologically (ruling §1.7-2).
const series = computed(() =>
  [...(data.value?.lastSessions ?? [])].reverse().map((s, i) => ({ i, count: s.count, time: s.time })),
)
const timeLabel = (iso: string) => {
  const d = parseISO(iso)
  return isValid(d) ? format(d, 'p') : iso
}
const tickFormat = (i: number) => {
  const p = series.value[Math.round(i)]
  return p ? timeLabel(p.time) : ''
}
const chartConfig = { count: { label: 'Sessions', color: 'var(--chart-1)' } } satisfies ChartConfig

const palette = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']
const models = computed(() => {
  const rows = [...(data.value?.deviceNames ?? [])].sort((a, b) => b.count - a.count).slice(0, 10)
  const max = Math.max(1, ...rows.map((r) => r.count))
  return rows.map((r, i) => ({
    name: r.devicename,
    count: r.count,
    width: Math.max(2, Math.round((r.count / max) * 100)),
    color: palette[i % palette.length],
  }))
})
</script>

<template>
  <div data-test="dashboard">
    <PageHeader
      :title="t('Dashboard')"
      :subtitle="t('Dashboard subtitle')"
    />

    <div
      v-if="query.isPending.value"
      class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      data-test="dashboard-loading"
    >
      <Skeleton
        v-for="n in 4"
        :key="n"
        class="h-28 rounded-xl"
      />
    </div>

    <EmptyState
      v-else-if="query.isError.value"
      :title="t('Dashboard load failed')"
      :description="t('Dashboard load failed hint')"
    >
      <template #action>
        <Button
          data-test="dashboard-retry"
          @click="query.refetch()"
        >
          {{ t('Retry') }}
        </Button>
      </template>
    </EmptyState>

    <template v-else-if="data">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          data-test="kpi-users"
          :title="t('Users online')"
          :value="num(data.onlineUsers)"
          :suffix="`/ ${num(data.totalUsers)}`"
          :icon="Users"
          :progress="pct(data.onlineUsers, data.totalUsers)"
          :tone="usersTone"
        />
        <KpiCard
          v-if="siteAdmin"
          data-test="kpi-platforms"
          :title="t('Platforms running')"
          :value="num(data.runningPlatforms)"
          :suffix="`/ ${num(data.availablePlatforms)}`"
          :icon="Server"
          :progress="pct(data.runningPlatforms, data.availablePlatforms)"
          :tone="platformsTone"
        />
        <KpiCard
          data-test="kpi-devices"
          :title="t('Devices online')"
          :value="num(data.onlineDevices)"
          :suffix="`/ ${num(data.totalDevices)}`"
          :icon="Smartphone"
          :progress="pct(data.onlineDevices, data.totalDevices)"
        />
        <KpiCard
          v-if="siteAdmin"
          data-test="kpi-storage"
          :title="t('Storage used')"
          :value="gb(data.totalUsedSpaceMB)"
          :suffix="t('GB used out of', { total: gb(data.totalSpaceMB) })"
          :icon="HardDrive"
          :progress="storagePct"
          :tone="storageTone"
        />
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard
          :title="t('Sessions')"
          :subtitle="t('Online sessions over time')"
        >
          <EmptyState
            v-if="!series.length"
            :title="t('No data yet')"
          />
          <ChartContainer
            v-else
            :config="chartConfig"
            class="aspect-auto h-56"
            data-test="sessions-chart"
            :data-series="JSON.stringify(series)"
          >
            <VisXYContainer
              :data="series"
              :y-domain="[0, undefined]"
            >
              <VisArea
                :x="(d: (typeof series)[number]) => d.i"
                :y="(d: (typeof series)[number]) => d.count"
                color="var(--chart-1)"
                :opacity="0.2"
              />
              <VisLine
                :x="(d: (typeof series)[number]) => d.i"
                :y="(d: (typeof series)[number]) => d.count"
                color="var(--chart-1)"
              />
              <VisAxis
                type="x"
                :tick-format="tickFormat"
                :num-ticks="Math.min(6, series.length)"
                :grid-line="false"
              />
              <VisAxis
                type="y"
                :tick-format="(v: number) => (Number.isInteger(v) ? String(v) : '')"
              />
            </VisXYContainer>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          :title="t('Devices by model')"
          :subtitle="t('Devices by model subtitle')"
        >
          <EmptyState
            v-if="!models.length"
            :title="t('No data yet')"
          />
          <ul
            v-else
            class="space-y-2.5"
          >
            <li
              v-for="m in models"
              :key="m.name"
              class="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm"
              data-test="model-row"
            >
              <span class="truncate">{{ m.name }}</span>
              <div class="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full"
                  :style="{ width: m.width + '%', background: m.color }"
                />
              </div>
              <b class="tabular-nums">{{ m.count }}</b>
            </li>
          </ul>
        </ChartCard>
      </div>
    </template>
  </div>
</template>
