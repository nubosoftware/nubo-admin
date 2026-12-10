<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Combobox from '@/components/app/Combobox.vue'
import type { FirewallRule } from '@/api/firewalls'
import { normalizePort, PORT_PRESETS, PROTOCOLS, validateDestination, validatePort } from './rules'

const props = defineProps<{
  /** The rule being edited; `null` for a new one. */
  rule: FirewallRule | null
  /** Runs the save; resolving `true` closes the dialog, `false` keeps it (and its input) open. */
  save: (rule: FirewallRule) => Promise<boolean>
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()

const destination = ref('')
const prot = ref<string>('tcp')
const port = ref('')
const description = ref('')
const submitted = ref(false)
const busy = ref(false)

// Every open loads (edit) or clears (add) all fields: nothing stale, description included (ruling §8.7-3).
watch(open, (v) => {
  if (!v) return
  const r = props.rule
  destination.value = r?.destination ?? ''
  prot.value = r?.prot ?? 'tcp'
  port.value = r ? (String(r.dport) === '0' ? 'All' : String(r.dport)) : ''
  description.value = r?.description ?? ''
  submitted.value = false
})

const isIcmp = computed(() => prot.value === 'icmp')
const destError = computed(() => (submitted.value ? validateDestination(destination.value) : null))
const portError = computed(() => (submitted.value && !isIcmp.value ? validatePort(port.value) : null))

async function onSave() {
  submitted.value = true
  if (validateDestination(destination.value) || (!isIcmp.value && validatePort(port.value)) || busy.value) return
  busy.value = true
  const rule: FirewallRule = {
    ...(props.rule?.rule_id !== undefined ? { rule_id: props.rule.rule_id } : {}),
    destination: destination.value.trim(),
    prot: prot.value,
    dport: isIcmp.value ? '0' : normalizePort(port.value),
    description: description.value,
  }
  try {
    if (await props.save(rule)) open.value = false
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-w-xl"
      data-test="firewall-rule-dialog"
    >
      <DialogHeader>
        <DialogTitle>{{ rule ? t('Edit rule') : t('Add Outbound Rule') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ rule ? t('Edit rule') : t('Add Outbound Rule') }}
        </DialogDescription>
      </DialogHeader>
      <form
        class="grid gap-4"
        novalidate
        @submit.prevent="onSave"
      >
        <div class="grid gap-1.5">
          <Label for="fw-rule-dest">{{ t('Destination (IP Address or CIDR)') }}</Label>
          <Input
            id="fw-rule-dest"
            v-model="destination"
            data-test="firewall-rule-destination"
            :aria-invalid="destError ? true : undefined"
          />
          <p
            v-if="destError"
            class="text-destructive text-sm"
            data-test="firewall-rule-destination-error"
          >
            {{ t(destError) }}
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="grid gap-1.5">
            <Label for="fw-rule-prot">{{ t('Protocol') }}</Label>
            <select
              id="fw-rule-prot"
              v-model="prot"
              data-test="firewall-rule-prot"
              class="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option
                v-for="p in PROTOCOLS"
                :key="p"
                :value="p"
              >
                {{ p }}
              </option>
            </select>
          </div>
          <div
            v-if="!isIcmp"
            class="grid gap-1.5"
          >
            <Label>{{ t('Port') }}</Label>
            <Combobox
              v-model="port"
              :items="PORT_PRESETS"
              data-test="firewall-rule-port"
            />
            <p
              v-if="portError"
              class="text-destructive text-sm"
              data-test="firewall-rule-port-error"
            >
              {{ t(portError) }}
            </p>
          </div>
        </div>
        <div class="grid gap-1.5">
          <Label for="fw-rule-desc">{{ t('Description') }}</Label>
          <Input
            id="fw-rule-desc"
            v-model="description"
            data-test="firewall-rule-description"
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            data-test="firewall-rule-cancel"
            @click="open = false"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="busy"
            data-test="firewall-rule-save"
          >
            {{ t('Save') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
