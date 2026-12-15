<script setup lang="ts">
import { computed } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Plus, Trash2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import PickProfilesDialog from '@/components/app/PickProfilesDialog.vue'
import type { FirewallDetails } from '@/api/firewalls'

type U = NonNullable<FirewallDetails['users']>[number]
const props = defineProps<{ users: U[]; assign: (emails: string[]) => Promise<boolean | void>; ready: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ remove: [email: string] }>()
const { t } = useI18n()

const exclude = computed(() => new Set(props.users.map((u) => u.email)))
const columns = computed<ColumnDef<U>[]>(() => [
  { id: 'lastname', header: t('Last Name'), accessorFn: (u) => u.user?.lastname ?? '' },
  { id: 'firstname', header: t('First Name'), accessorFn: (u) => u.user?.firstname ?? '' },
  { accessorKey: 'email', header: t('Email') },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])
</script>

<template>
  <SectionCard
    :title="t('Profiles')"
    data-test="firewall-profiles-card"
  >
    <template #actions>
      <Button
        data-test="firewall-assign-profiles"
        :disabled="!ready"
        @click="open = true"
      >
        <Plus class="size-4" />{{ t('Assign Firewall to Profiles') }}
      </Button>
    </template>
    <DataTable
      :columns="columns"
      :data="users"
      mode="client"
      :row-key="(u: U) => u.email"
      data-test="firewall-users-table"
    >
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :data-test="`firewall-user-delete-${row.email}`"
          :aria-label="t('Remove')"
          @click="emit('remove', row.email)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
    <PickProfilesDialog
      v-model:open="open"
      :title="t('Assign Firewall to Profiles')"
      :exclude="exclude"
      :assign="assign"
    />
  </SectionCard>
</template>
