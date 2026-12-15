<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect } from 'vue'
import axios from 'axios'
import { FolderTree, Loader2, Network, SearchX } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import EmptyState from '@/components/app/EmptyState.vue'
import EnterpriseGate from '@/components/app/EnterpriseGate.vue'
import PageHeader from '@/components/app/PageHeader.vue'
import PageTabs, { type PageTab } from '@/components/app/PageTabs.vue'
import SecretField from '@/components/app/SecretField.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import TreeSelect, { type TreeNode } from '@/components/app/TreeSelect.vue'
import { getLdapOUs, listLdapDomains, saveLdapDomain, saveLdapOUs, type LdapConnectionType, type LdapOU } from '@/api/ldap'
import { enc } from '@/api/util'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { baseDnFromDomain, buildOuTree, LDAP_PORTS, parseLdapUrl, sameDomain } from './ldap'
import { replyError } from '@/lib/httpError'

/** Route sentinel for "new domain" (kept for route compatibility, ruling §2.8-5). */
const CREATE = 'CREATELDAP'
const TOAST = { duration: 2000 }

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()

const param = computed(() => {
  const p = route.params.addomain
  return String((Array.isArray(p) ? p[0] : p) ?? '')
})
const createMode = computed(() => param.value === CREATE)

const TYPES = computed<{ value: LdapConnectionType; label: string }[]>(() => [
  { value: 'auto', label: t('Automatic') },
  { value: 'ldaps://', label: t('LDAP Over SSL') },
  { value: 'ldap://', label: t('LDAP') },
])

const blank = () => ({ domain: '', host: '', port: '389', type: 'auto' as LdapConnectionType, user: '', password: '', basedn: '' })
const form = reactive(blank())
const basednByHand = ref(false)
const duplicate = ref(false)
const submitted = ref(false)
const saving = ref(false)

type LoadState = 'loading' | 'ok' | 'notfound' | 'error'
const listState = ref<LoadState>('loading')
const gateError = ref<unknown>()

const tab = ref('setup')
const ousState = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
const ousMessage = ref('')
const ousList = ref<LdapOU[]>([])
const ouNodes = ref<TreeNode[]>([])
const ouSelected = ref<(string | number)[]>([])
const ousSaving = ref(false)

const ready = computed(() => createMode.value || listState.value === 'ok')
const tabs = computed<PageTab[]>(() => [
  { value: 'setup', label: t('Setup') },
  { value: 'ous', label: t('Organization Units') },
])

watchEffect(() =>
  ui.setBreadcrumbs([
    { title: session.productName, to: '/' },
    { title: t('LDAP'), to: '/LDAP' },
    createMode.value ? { title: t('Add LDAP Domain'), to: `/LDAP/${CREATE}` } : { title: param.value, to: `/LDAP/${enc(param.value)}` },
  ]),
)

// Create mode: Base DN follows the domain only until the admin edits Base DN by hand (the old page always overwrote it).
watch(
  () => form.domain,
  (d) => {
    duplicate.value = false
    if (createMode.value && !basednByHand.value) form.basedn = baseDnFromDomain(d.trim())
  },
)

function isAxiosStatus(e: unknown, ...codes: number[]) {
  const s = axios.isAxiosError(e) ? e.response?.status : undefined
  return s !== undefined && codes.includes(s)
}

let listSeq = 0
async function loadList() {
  const my = param.value
  const mine = ++listSeq
  // A reload of the shown domain (after Save) keeps the form on screen; the param watch resets to 'loading'.
  if (listState.value !== 'ok') listState.value = 'loading'
  try {
    const d = await listLdapDomains()
    if (mine !== listSeq || my !== param.value) return
    gateError.value = undefined
    const row = d.status == 1 ? (d.ldapDomains ?? []).find((r) => r.addomain === my) : undefined
    if (!row) {
      listState.value = 'notfound'
      return
    }
    const url = parseLdapUrl(row.connectionurl)
    Object.assign(form, {
      domain: row.addomain,
      host: url?.host ?? '',
      port: url?.port ?? '',
      type: url?.type ?? 'auto',
      user: row.username ?? '',
      // Never pre-fill the mask: the server rejects it (ruling §3.8-3).
      password: '',
      basedn: row.basedn ?? '',
    })
    submitted.value = false
    listState.value = 'ok'
  } catch (e) {
    if (mine !== listSeq || my !== param.value) return
    if (isAxiosStatus(e, 403, 404)) gateError.value = e
    else listState.value = 'error'
  }
}

