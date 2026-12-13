<script setup lang="ts">
import { computed } from 'vue'
import { VisAxis, VisGroupedBar, VisTooltip, VisXYContainer } from '@unovis/vue'
import { GroupedBar } from '@unovis/ts'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/app/EmptyState.vue'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'

/**
 * One-series bar chart (unovis, as the dashboard). Colour is the `--chart-1` theme token, which has its own value
 * under `.dark`. `labels[i]` names bar i (x axis and tooltip); no values → "No data yet".
 */
const props = withDefaults(defineProps<{ labels: string[]; values: number[]; seriesLabel: string; dataTest?: string }>(), {
  dataTest: 'bar-chart',
})
const { t } = useI18n()

type Point = { i: number; label: string; value: number }
const series = computed<Point[]>(() => props.values.map((value, i) => ({ i, label: props.labels[i] ?? '', value })))
// A fixed lower bound and a non-zero upper one: all-zero data would otherwise give an empty [0, 0] domain.
const yDomain = computed<[number, number]>(() => [0, Math.max(0, ...props.values) || 1])
const config = computed(() => ({ value: { label: props.seriesLabel, color: 'var(--chart-1)' } }) satisfies ChartConfig)

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const tickFormat = (i: number) => (Number.isInteger(i) ? series.value[i]?.label ?? '' : '')
const tooltip = (d: Point) =>
  `<div class="bg-popover text-popover-foreground rounded-md border px-2.5 py-1.5 text-xs shadow-md">` +
  `<div class="text-muted-foreground">${esc(d.label)}</div>` +
  `<div class="font-medium tabular-nums">${esc(props.seriesLabel)}: ${d.value}</div></div>`
const triggers = { [GroupedBar.selectors.bar]: tooltip }
</script>

<template>
  <EmptyState
    v-if="!series.length"
    :title="t('No data yet')"
    :data-test="`${dataTest}-empty`"
  />
  <ChartContainer
    v-else
    :config="config"
    class="aspect-auto h-64"
    :data-test="dataTest"
    :data-series="JSON.stringify(series)"
  >
    <VisXYContainer
      :data="series"
      :y-domain="yDomain"
    >
      <VisGroupedBar
        :x="(d: Point) => d.i"
        :y="[(d: Point) => d.value]"
        :color="['var(--chart-1)']"
        :rounded-corners="4"
        :bar-padding="0.2"
      />
      <VisAxis
        type="x"
        :tick-format="tickFormat"
        :num-ticks="Math.min(8, series.length)"
        :grid-line="false"
      />
      <VisAxis
        type="y"
        :tick-format="(v: number) => (Number.isInteger(v) ? String(v) : '')"
      />
      <VisTooltip :triggers="triggers" />
    </VisXYContainer>
  </ChartContainer>
</template>
