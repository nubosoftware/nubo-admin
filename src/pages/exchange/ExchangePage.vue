<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import axios from 'axios'
import { Loader2, Mail } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import EmptyState from '@/components/app/EmptyState.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import MultiSelect from '@/components/app/MultiSelect.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { deleteExchange, getExchange, saveExchange, type ExchangeGroupFilterMode } from '@/api/exchange'
import { groupParam, listGroups } from '@/api/groups'
import { useConfirm } from '@/composables/useConfirm'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { errText, replyError } from '@/lib/httpError'
import { isHostOnly, parseExchangeUrl } from './exchange'

const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

watchEffect(() => ui.setBreadcrumbs([{ title: session.productName, to: '/' }, { title: t('Exchange Setup'), to: '/EmailSetup' }]))

const enabled = ref(false)
/** What the server holds: DELETE is only sent (and confirmed) when something is configured (ruling §4.8-2). */
const configured = ref(false)
const server = ref('')
const port = ref('443')
const ssl = ref(false)
const mode = ref<ExchangeGroupFilterMode>('all')
const groups = ref<string[]>([])
const groupOptions = ref<{ value: string; label: string }[]>([])

const loadState = ref<'loading' | 'ok' | 'error'>('loading')
const gateError = ref<unknown>()
const saving = ref(false)
const submitted = ref(false)

const MODES = computed<{ value: ExchangeGroupFilterMode; label: string }[]>(() => [
  { value: 'all', label: t('All users') },
  { value: 'include', label: t('Only users in selected groups') },
  { value: 'exclude', label: t('All users except those in selected groups') },
])

let seq = 0
async function load() {
  const mine = ++seq
  loadState.value = 'loading'
  try {
    const d = await getExchange()
    if (mine !== seq) return
    gateError.value = undefined
    if (d.status == 1) {
      const u = parseExchangeUrl(d.serverUrl ?? '', d.port)
      server.value = u.host
      port.value = u.port
      ssl.value = d.sslType == '1'
      mode.value = d.groupFilterMode ?? 'all'
      groups.value = d.groupFilterGroups ?? []
      enabled.value = true
      configured.value = true
    } else if (d.status == 0) {
      server.value = ''
      port.value = '443'
      ssl.value = false
      mode.value = 'all'
      groups.value = []
      enabled.value = false
      configured.value = false
    } else {
      // The old page went to /Login here (ruling §4.2): show an error state instead.
      loadState.value = 'error'
      return
    }
    submitted.value = false
    loadState.value = 'ok'
  } catch (e) {
    if (mine !== seq) return
    const s = axios.isAxiosError(e) ? e.response?.status : undefined
    if (s === 403 || s === 404) gateError.value = e
    else loadState.value = 'error'
  }
}

async function loadGroups() {
  try {
    const d = await listGroups()
    if (d.status == 1)
      groupOptions.value = (d.groups ?? []).map((g) => ({
        value: groupParam(g.groupName, g.adDomain),
        label: g.adDomain ? `${g.groupName} (${g.adDomain})` : g.groupName,
      }))
  } catch {
    // Without `/groups r` the picker stays empty (old behaviour); saved values still show as raw chips.
  }
}

// Never call the enterprise API on a standard server.
watch(
  () => session.isEnterprise,
  (on) => {
    if (!on) return
    void loadGroups()
    void load()
  },
  { immediate: true },
)

const errors = computed(() => ({
  server: !server.value.trim() ? t('Required') : isHostOnly(server.value) ? '' : t('Enter the host name only; put the port in Port'),
  port: !port.value.trim() ? t('Required') : /^[0-9]{1,5}$/.test(port.value.trim()) ? '' : t('Port must be a number'),
  // Ruling §4.8-5: "include" with no group would mean nobody.
  groups: mode.value === 'include' && groups.value.length === 0 ? t('Select at least one group') : '',
}))
const shown = (k: keyof typeof errors.value) => (submitted.value && enabled.value ? errors.value[k] : '')

async function save() {
  if (saving.value || loadState.value !== 'ok') return
  if (enabled.value) {
    submitted.value = true
    if (Object.values(errors.value).some(Boolean)) return
    await run(async () => {
      const d = await saveExchange({
        serverUrl: server.value.trim(),
        port: port.value.trim(),
        sslType: ssl.value ? '1' : '0',
        groupFilterMode: mode.value,
        // "All users" keeps the hidden group list on the server, as the old page did (P9, GAP-B22).
        groupFilterGroups: [...groups.value],
      })
      if (d.status == 1) {
        configured.value = true
        submitted.value = false
        return true
      }
      toast.error(replyError(d, t), TOAST)
      return false
    })
    return
  }
  if (!configured.value) {
    // Nothing on the server to remove.
    toast.success(t('Saved'), TOAST)
    return
  }
  const yes = await confirm({
    title: t('Exchange Setup'),
    description: t('Remove Exchange settings from all users? Their devices receive the change.'),
    confirmText: t('Remove'),
    destructive: true,
  })
  if (!yes) return
  await run(async () => {
    const d = await deleteExchange()
    if (d.status == 1) {
      configured.value = false
      mode.value = 'all'
      groups.value = []
      return true
    }
    toast.error(replyError(d, t), TOAST)
    return false
  })
}

