<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { deleteGroup, groupParam, listGroups, type GroupRef } from '@/api/groups'
import { useConfirm } from '@/composables/useConfirm'
import { isHttpError } from '@/lib/httpError'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import type { TableState } from '@/lib/tableQuery'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()

const groups = ref<GroupRef[]>([])
const loading = ref(true)
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const canWrite = computed(() => session.checkPermission('/groups', 'w'))

// Chat context (inv §4.8-D): the loaded groups (name, domain, type), counts and the table's search.
const typeCode = (g: GroupRef) => (g.groupName === 'All' ? 'Automatic' : !g.adDomain ? 'Manual' : 'Active Directory')
usePageContext('page', () => {
  const ad = groups.value.filter((g) => !!g.adDomain).length
  return {
    view: 'list',
    summary: { count: groups.value.length, adGroups: ad, manualGroups: groups.value.length - ad, canCreate: canWrite.value, canDelete: canWrite.value },
    items: {
      kind: 'group',
      total: groups.value.length,
      sample: groups.value.map((g) => ({ name: g.groupName, adDomain: g.adDomain || null, type: typeCode(g) })),
    },
    filters: { search: state.value.globalFilter },
  }
})

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Groups'), to: '/Groups' }]))

const typeLabel = (g: GroupRef) =>
  g.groupName === 'All' ? t('Automatic') : !g.adDomain ? t('Manual') : t('Active Directory')

const columns = computed<ColumnDef<GroupRef>[]>(() => [
  { accessorKey: 'groupName', header: t('Name') },
  // Search matches the raw domain, not the label (inv §4.3).
  { id: 'adDomain', accessorFn: (g) => g.adDomain ?? '', header: t('Group Type'), cell: ({ row }) => typeLabel(row.original) },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])

async function load() {
  loading.value = true
  try {
    const d = await listGroups()
    if (d.status == 1) groups.value = d.groups ?? []
    else router.push('/Login')
  } catch {
    /* network errors are surfaced by the shared client */
  } finally {
    loading.value = false
  }
}
onMounted(load)

const open = (g: GroupRef) =>
  router.push(`/Group/${encodeURIComponent(g.groupName)}` + (g.adDomain ? `/${encodeURIComponent(g.adDomain)}` : ''))

async function remove(g: GroupRef) {
  const yes = await confirm({
    title: t('Remove Group'),
    description: t('Are you sure you want to remove the selected group?'),
    confirmText: t('Remove Group'),
    destructive: true,
  })
  if (!yes) return
  try {
    const d = await deleteGroup(groupParam(g.groupName, g.adDomain))
    if (d.status == 1) {
      toast.success(t('Group removed'), { duration: 2000 })
      await load()
    } else toast.error(t('Error'), { duration: 2000 })
  } catch (e) {
    // No-response failures raise the shared network dialog; HTTP 403/500 get "Error" like GroupPage (GAP-A21).
    if (isHttpError(e)) toast.error(t('Error'), { duration: 2000 })
  }
}
</script>

<template>
  <div data-test="groups-page">
    <PageHeader :title="t('Groups')">
      <template #actions>
        <Button
          v-if="canWrite"
          data-test="groups-new"
          @click="router.push('/Group/')"
        >
          <Plus class="size-4" />{{ t('New Group') }}
        </Button>
      </template>
    </PageHeader>
    <DataTable
      v-model:state="state"
      :columns="columns"
      :data="groups"
      mode="client"
      :loading="loading"
      :row-key="(g: GroupRef) => groupParam(g.groupName, g.adDomain)"
      data-test="groups-table"
      @row-click="open"
    >
      <template #toolbar>
        <DataTableToolbar
          :model-value="state.globalFilter"
          data-test="groups"
          @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
        />
      </template>
      <template #cell-actions="{ row }">
        <Button
          v-if="row.groupName !== 'All' && canWrite"
          variant="ghost"
          size="icon"
          data-test="groups-delete"
          :aria-label="t('Remove Group')"
          @click.stop="remove(row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
  </div>
</template>
