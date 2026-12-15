<script setup lang="ts">
import { computed } from 'vue'
import type { ColumnDef } from '@tanstack/vue-table'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DataTable from '@/components/app/DataTable.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import type { FirewallRule } from '@/api/firewalls'

defineProps<{ rules: FirewallRule[]; ready: boolean }>()
const emit = defineEmits<{ add: []; edit: [rule: FirewallRule]; remove: [rule: FirewallRule] }>()
const { t } = useI18n()

const columns = computed<ColumnDef<FirewallRule>[]>(() => [
  { accessorKey: 'destination', header: t('Destination') },
  { accessorKey: 'prot', header: t('Protocol') },
  { id: 'dport', header: t('Port'), accessorFn: (r) => (String(r.dport) === '0' ? t('All') : String(r.dport)) },
  { id: 'description', header: t('Description'), accessorFn: (r) => r.description ?? '' },
  { id: 'actions', header: t('Actions'), enableSorting: false, cell: () => '' },
])
</script>

<template>
  <SectionCard
    :title="t('Outbound Rules')"
    :description="t('Outbound traffic will only be allowed to the specified addresses and ports. All other traffic will be blocked.')"
    data-test="firewall-rules-card"
  >
    <template #actions>
      <Button
        data-test="firewall-rule-add"
        :disabled="!ready"
        @click="emit('add')"
      >
        <Plus class="size-4" />{{ t('Add Outbound Rule') }}
      </Button>
    </template>
    <p class="mb-3 text-sm text-muted-foreground">
      {{ t('Firewall rules control the kind of outbound traffic that is allowed from a remote session. All inbound traffic is not allowed.') }}
    </p>
    <DataTable
      :columns="columns"
      :data="rules"
      mode="client"
      :row-key="(r: FirewallRule) => String(r.rule_id)"
      data-test="firewall-rules-table"
    >
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :data-test="`firewall-rule-edit-${row.rule_id}`"
          :aria-label="t('Edit rule')"
          @click="emit('edit', row)"
        >
          <Pencil class="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          :data-test="`firewall-rule-delete-${row.rule_id}`"
          :aria-label="t('Remove rule')"
          @click="emit('remove', row)"
        >
          <Trash2 class="size-4" />
        </Button>
      </template>
    </DataTable>
  </SectionCard>
</template>