let ouSeq = 0
async function loadOus() {
  const my = param.value
  const mine = ++ouSeq
  ousState.value = 'loading'
  ousMessage.value = ''
  try {
    // Live LDAP bind on the server: slow, independent of the Setup tab.
    const d = await getLdapOUs(my)
    if (mine !== ouSeq || my !== param.value) return
    if (d.status == 1) {
      ousList.value = d.ousList ?? []
      const tree = buildOuTree(ousList.value)
      ouNodes.value = tree.nodes
      ouSelected.value = tree.checked
      ousState.value = 'ok'
    } else {
      ousMessage.value = typeof d.message === 'string' ? d.message : ''
      ousState.value = 'error'
    }
  } catch {
    if (mine !== ouSeq || my !== param.value) return
    ousState.value = 'error'
  }
}

function load() {
  void loadList()
  void loadOus()
}

watch(
  [param, () => session.isEnterprise],
  ([, enterprise]) => {
    Object.assign(form, blank())
    basednByHand.value = false
    duplicate.value = false
    submitted.value = false
    gateError.value = undefined
    tab.value = 'setup'
    ousState.value = 'idle'
    ousList.value = []
    ouNodes.value = []
    ouSelected.value = []
    listState.value = 'loading'
    // Never call the enterprise API on a standard server; create mode loads nothing until Save.
    if (enterprise && !createMode.value && param.value) load()
  },
  { immediate: true },
)

// Under Automatic the Port field shows empty with an "Automatic" placeholder, not the last number (GAP-B20); the
// stored form.port is still what is sent.
const portLocked = computed(() => form.type === 'auto')
function onType(e: Event) {
  const v = (e.target as HTMLSelectElement).value as LdapConnectionType
  form.type = v
  // Ruling §3.8-2: port disabled under auto; 636 for LDAPS, 389 for LDAP.
  if (v !== 'auto') form.port = LDAP_PORTS[v]
}

const errors = computed(() => {
  const req = (v: string) => (v.trim() ? '' : t('Required'))
  return {
    domain: req(form.domain) || (duplicate.value ? t('This LDAP domain already exists') : ''),
    host: req(form.host),
    port: portLocked.value ? '' : req(form.port) || (/^[0-9]{1,5}$/.test(form.port.trim()) ? '' : t('Port must be a number')),
    user: req(form.user),
    password: form.password ? '' : t('Password is required'),
    basedn: req(form.basedn),
  }
})
const shown = (k: keyof typeof errors.value) => (submitted.value || (k === 'domain' && duplicate.value) ? errors.value[k] : '')

