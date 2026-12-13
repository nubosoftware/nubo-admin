<script setup lang="ts">
import { computed, watchEffect, type Component } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import DataTable from '@/components/app/DataTable.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { REPORTS } from './catalogue'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Reports'), to: '/Reports' }]))

interface Item {
  code: string
  label: string
  icon: Component
}
// The hard-coded catalogue (inv §6.2), sorted by its translated label as the old table.
const items = computed<Item[]>(() =>
  REPORTS.map((r) => ({ code: r.code, label: t(r.labelKey), icon: r.icon })).sort((a, b) => a.label.localeCompare(b.label)),
)
const columns = computed<ColumnDef<Item>[]>(() => [{ id: 'label', accessorKey: 'label', header: t('Report') }])
const open = (r: Item) => router.push(`/Report/${encodeURIComponent(r.code)}`)
</script>

<template>
  <div data-test="reports-page">
    <PageHeader :title="t('Reports')" />
    <EnterpriseGate
      require-enterprise
      data-test="reports-gate"
    >
      <DataTable
        :columns="columns"
        :data="items"
        mode="client"
        :row-key="(r: Item) => r.code"
        data-test="reports-table"
        @row-click="open"
      >
        <template #cell-label="{ row }">
          <span class="inline-flex items-center gap-2">
            <component
              :is="row.icon"
              class="size-4 text-muted-foreground"
            />{{ row.label }}
          </span>
        </template>
      </DataTable>
    </EnterpriseGate>
  </div>
</template>
