<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, Loader2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import CopyField from '@/components/app/CopyField.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { api } from '@/api/client'
import { ENTRA_SSO_CA_URL, getEntraSso, setEntraSso, type EntraSsoReply } from '@/api/entra'
import { downloadBlob } from '@/lib/download'
import EntraConfirm from './EntraConfirm.vue'
import { errText } from './entraUtil'

/** Microsoft 365 SSO (certificate) card (old EntraSsoCard.vue): independent of the directory sync load. */
const { t } = useI18n()
const TOAST = { duration: 2000 }
const CA_FALLBACK = 'nubo-ca.cer'

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const offDialog = ref(false)
const downloading = ref(false)
const enabled = ref(false)
const crlUrl = ref('')
const caAvailable = ref(false)
const counts = ref({ active: 0, revoked: 0 })
const missingApps = ref<string[]>([])

function apply(r: EntraSsoReply) {
  enabled.value = !!r.enabled
  crlUrl.value = r.crlUrl || ''
  caAvailable.value = !!r.caAvailable
  counts.value = { active: r.counts?.active || 0, revoked: r.counts?.revoked || 0 }
  missingApps.value = Array.isArray(r.missingApps) ? r.missingApps : []
}

async function load() {
  loading.value = true
  try {
    const r = await getEntraSso()
    if (Number(r.status) !== 1) {
      loadError.value = r.message || t('Error')
      return
    }
    loadError.value = ''
    apply(r)
  } catch (e) {
    loadError.value = errText(e, t('Error'))
  } finally {
    loading.value = false
  }
}

/** On applies immediately; off revokes every certificate, so it asks first (the switch shows off meanwhile, as old). */
function toggle(v: boolean) {
  enabled.value = v
  if (!v) {
    offDialog.value = true
    return
  }
  void save(true)
}
function cancelOff() {
  offDialog.value = false
  enabled.value = true
}
function confirmOff() {
  offDialog.value = false
  void save(false)
}

async function save(value: boolean) {
  saving.value = true
  enabled.value = value
  try {
    const r = await setEntraSso(value)
    if (Number(r.status) === 1) {
      apply(r)
      toast.success(t('Saved'), TOAST)
    } else {
      toast.error(r.message || t('Error'), TOAST)
      await load()
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
    await load()
  } finally {
    saving.value = false
  }
}

/** Needs the admin's auth header: fetched as a blob, saved under the server's file name (ruling §1.8-9). */
async function downloadCa() {
  downloading.value = true
  try {
    await downloadBlob(await api.getBlob(ENTRA_SSO_CA_URL), CA_FALLBACK)
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    downloading.value = false
  }
}

onMounted(load)
</script>

<template>
  <SectionCard
    :title="t('Microsoft 365 sign-in inside sessions (certificate)')"
    data-test="entra-sso-card"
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
      data-test="entra-sso-load-error"
    >
      <AlertDescription>{{ loadError }}</AlertDescription>
    </Alert>
    <div
      v-if="!loading && !loadError"
      class="space-y-3"
    >
      <div>
        <label class="flex items-center gap-2 text-sm">
          <Switch
            :model-value="enabled"
            :disabled="saving"
            data-test="entra-sso-enabled"
            @update:model-value="toggle"
          />
          {{ t('Allow single sign-on to Microsoft 365 inside sessions') }}
          <Loader2
            v-if="saving"
            class="text-muted-foreground size-4 animate-spin"
          />
        </label>
        <p class="text-muted-foreground mt-1 text-xs">
          {{ t('Requires Microsoft Entra ID P1 (Microsoft 365 Business Premium, E3 or E5) with Conditional Access. Not supported with Security Defaults.') }}
        </p>
      </div>

      <Alert
        v-if="missingApps.length"
        class="border-warning/40 text-warning"
        data-test="entra-sso-missing-apps"
      >
        <AlertDescription class="text-current">
          <span>
            {{ t("These apps are missing from the organization's apps, so single sign-on will not work in them:") }}
            <b data-test="entra-sso-missing-list">{{ missingApps.join(', ') }}</b>
          </span>
        </AlertDescription>
      </Alert>

      <Button
        size="sm"
        variant="outline"
        :disabled="!caAvailable || downloading"
        data-test="entra-sso-download"
        @click="downloadCa"
      >
        <Loader2
          v-if="downloading"
          class="size-4 animate-spin"
        />
        <Download
          v-else
          class="size-4"
        />
        {{ t('Download CA certificate (.cer)') }}
      </Button>

      <CopyField
        class="max-w-xl"
        :value="crlUrl"
        :label="t('CRL URL')"
        data-test="entra-sso-crl"
        copy-data-test="entra-sso-crl-copy"
      />

      <div>
        <div class="mb-1 text-sm font-medium">
          {{ t('Set up your Microsoft tenant') }}
        </div>
        <ol
          class="list-decimal space-y-1 ps-5 text-sm"
          data-test="entra-sso-steps"
        >
          <li>{{ t('Upload the CA certificate to Entra "Certificate authorities" and set the CRL URL above.') }}</li>
          <li>{{ t('Enable Certificate-based authentication for the Nubo users group, with protection level Multi-factor and username binding PrincipalName to userPrincipalName.') }}</li>
          <li>{{ t('Add a Certificate issuer scoping policy for the Nubo CA, scoped to the Nubo users group.') }}</li>
          <li>{{ t('Conditional Access must be used, not Security Defaults.') }}</li>
        </ol>
      </div>

      <div
        class="text-muted-foreground text-xs"
        data-test="entra-sso-counts"
      >
        {{ t('Active certificates') }}: <b data-test="entra-sso-active">{{ counts.active }}</b>,
        {{ t('Revoked certificates') }}: <b data-test="entra-sso-revoked">{{ counts.revoked }}</b>
      </div>
    </div>

    <EntraConfirm
      :open="offDialog"
      :title="t('Turn off single sign-on?')"
      :ok-text="t('Turn off')"
      persistent
      ok-test="entra-sso-off-ok"
      cancel-test="entra-sso-off-cancel"
      text-test="entra-sso-off-text"
      @ok="confirmOff"
      @cancel="cancelOff"
    >
      {{ t("Turn off Microsoft 365 sign-in inside sessions? All certificates issued to this organization's users are revoked. Users stay signed in to Microsoft apps until their Microsoft sessions expire.") }}
    </EntraConfirm>
  </SectionCard>
</template>
