<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { ColumnDef } from '@tanstack/vue-table'
import { RefreshCw, Trash2 } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import AppIcon from '@/components/app/AppIcon.vue'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { useConfirm } from '@/composables/useConfirm'
import { deleteAppFromProfile, reinstallApp } from '@/api/apps'
import type { ProfileDetails } from '@/api/profiles'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import type { TableState } from '@/lib/tableQuery'

type App = NonNullable<ProfileDetails['apps']>[number]
const props = defineProps<{ email: string; apps: App[] }>()
const emit = defineEmits<{ reload: [] }>()
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const canInstall = computed(() => session.checkPermission('/apps', 'i'))

// Chat context: app count + the first 3 apps.
usePageContext('apps', () => ({
  view: 'details',
  summary: { appCount: props.apps.length, canInstall: canInstall.value },
  items: {
    kind: 'app',
    total: props.apps.length,
    sample: props.apps.slice(0, 3).map((a) => ({ name: a.appName, packageName: a.packageName })),
  },
}))
const TOAST = { duration: 2000 }
const isPrivate = (a: App) => a.privateApp === true || Number(a.privateApp) === 1

const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [{ id: 'appName', desc: false }], globalFilter: '' })
const columns = computed<ColumnDef<App>[]>(() => [
  {
    id: 'icon',
    header: t('Icon'),
    enableSorting: false,
    cell: (c) => h(AppIcon, { src: c.row.original.imageUrl, size: 40 }),
  },
  { id: 'appName', accessorKey: 'appName', header: t('Name') },
  { id: 'packageName', accessorKey: 'packageName', header: t('Package') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])

async function reinstall(a: App) {
  try {
    const r = await reinstallApp(a.packageName, props.email, isPrivate(a))
    if (Number(r.status) === 1) toast.success(t('App re-installed'), TOAST)
    else toast.error(t('Error'), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  }
}

async function remove(a: App) {
  const yes = await confirm({
    title: t('Are you sure you want to delete', { deleteAppName: a.appName }),
    confirmText: t('OK'),
    destructive: true,
  })
  if (!yes) return
  try {
    const r = await deleteAppFromProfile(a.packageName, props.email)
    if (Number(r.status) === 1) {
      toast.success(t('App deleted'), TOAST)
      emit('reload')
    } else {
      toast.error(t('Error'), TOAST)
    }
  } catch {
    toast.error(t('Error'), TOAST)
  }
}
</script>

<template>
  <SectionCard
    :title="t('App List')"
    data-test="apps-card"
  >
    <DataTable
      v-model:state="state"
      :columns="columns"
      :data="apps"
      mode="client"
      :row-key="(a) => a.packageName"
      data-test="apps-table"
    >
      <template #cell-actions="{ row }">
        <div
          v-if="canInstall"
          class="flex gap-1"
        >
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('Reinstall')"
            data-test="apps-reinstall"
            @click.stop="reinstall(row)"
          >
            <RefreshCw class="size-4" />
          </Button>
          <Button
            v-if="isPrivate(row)"
            variant="ghost"
            size="icon"
            class="text-destructive"
            :aria-label="t('Delete')"
            data-test="apps-delete"
            @click.stop="remove(row)"
          >
            <Trash2 class="size-4" />
          </Button>
        </div>
      </template>
    </DataTable>
  </SectionCard>
</template>
