<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { listGroups, type GroupRef } from '@/api/groups'
import type { FirewallDetails } from '@/api/firewalls'
import type { TableState } from '@/lib/tableQuery'

type G = NonNullable<FirewallDetails['groups']>[number]
const props = defineProps<{ groups: G[]; add: (g: GroupRef) => Promise<boolean>; ready: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ remove: [group: G] }>()
const { t } = useI18n()

// This endpoint uses lowercase keys, the picker (api/groups) uppercase ones (inv §8.3).
const typeLabel = (name: string, domain?: string) =>
  name === 'All' ? t('Automatic') : !domain ? t('Manual') : t('Active Directory')

const columns = computed<ColumnDef<G>[]>(() => [
  { accessorKey: 'groupname', header: t('Group Name') },
  { id: 'addomain', header: t('Group Type'), accessorFn: (g) => typeLabel(g.groupname, g.addomain) },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])
const pickColumns = computed<ColumnDef<GroupRef>[]>(() => [
  { accessorKey: 'groupName', header: t('Group Name') },
  { id: 'adDomain', header: t('Group Type'), accessorFn: (g) => typeLabel(g.groupName, g.adDomain) },
])

const all = ref<GroupRef[]>([])
const loading = ref(false)
const state = ref<TableState>({ pageIndex: 0, pageSize: 5, sorting: [], globalFilter: '' })
watch(open, async (v) => {
  if (!v) return
  state.value = { pageIndex: 0, pageSize: 5, sorting: [], globalFilter: '' }
  loading.value = true
  try {
    const d = await listGroups()
    if (d.status == 1) all.value = d.groups ?? []
  } catch {
    /* network errors are surfaced by the shared client */
  } finally {
    loading.value = false
  }
})

async function pick(g: GroupRef) {
  if (await props.add(g)) open.value = false
}
</script>

<template>
  <SectionCard
    :title="t('Groups')"
    data-test="firewall-groups-card"
  >
    <template #actions>
      <Button
        data-test="firewall-assign-groups"
        :disabled="!ready"
        @click="open = true"
      >
        <Plus class="size-4" />{{ t('Assign Firewall to Groups') }}
      </Button>
    </template>
    <DataTable
      :columns="columns"
      :data="groups"
      mode="client"
      :row-key="(g: G) => `${g.groupname}|${g.addomain ?? ''}`"
      data-test="firewall-groups-table"
    >
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :data-test="`firewall-group-delete-${row.groupname}|${row.addomain ?? ''}`"
          :aria-label="t('Remove')"
          @click="emit('remove', row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
    <Dialog v-model:open="open">
      <DialogContent
        class="max-w-2xl"
        data-test="firewall-groups-dialog"
      >
        <DialogHeader>
          <DialogTitle>{{ t('Add Groups') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Add Groups') }}
          </DialogDescription>
        </DialogHeader>
        <DataTable
          v-model:state="state"
          :columns="pickColumns"
          :data="all"
          mode="client"
          :loading="loading"
          :page-size-options="[5, 10, 25]"
          :row-key="(g: GroupRef) => `${g.groupName}|${g.adDomain ?? ''}`"
          data-test="firewall-groupdlg-table"
          @row-click="pick"
        >
          <template #toolbar>
            <DataTableToolbar
              :model-value="state.globalFilter"
              data-test="firewall-groupdlg"
              @update:model-value="(v) => (state = { ...state, globalFilter: v, pageIndex: 0 })"
            />
          </template>
        </DataTable>
      </DialogContent>
    </Dialog>
  </SectionCard>
</template>
