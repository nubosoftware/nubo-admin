<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { CircleAlert } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import SectionCard from '@/components/app/SectionCard.vue'
import { getSettings, resetSettings, saveSettings, type MonitorSettingsForm } from '@/api/sessionMonitor'
import { useConfirm } from '@/composables/useConfirm'
import { usePageContext } from '@/composables/usePageContext'
import { errText } from '@/lib/httpError'
import { useSessionStore } from '@/stores/session'
import { fmtTime } from '@/lib/format'
import { DEFAULT_SETTINGS, isGateError, settingsForm } from './state'

// Settings (inv §1.3, ruling B6): two labelled instruction fields + the plugin's redaction switches; reset confirms.
const emit = defineEmits<{ 'gate-error': [e: unknown] }>()
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const canWrite = computed(() => session.checkPermission('/', 'w'))

const query = useQuery({
  queryKey: computed(() => ['sessionMonitor', 'settings', session.mainDomain]),
  queryFn: getSettings,
})
watch(
  () => query.error.value,
  (e) => {
    if (e && isGateError(e)) emit('gate-error', e)
  },
)
const errorText = computed(() => {
  const e = query.error.value
  return e && !isGateError(e) ? errText(e, t('Could not load settings')) : ''
})

const form = ref<MonitorSettingsForm>({ ...DEFAULT_SETTINGS })
const updatedAt = ref<string | null>(null)
watch(
  () => query.data.value,
  (d) => {
    if (!d) return
    form.value = settingsForm(d)
    updatedAt.value = d.updatedAt ?? null
  },
  { immediate: true },
)
const loaded = computed(() => !!query.data.value)

const saving = ref(false)
async function save() {
  if (!canWrite.value || !loaded.value || saving.value) return
  saving.value = true
  try {
    const r = await saveSettings(form.value)
    updatedAt.value = r?.updatedAt ?? new Date().toISOString()
    toast.success(t('Settings saved successfully'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not save settings')), TOAST)
  } finally {
    saving.value = false
  }
}

async function reset() {
  if (!canWrite.value || saving.value) return
  const yes = await confirm({
    title: t('Reset to Default'),
    description: t('Are you sure you want to reset all settings to default? This cannot be undone.'),
    confirmText: t('Reset to Default'),
    destructive: true,
  })
  if (!yes) return
  saving.value = true
  try {
    // `{success:false}` only means there was no stored row: the org is on the defaults either way.
    await resetSettings()
    form.value = { ...DEFAULT_SETTINGS }
    updatedAt.value = null
    toast.success(t('Settings reset to default values'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not reset settings')), TOAST)
  } finally {
    saving.value = false
  }
}

// Booleans only: the instruction texts are the admin's prompt and stay out of the chat.
usePageContext('settings', () =>
  errorText.value
    ? { view: 'error', tab: 'settings', error: errorText.value }
    : {
        view: 'settings',
        tab: 'settings',
        summary: {
          hasSecurityAnalystInstructions: !!form.value.securityAnalystCustomInstructions.trim(),
          hasFrameAnalyzerInstructions: !!form.value.frameAnalyzerCustomInstructions.trim(),
          // Not `…Secrets`: the context redacts keys matching /secret/ (lib/chatContext).
          redactSensitiveValues: form.value.filterSecrets,
          redactPersonalData: form.value.filterPIIs,
        },
      },
)
</script>

<template>
  <SectionCard
    :title="t('Session Monitor Settings')"
    data-test="sm-settings"
  >
    <Alert
      v-if="errorText"
      variant="destructive"
      role="alert"
      class="mb-3"
      data-test="sm-settings-error"
    >
      <CircleAlert />
      <AlertDescription class="flex flex-wrap items-center justify-between gap-2">
        <span>{{ errorText }}</span>
        <Button
          variant="outline"
          size="sm"
          data-test="sm-settings-retry"
          @click="query.refetch()"
        >
          {{ t('Retry') }}
        </Button>
      </AlertDescription>
    </Alert>
    <form
      class="max-w-3xl space-y-5 pb-4"
      novalidate
      @submit.prevent="save"
    >
      <div class="grid gap-1.5">
        <Label for="sm-settings-security">{{ t('Security Analyst Custom Instructions') }}</Label>
        <Textarea
          id="sm-settings-security"
          v-model="form.securityAnalystCustomInstructions"
          rows="8"
          data-test="sm-settings-security"
        />
        <p class="text-[12.5px] text-muted-foreground">
          {{ t('Additional instructions for the security analysis of sessions') }}
        </p>
      </div>
      <div class="grid gap-1.5">
        <Label for="sm-settings-frame">{{ t('Frame Analyzer Custom Instructions') }}</Label>
        <Textarea
          id="sm-settings-frame"
          v-model="form.frameAnalyzerCustomInstructions"
          rows="8"
          data-test="sm-settings-frame"
        />
        <p class="text-[12.5px] text-muted-foreground">
          {{ t('Additional instructions for the frame analysis component') }}
        </p>
      </div>

      <fieldset class="space-y-3 rounded-lg border p-4">
        <legend class="px-1 text-sm font-medium">
          {{ t('Privacy') }}
        </legend>
        <div>
          <label class="flex items-center gap-2 text-sm">
            <Switch
              v-model="form.filterSecrets"
              data-test="sm-settings-secrets"
            />
            {{ t('Redact secrets') }}
          </label>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ t('Mask passwords, keys and tokens before the analysis') }}
          </p>
        </div>
        <div>
          <label class="flex items-center gap-2 text-sm">
            <Switch
              v-model="form.filterPIIs"
              data-test="sm-settings-piis"
            />
            {{ t('Redact personal data') }}
          </label>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ t('Mask personal data such as names, e-mail addresses and phone numbers before the analysis') }}
          </p>
        </div>
      </fieldset>

      <p
        v-if="updatedAt"
        class="text-[12.5px] text-muted-foreground"
        data-test="sm-settings-updated"
      >
        {{ t('Last updated: {date}', { date: fmtTime(updatedAt) }) }}
      </p>

      <div class="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          class="text-destructive"
          :disabled="!canWrite || !loaded || saving"
          data-test="sm-settings-reset"
          @click="reset"
        >
          {{ t('Reset to Default') }}
        </Button>
        <Button
          type="submit"
          :disabled="!canWrite || !loaded || saving"
          data-test="sm-settings-save"
        >
          {{ t('Save Settings') }}
        </Button>
      </div>
    </form>
  </SectionCard>
</template>