async function run(fn: () => Promise<boolean>) {
  saving.value = true
  try {
    if (await fn()) toast.success(t('Saved'), TOAST)
  } catch (e) {
    // Ruling §4.8-3: the server's message, also for an HTTP error.
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div data-test="exchange-page">
    <PageHeader :title="t('Exchange Setup')" />
    <EnterpriseGate
      require-enterprise
      :error="gateError"
      data-test="exchange-gate"
    >
      <EmptyState
        v-if="loadState === 'error'"
        :icon="Mail"
        :title="t('Could not load the Exchange settings')"
        data-test="exchange-error"
      >
        <template #action>
          <Button
            variant="outline"
            data-test="exchange-retry"
            @click="load"
          >
            {{ t('Retry') }}
          </Button>
        </template>
      </EmptyState>
      <div
        v-else-if="loadState === 'loading'"
        class="flex justify-center py-12"
        data-test="exchange-loading"
      >
        <Loader2 class="text-muted-foreground size-6 animate-spin" />
      </div>
      <SectionCard
        v-else
        :title="t('Exchange Setup')"
        data-test="exchange-card"
      >
        <form
          class="grid max-w-3xl gap-5"
          novalidate
          @submit.prevent="save"
        >
          <label class="flex items-center gap-3">
            <Switch
              v-model="enabled"
              data-test="exchange-enabled"
            />
            <span class="text-sm font-medium">{{ t('Set exchange information for all users') }}</span>
          </label>
          <div class="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <div class="grid gap-1.5">
              <Label for="exchange-server">{{ t('Server') }}</Label>
              <Input
                id="exchange-server"
                v-model="server"
                :disabled="!enabled"
                placeholder="mail.example.com"
                :aria-invalid="shown('server') ? true : undefined"
                data-test="exchange-server"
              />
              <p
                v-if="shown('server')"
                class="text-destructive text-sm"
                data-test="exchange-server-error"
              >
                {{ shown('server') }}
              </p>
            </div>
            <div class="grid gap-1.5">
              <Label for="exchange-port">{{ t('Port') }}</Label>
              <Input
                id="exchange-port"
                v-model="port"
                inputmode="numeric"
                :disabled="!enabled"
                :aria-invalid="shown('port') ? true : undefined"
                data-test="exchange-port"
              />
              <p
                v-if="shown('port')"
                class="text-destructive text-sm"
                data-test="exchange-port-error"
              >
                {{ shown('port') }}
              </p>
            </div>
          </div>
          <label class="flex items-center gap-3">
            <Switch
              v-model="ssl"
              :disabled="!enabled"
              data-test="exchange-ssl"
            />
            <span class="text-sm font-medium">{{ t('Secure SSL Only') }}</span>
          </label>

          <fieldset
            v-if="enabled"
            class="grid gap-2"
          >
            <legend class="mb-2 text-sm font-medium">
              {{ t('Apply Exchange to') }}
            </legend>
            <label
              v-for="m in MODES"
              :key="m.value"
              class="flex items-center gap-2 text-sm"
            >
              <input
                v-model="mode"
                type="radio"
                name="exchange-mode"
                :value="m.value"
                class="accent-primary size-4"
                :data-test="`exchange-mode-${m.value}`"
              >
              {{ m.label }}
            </label>
          </fieldset>

          <div
            v-if="enabled && mode !== 'all'"
            class="grid gap-1.5"
          >
            <Label>{{ t('Select groups') }}</Label>
            <MultiSelect
              v-model="groups"
              :options="groupOptions"
              :placeholder="t('Select groups')"
              :aria-label="t('Select groups')"
              data-test="exchange-groups"
            />
            <p
              v-if="shown('groups')"
              class="text-destructive text-sm"
              data-test="exchange-groups-error"
            >
              {{ shown('groups') }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              :disabled="saving"
              data-test="exchange-save"
            >
              <Loader2
                v-if="saving"
                class="size-4 animate-spin"
              />
              {{ t('Save') }}
            </Button>
            <span
              v-if="saving"
              class="text-muted-foreground text-sm"
              role="status"
              data-test="exchange-save-progress"
            >{{ enabled ? t('Checking the Exchange server…') : t('Saving…') }}</span>
          </div>
        </form>
      </SectionCard>
    </EnterpriseGate>
  </div>
</template>
