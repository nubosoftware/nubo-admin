<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Download, Plus } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import StatusBadge from '@/components/app/StatusBadge.vue'
import { listProfiles, type ProfileRow } from '@/api/profiles'
import { downloadCsv, toCsv } from '@/lib/csv'
import { toServerQuery, type TableState } from '@/lib/tableQuery'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import { LIST_SIZES, fromTableState, toTableState, type Opts } from './state'

const options = defineModel<Opts>('options', { required: true })
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const rows = ref<ProfileRow[]>([])
const total = ref(0)
const loading = ref(false)

const state = computed(() => toTableState(options.value, search.value))
const body = computed(() => toServerQuery(state.value))

// One request per distinct query body; a stale reply never overwrites a newer one.
let seq = 0
watch(
  () => JSON.stringify(body.value),
  async () => {
    const mine = ++seq
    loading.value = true
    try {
      const d = await listProfiles(body.value)
      if (mine !== seq) return
      if (Number(d.status) !== 1) {
        router.push('/Login')
        return
      }
      rows.value = d.profiles
      total.value = d.totalItems
      // A restored/stale page beyond the data: jump to the last valid page (one extra request).
      if (d.totalItems > 0 && d.profiles.length === 0 && options.value.page > 1) {
        options.value = { ...options.value, page: Math.ceil(d.totalItems / options.value.itemsPerPage) }
      }
    } catch {
      /* network failures surface through the shell's network dialog */
    } finally {
      if (mine === seq) loading.value = false
    }
  },
  { immediate: true },
)

function onState(s: TableState | undefined) {
  if (s) options.value = fromTableState(s)
}
// The toolbar echoes external value changes back through its debounce; only a real change resets the page.
function onSearch(q: string) {
  if (q === search.value) return
  search.value = q
  options.value = { ...options.value, page: 1 }
}

const yes = (v: unknown) => v === 1 || v === true || v === '1'
const columns = computed<ColumnDef<ProfileRow>[]>(() => [
  { accessorKey: 'lastName', header: t('Last Name') },
  { accessorKey: 'firstName', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
  { accessorKey: 'isActive', header: t('Enabled'), cell: (c) => h('span', yes(c.getValue()) ? t('Yes') : t('No')) },
])

const open = (r: ProfileRow) => router.push(`/Profile/${encodeURIComponent(r.email)}`)

// Chat context: the loaded page of profiles (no fetch of its own).
usePageContext('list', () => {
  const active = rows.value.filter((r) => yes(r.isActive)).length
  return {
    view: 'list',
    summary: {
      total: total.value,
      page: options.value.page,
      itemsPerPage: options.value.itemsPerPage,
      active,
      inactive: rows.value.length - active,
      canCreate: session.checkPermission('/profiles', 'w'),
    },
    items: {
      kind: 'profile',
      total: total.value,
      sample: rows.value.map((r) => ({ email: r.email, firstName: r.firstName, lastName: r.lastName, isActive: yes(r.isActive) })),
    },
    filters: { search: search.value },
  }
})

const exporting = ref(false)
async function exportCsv() {
  exporting.value = true
  try {
    const q = { ...body.value, offset: 0, limit: Math.max(total.value, 1) }
    const d = await listProfiles(q)
    if (Number(d.status) !== 1) {
      router.push('/Login')
      return
    }
    const csv = toCsv(
      [t('Last Name'), t('First Name'), t('Email'), t('Enabled')],
      d.profiles.map((p) => [p.lastName, p.firstName, p.email, yes(p.isActive) ? t('Yes') : t('No')]),
    )
    downloadCsv('profiles.csv', csv)
  } catch {
    toast.error(t('Error'), { duration: 2000 })
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div data-test="profiles-table">
    <DataTable
      :columns="columns"
      :data="rows"
      mode="server"
      :total="total"
      :loading="loading"
      :page-size-options="LIST_SIZES"
      :row-key="(r: ProfileRow) => r.email"
      :state="state"
      data-test="profiles"
      @update:state="onState"
      @row-click="open"
    >
      <template #toolbar>
        <DataTableToolbar
          :model-value="search"
          data-test="profiles"
          :min-length="2"
          @update:model-value="onSearch"
        >
          <Button
            variant="outline"
            :disabled="exporting"
            data-test="profiles-export"
            @click="exportCsv"
          >
            <Download class="size-4" />{{ t('Export CSV') }}
          </Button>
          <Button
            v-if="session.checkPermission('/profiles', 'w')"
            data-test="profiles-new"
            @click="router.push('/Profile/')"
          >
            <Plus class="size-4" />{{ t('New Profile') }}
          </Button>
        </DataTableToolbar>
      </template>
      <template #cell-lastName="{ row, value }">
        <span class="inline-flex flex-wrap items-center gap-1.5">
          {{ value }}
          <StatusBadge
            v-if="yes(row.isOnline)"
            tone="ok"
            :label="t('Online')"
          />
          <Badge
            v-if="yes(row.isAdmin)"
            variant="secondary"
          >{{ t('Admin') }}</Badge>
        </span>
      </template>
    </DataTable>
  </div>
</template>
