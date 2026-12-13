<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import PageHeader from '@/components/app/PageHeader.vue'
import DataTable from '@/components/app/DataTable.vue'
import { Button } from '@/components/ui/button'
import { listOrgs, deleteOrg, type OrgDetails } from '@/api/orgs'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { usePageContext } from '@/composables/usePageContext'
import { refreshSessionOrgs } from './refreshSessionOrgs'
import { isHttpError } from '@/lib/httpError'

const TOAST = { duration: 2000 }

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const confirm = useConfirm()
const rows = ref<OrgDetails[]>([])
const loading = ref(true)

// Chat context (inv §4.8-D): domain and name only (no invite URL / watermark / recording settings).
usePageContext('page', () => ({
  view: 'list',
  summary: { count: rows.value.length, currentDomain: session.mainDomain },
  items: { kind: 'org', total: rows.value.length, sample: rows.value.map((o) => ({ domain: o.maindomain, name: o.orgname })) },
}))

const columns = computed<ColumnDef<OrgDetails>[]>(() => [
  { id: 'maindomain', accessorKey: 'maindomain', header: t('Domain') },
  { id: 'orgname', accessorKey: 'orgname', header: t('Organization Name') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])

async function load() {
  loading.value = true
  try {
    const r = await listOrgs()
    if (String(r.status) !== '1') {
      router.push('/Login')
      return
    }
    rows.value = r.orgs ?? []
  } catch (e) {
    console.error('listOrgs failed', e) // the api client raises the network dialog
  } finally {
    loading.value = false
  }
}

async function remove(row: OrgDetails) {
  const ok = await confirm({
    title: t('Are you sure you want to delete organization', { domain: row.maindomain }),
    description: t('Warning: All data including profiles, apps, and configuration data will be deleted!'),
    confirmText: t('OK'),
    destructive: true,
  })
  if (!ok) return
  let r
  try {
    r = await deleteOrg(row.maindomain)
  } catch (e) {
    console.error('deleteOrg failed', e)
    if (isHttpError(e)) toast.error(t('Error'), TOAST)
    return
  }
  if (String(r.status) === '1') {
    toast.success(t('Organization removed'), TOAST)
    await refreshSessionOrgs()
    await load()
  } else {
    toast.error(`${t('Error')} - ${r.message ?? ''}`, TOAST)
  }
}

onMounted(() => {
  useUiStore().setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Organizations'), to: '/Orgs' }])
  load()
})
</script>

<template>
  <div>
    <PageHeader :title="t('Organization List')">
      <template #actions>
        <Button
          data-test="orgs-add"
          @click="router.push('/Org/')"
        >
          <Plus class="size-4" />{{ t('Add Organization') }}
        </Button>
      </template>
    </PageHeader>
    <DataTable
      :columns="columns"
      :data="rows"
      mode="client"
      :loading="loading"
      :row-key="(r: OrgDetails) => r.maindomain"
      data-test="orgs-table"
    >
      <template #cell-actions="{ row }">
        <div class="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('Edit')"
            data-test="orgs-edit"
            @click.stop="router.push(`/Org/${encodeURIComponent(row.maindomain)}`)"
          >
            <Pencil class="size-4" />
          </Button>
          <Button
            v-if="row.maindomain !== session.mainDomain"
            variant="ghost"
            size="icon"
            class="text-destructive"
            :aria-label="t('Delete')"
            data-test="orgs-delete"
            @click.stop="remove(row)"
          >
            <Trash2 class="size-4" />
          </Button>
        </div>
      </template>
    </DataTable>
  </div>
</template>
