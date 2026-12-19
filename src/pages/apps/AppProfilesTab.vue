<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Trash2, UserPlus } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import type { TableState } from '@/lib/tableQuery'
import { usePageContext } from '@/composables/usePageContext'

type P = { email: string; firstname?: string; lastname?: string }
const props = defineProps<{ profiles: P[]; canInstall: boolean; readOnly?: boolean }>()
const emit = defineEmits<{ assign: []; remove: [p: P] }>()
const { t } = useI18n()

// Chat context: profiles the app is installed for.
usePageContext('profiles', () => ({
  view: 'details',
  summary: { count: props.profiles.length, canInstall: props.canInstall },
  items: {
    kind: 'installedProfile',
    total: props.profiles.length,
    sample: props.profiles.map((p) => ({ email: p.email, firstName: p.firstname, lastName: p.lastname })),
  },
}))
const state = ref<TableState>({ pageIndex: 0, pageSize: 10, sorting: [], globalFilter: '' })
const columns = computed<ColumnDef<P>[]>(() => [
  { id: 'lastname', accessorKey: 'lastname', header: t('Last Name') },
  { id: 'firstname', accessorKey: 'firstname', header: t('First Name') },
  { id: 'email', accessorKey: 'email', header: t('Email') },
  { id: 'actions', header: t('Actions'), enableSorting: false },
])
</script>

<template>
  <SectionCard
    :title="t('Profiles')"
    data-test="app-card-profiles"
  >
    <template
      v-if="canInstall && !readOnly"
      #actions
    >
      <Button
        data-test="app-assign-profiles"
        @click="emit('assign')"
      >
        <UserPlus class="size-4" />{{ t('Assign Profiles to App') }}
      </Button>
    </template>
    <p
      v-if="readOnly"
      class="mb-3 text-sm text-muted-foreground"
      data-test="app-managed-note"
    >
      {{ t('Managed by App Builder — use the Deployments tab') }}
    </p>
    <DataTable
      v-model:state="state"
      :columns="columns"
      :data="profiles"
      mode="client"
      :row-key="(p: P) => p.email"
      data-test="app-profiles"
    >
      <template #cell-actions="{ row }">
        <Button
          v-if="canInstall && !readOnly"
          variant="ghost"
          size="icon"
          class="text-destructive"
          :aria-label="t('Delete')"
          data-test="app-profile-remove"
          @click.stop="emit('remove', row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
  </SectionCard>
</template>
