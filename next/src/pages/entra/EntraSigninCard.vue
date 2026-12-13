<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import SectionCard from '@/components/app/SectionCard.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { getEntraSignin, saveEntraSignin } from '@/api/entra'
import { errText, messageOr } from '@/lib/httpError'
import { GUID_RE } from './entraUtil'

/** Microsoft sign-in card (old Entra.vue second card): independent of the directory sync config and its load error. */
const { t } = useI18n()
const TOAST = { duration: 2000 }
const MAX = 10

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const enabled = ref(false)
const adminEnabled = ref(false)
// Default true until loaded: no warning flash (inv §1.3).
const adminLoginConfigured = ref(true)
const clientIdConfigured = ref(true)
const consentClientId = ref<string | null>(null)
const tenants = ref<string[]>([''])

const norm = (v: string) => String(v || '').trim().toLowerCase()
function rule(v: string): string {
  const s = norm(v)
  if (!s) return ''
  return GUID_RE.test(s) ? '' : t('Enter a valid tenant ID (GUID)')
}
/** Trimmed, lower-cased, non-empty ids as sent (the server dedupes). */
const ids = computed(() => tenants.value.map(norm).filter((s) => s))
const valid = computed(() => tenants.value.every((v) => !rule(v)))
const canSave = computed(() => !(enabled.value || adminEnabled.value) || ids.value.length > 0)
const consentLinks = computed(() => {
  const cid = consentClientId.value
  if (!cid) return []
  return [...new Set(ids.value.filter((s) => GUID_RE.test(s)))].map((tid) => ({
    tid,
    url: `https://login.microsoftonline.com/${tid}/adminconsent?client_id=${encodeURIComponent(cid)}`,
  }))
})

async function load() {
  loading.value = true
  try {
    const r = await getEntraSignin()
    if (Number(r.status) !== 1) {
      loadError.value = messageOr(r.message, t('Error'))
      return
    }
    enabled.value = !!r.enabled
    adminEnabled.value = !!r.adminEnabled
    adminLoginConfigured.value = r.adminLoginConfigured !== false
    let list = r.tenantIds ?? []
    if (list.length === 0 && r.suggestedTenantId) list = [r.suggestedTenantId]
    tenants.value = list.length ? [...list] : ['']
    clientIdConfigured.value = !!r.clientIdConfigured
    consentClientId.value = r.adminConsentClientId || null
  } catch (e) {
    loadError.value = errText(e, t('Error'))
  } finally {
    loading.value = false
  }
}

function addTenant() {
  if (tenants.value.length < MAX) tenants.value.push('')
}
function removeTenant(i: number) {
  tenants.value.splice(i, 1)
  if (tenants.value.length === 0) tenants.value.push('')
}

async function save() {
  if (loadError.value || !valid.value || !canSave.value || saving.value) return
  saving.value = true
  const list = ids.value
  try {
    const r = await saveEntraSignin({ enabled: enabled.value, adminEnabled: adminEnabled.value, tenantIds: list })
    if (Number(r.status) === 1) {
      tenants.value = list.length ? [...list] : ['']
      toast.success(t('Saved'), TOAST)
    } else {
      toast.error(messageOr(r.message, t('Error')), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <SectionCard
    :title="t('Microsoft sign-in')"
    data-test="entra-signin-card"
  >
    <div
      v-if="loading"
      class="flex justify-center py-6"
    >
      <Loader2 class="text-muted-foreground size-6 animate-spin" />
    </div>
    <Alert
      v-if="loadError"
      variant="destructive"
      data-test="entra-signin-load-error"
    >
      <AlertDescription>{{ loadError }}</AlertDescription>
    </Alert>
    <div
      v-if="!loading && !loadError"
      class="space-y-3"
    >
      <Alert
        v-if="!clientIdConfigured"
        class="border-warning/40 text-warning"
        data-test="entra-signin-notconfigured"
      >
        <AlertDescription class="text-current">
          {{ t('Microsoft sign-in is not configured on this Nubo server. Contact your Nubo administrator.') }}
        </AlertDescription>
      </Alert>
      <div>
        <label class="flex items-center gap-2 text-sm">
          <Switch
            v-model="enabled"
            data-test="entra-signin-enabled"
          />
          {{ t('Allow Microsoft sign-in in the Nubo apps') }}
        </label>
        <p class="text-muted-foreground mt-1 text-xs">
          {{ t('Users of your organization can activate the Nubo app by signing in with Microsoft. Only users already defined in Nubo can sign in.') }}
        </p>
      </div>
      <div>
        <label class="flex items-center gap-2 text-sm">
          <Switch
            v-model="adminEnabled"
            data-test="entra-signin-admin-enabled"
          />
          {{ t('Allow Microsoft sign-in to the admin portal') }}
        </label>
        <Alert
          v-if="!adminLoginConfigured"
          class="mt-2 border-warning/40 text-warning"
          data-test="entra-signin-admin-notconfigured"
        >
          <AlertDescription class="text-current">
            {{ t('Microsoft sign-in to the admin portal is not configured on this Nubo server. Contact your Nubo administrator.') }}
          </AlertDescription>
        </Alert>
        <p class="text-muted-foreground mt-1 text-xs">
          {{ t('Nubo administrators of your organization can sign in to the admin portal with Microsoft. Only users already defined as administrators in Nubo can sign in.') }}
        </p>
      </div>
      <form
        class="space-y-3"
        novalidate
        @submit.prevent="save"
      >
        <div
          v-for="(_, i) in tenants"
          :key="i"
          class="flex items-start gap-2"
        >
          <div class="max-w-md flex-1 space-y-1">
            <Input
              v-model="tenants[i]"
              :placeholder="t('Microsoft tenant ID')"
              :aria-label="t('Microsoft tenant ID')"
              :aria-invalid="rule(tenants[i] ?? '') ? true : undefined"
              :data-test="`entra-signin-tenant-${i}`"
            />
            <p
              v-if="rule(tenants[i] ?? '')"
              class="text-destructive text-sm"
              :data-test="`entra-signin-tenant-${i}-error`"
            >
              {{ rule(tenants[i] ?? '') }}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="t('Remove')"
            :data-test="`entra-signin-remove-${i}`"
            @click="removeTenant(i)"
          >
            <X class="size-4" />
          </Button>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          :disabled="tenants.length >= MAX"
          data-test="entra-signin-add"
          @click="addTenant"
        >
          {{ t('Add tenant ID') }}
        </Button>
        <div
          v-if="consentLinks.length"
          class="text-sm"
          data-test="entra-signin-consent-block"
        >
          {{ t('Before users can sign in, a Microsoft administrator of the tenant must grant consent:') }}
          <div
            v-for="l in consentLinks"
            :key="l.tid"
          >
            <a
              :href="l.url"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary underline-offset-4 hover:underline"
              data-test="entra-signin-consent"
            >{{ t('Grant admin consent') }}</a>
            <span class="text-muted-foreground ms-1 text-xs">({{ l.tid }})</span>
          </div>
        </div>
        <div>
          <Button
            type="submit"
            :disabled="!valid || !canSave || saving"
            data-test="entra-signin-save"
          >
            <Loader2
              v-if="saving"
              class="size-4 animate-spin"
            />
            {{ t('Save') }}
          </Button>
        </div>
      </form>
    </div>
  </SectionCard>
</template>