async function save() {
  if (saving.value || !ready.value) return
  submitted.value = true
  if (Object.values(errors.value).some(Boolean)) return
  const domain = form.domain.trim()
  const creating = createMode.value
  saving.value = true
  try {
    if (creating) {
      // The server silently overwrites an existing domain: refuse it here (ruling §3.8-8).
      const l = await listLdapDomains()
      if (l.status == 1 && (l.ldapDomains ?? []).some((r) => sameDomain(r.addomain, domain))) {
        duplicate.value = true
        return
      }
    }
    const d = await saveLdapDomain(domain, {
      host: form.host.trim(),
      user: form.user.trim(),
      password: form.password,
      port: form.port.trim() || LDAP_PORTS['ldap://'],
      baseDN: form.basedn.trim(),
      // Ruling §3.8-1: the selected Connection Type is what is sent.
      SSL: form.type,
    })
    if (d.status == 1) {
      toast.success(t('Saved'), TOAST)
      submitted.value = false
      if (creating) void router.replace(`/LDAP/${enc(domain)}`)
      else load()
    } else toast.error(replyError(d, t), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    saving.value = false
  }
}

async function saveOus() {
  const picked = new Set(ouSelected.value.map(String))
  const orgUnits = ousList.value.filter((o) => picked.has(o.key)).map((o) => o.key)
  if (!orgUnits.length || ousSaving.value) return
  ousSaving.value = true
  try {
    const d = await saveLdapOUs(param.value, orgUnits)
    if (d.status == 1) toast.success(t('Saved. Synchronization started in the background.'), TOAST)
    else toast.error(replyError(d, t), TOAST)
  } catch {
    toast.error(t('Error'), TOAST)
  } finally {
    ousSaving.value = false
  }
}

const title = computed(() => (createMode.value ? t('Add LDAP Domain') : `${t('LDAP Domain')}: ${param.value}`))
</script>

<template>
  <div data-test="ldap-domain-page">
    <PageHeader
      :title="title"
      data-test="ldap-domain-title"
    />
    <EnterpriseGate
      require-enterprise
      :error="gateError"
      data-test="ldap-domain-gate"
    >
      <EmptyState
        v-if="!createMode && listState === 'error'"
        :icon="Network"
        :title="t('Could not load the LDAP domain')"
        data-test="ldap-domain-error"
      >
        <template #action>
          <Button
            variant="outline"
            data-test="ldap-domain-retry"
            @click="load"
          >
            {{ t('Retry') }}
          </Button>
        </template>
      </EmptyState>
      <EmptyState
        v-else-if="!createMode && listState === 'notfound'"
        :icon="SearchX"
        :title="t('LDAP domain not found')"
        data-test="ldap-domain-notfound"
      >
        <template #action>
          <Button
            variant="outline"
            @click="router.push('/LDAP')"
          >
            {{ t('LDAP Domains') }}
          </Button>
        </template>
      </EmptyState>
      <div
        v-else-if="!ready"
        class="flex justify-center py-12"
        data-test="ldap-domain-loading"
      >
        <Loader2 class="text-muted-foreground size-6 animate-spin" />
      </div>
      <div
        v-else
        class="space-y-4"
      >
        <PageTabs
          v-if="!createMode"
          v-model="tab"
          :tabs="tabs"
          data-test="ldap-domain-tab"
          class="border-b"
        />

        <SectionCard
          v-if="tab === 'setup'"
          :title="t('Setup')"
          data-test="ldap-domain-setup"
        >
          <form
            class="grid max-w-3xl gap-4 sm:grid-cols-2"
            novalidate
            @submit.prevent="save"
          >
            <div class="grid gap-1.5 sm:col-span-2">
              <Label for="ldap-domain-domain">{{ t('LDAP Domain') }}</Label>
              <Input
                id="ldap-domain-domain"
                v-model="form.domain"
                :readonly="!createMode"
                :aria-invalid="shown('domain') ? true : undefined"
                data-test="ldap-domain-domain"
              />
              <p
                v-if="shown('domain')"
                class="text-destructive text-sm"
                data-test="ldap-domain-domain-error"
              >
                {{ shown('domain') }}
              </p>
            </div>
            <div class="grid gap-1.5">
              <Label for="ldap-domain-host">{{ t('Host') }}</Label>
              <Input
                id="ldap-domain-host"
                v-model="form.host"
                :aria-invalid="shown('host') ? true : undefined"
                data-test="ldap-domain-host"
              />
              <p
                v-if="shown('host')"
                class="text-destructive text-sm"
                data-test="ldap-domain-host-error"
              >
                {{ shown('host') }}
              </p>
            </div>
            <div class="grid gap-1.5">
              <Label for="ldap-domain-port">{{ t('Port') }}</Label>
              <Input
                id="ldap-domain-port"
                :model-value="portLocked ? '' : form.port"
                inputmode="numeric"
                :placeholder="portLocked ? t('Automatic') : undefined"
                :disabled="portLocked"
                :aria-invalid="shown('port') ? true : undefined"
                data-test="ldap-domain-port"
                @update:model-value="(v) => { if (!portLocked) form.port = String(v) }"
              />
              <p
                v-if="shown('port')"
                class="text-destructive text-sm"
                data-test="ldap-domain-port-error"
              >
                {{ shown('port') }}
              </p>
            </div>
            <div class="grid gap-1.5 sm:col-span-2">
              <Label for="ldap-domain-type">{{ t('Connection Type') }}</Label>
              <select
                id="ldap-domain-type"
                :value="form.type"
                class="border-input bg-background h-9 rounded-md border px-3 text-sm sm:max-w-xs"
                data-test="ldap-domain-type"
                @change="onType"
              >
                <option
                  v-for="o in TYPES"
                  :key="o.value"
                  :value="o.value"
                >
                  {{ o.label }}
                </option>
              </select>
            </div>
            <div class="grid gap-1.5">
              <Label for="ldap-domain-user">{{ t('User Name') }}</Label>
              <Input
                id="ldap-domain-user"
                v-model="form.user"
                autocomplete="off"
                :aria-invalid="shown('user') ? true : undefined"
                data-test="ldap-domain-user"
              />
              <p
                v-if="shown('user')"
                class="text-destructive text-sm"
                data-test="ldap-domain-user-error"
              >
                {{ shown('user') }}
              </p>
            </div>
            <SecretField
              v-model="form.password"
              :label="t('Password')"
              :placeholder="createMode ? '' : t('Re-enter the password to save')"
              :error="shown('password') || undefined"
              data-test="ldap-domain-password"
            />
            <div class="grid gap-1.5 sm:col-span-2">
              <Label for="ldap-domain-basedn">{{ t('Base DN') }}</Label>
              <Input
                id="ldap-domain-basedn"
                v-model="form.basedn"
                :aria-invalid="shown('basedn') ? true : undefined"
                data-test="ldap-domain-basedn"
                @input="basednByHand = true"
              />
              <p
                v-if="shown('basedn')"
                class="text-destructive text-sm"
                data-test="ldap-domain-basedn-error"
              >
                {{ shown('basedn') }}
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button
                type="submit"
                :disabled="saving || !ready"
                data-test="ldap-domain-save"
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
                data-test="ldap-domain-save-progress"
              >{{ t('Connecting to the LDAP server…') }} {{ t('This can take up to a minute') }}</span>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          v-else
          :title="t('Organization Units')"
          :description="t('Selected units are synchronized in the background after saving.')"
          data-test="ldap-domain-ous"
        >
          <div
            v-if="ousState === 'loading' || ousState === 'idle'"
            class="text-muted-foreground flex items-center gap-2 py-6 text-sm"
            data-test="ldap-domain-ous-loading"
          >
            <Loader2 class="size-4 animate-spin" />{{ t('Loading organization units…') }} {{ t('This can take up to a minute') }}
          </div>
          <EmptyState
            v-else-if="ousState === 'error'"
            :icon="FolderTree"
            :title="t('Could not load the organization units')"
            :description="ousMessage || undefined"
            data-test="ldap-domain-ous-error"
          >
            <template #action>
              <Button
                variant="outline"
                data-test="ldap-domain-ous-retry"
                @click="loadOus"
              >
                {{ t('Retry') }}
              </Button>
            </template>
          </EmptyState>
          <EmptyState
            v-else-if="!ouNodes.length"
            :icon="FolderTree"
            :title="t('No organization units')"
            data-test="ldap-domain-ous-empty"
          />
          <div
            v-else
            class="space-y-4"
          >
            <TreeSelect
              v-model="ouSelected"
              :nodes="ouNodes"
              :aria-label="t('Organization Units')"
              data-test="ldap-domain-ous-tree"
            />
            <Button
              :disabled="ousSaving || ouSelected.length === 0"
              data-test="ldap-domain-ous-save"
              @click="saveOus"
            >
              <Loader2
                v-if="ousSaving"
                class="size-4 animate-spin"
              />
              {{ t('Save OUs') }}
            </Button>
          </div>
        </SectionCard>
      </div>
    </EnterpriseGate>
  </div>
</template>
