<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import { listAdmins, removeAdmin } from '@/api/admins'
import type { ProfileRow } from '@/api/profiles'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { isHttpError } from '@/lib/httpError'
import type { TableState } from '@/lib/tableQuery'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'

const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()

const admins = ref<ProfileRow[]>([])
const loading = ref(true)
const dialogOpen = ref(false)
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Administrators'), to: '/Admins' }]))

const columns = computed<ColumnDef<ProfileRow>[]>(() => [
  { accessorKey: 'lastName', header: t('Last Name') },
  { accessorKey: 'firstName', header: t('First Name') },
  { accessorKey: 'email', header: t('Email') },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])

async function load() {
  loading.value = true
  try {
    const d = await listAdmins()
    if (d.status == 1) admins.value = d.profiles
    else router.push('/Login')
  } catch {
    /* network errors are surfaced by the shared client */
  } finally {
    loading.value = false
  }
}
onMounted(load)

const edit = (email: string) => router.push(`/Admin/${encodeURIComponent(email)}`)

async function remove(email: string) {
  const yes = await confirm({
    title: t('Remove administrator {email}?', { email }),
    confirmText: t('Remove'),
    destructive: true,
  })
  if (!yes) return
  let d: Awaited<ReturnType<typeof removeAdmin>>
  try {
    d = await removeAdmin(email)
  } catch (e) {
    // No-response failures raise the shared network dialog; HTTP 403/500 get "Error".
    if (isHttpError(e)) toast.error(t('Error'), { duration: 2000 })
    return
  }
  // labil2's DELETE can remove the admin yet answer status 0 (docs/components/management.md), so always re-read the
  // list and judge by it: the server message only shows when the admin is really still listed.
  await load()
  const stillListed = admins.value.some((a) => a.email === email)
  if (d.status == 1 || !stillListed) toast.success(t('Admin removed'), { duration: 2000 })
  else toast.error(d.message ? String(d.message) : t('Error'), { duration: 2000 })
}
</script>

<template>
  <div data-test="admins-page">
    <PageHeader :title="t('Admin List')">
      <template #actions>
        <Button
          data-test="admins-add"
          @click="dialogOpen = true"
        >
          <Plus class="size-4" />{{ t('Add Administrators') }}
        </Button>
      </template>
    </PageHeader>
    <DataTable
      v-model:state="state"
      :columns="columns"
      :data="admins"
      mode="client"
      :loading="loading"
      :row-key="(p: ProfileRow) => p.email"
      data-test="admins-table"
    >
      <template #cell-actions="{ row }">
        <div
          v-if="row.email !== session.email"
          class="flex gap-1"
        >
          <Button
            variant="ghost"
            size="icon"
            data-test="admins-edit"
            :aria-label="t('Edit')"
            @click.stop="edit(row.email)"
          >
            <Pencil class="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            data-test="admins-remove"
            :aria-label="t('Remove')"
            @click.stop="remove(row.email)"
          >
            <Trash2 class="size-4" />
          </Button>
        </div>
      </template>
    </DataTable>
    <PickProfilesDialog
      v-model:open="dialogOpen"
      :title="t('Add Administrators')"
      admin-filter="N"
      mode="navigate"
      @navigate="edit"
    />
  </div>
</template>
