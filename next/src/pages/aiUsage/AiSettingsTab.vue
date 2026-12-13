<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { Brain, CircleCheck, Info, RotateCcw, Save, ShieldCheck, ShieldOff, Snowflake, TriangleAlert } from 'lucide-vue-next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import PluginGate from '@/components/app/PluginGate.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import {
  AI_SETTINGS_DEFAULTS,
  getAiSettings,
  saveAiSettings,
  type AiMonitorSettings,
  type AiMonitorSettingsForm,
} from '@/api/aiUsage'
import { usePageContext } from '@/composables/usePageContext'
import { useConfirm } from '@/composables/useConfirm'
import { errText, httpStatus } from '@/lib/httpError'
import { useSessionStore } from '@/stores/session'
import { isTrue, replyText } from './AiRegistryRules'

// AI Monitor Settings tab (inv §3F). Sends exactly the three fields (3.8-15); writes need `/ w` (3.8-2); reset asks
// with the confirm dialog, then saves the defaults. The instructions go into the plugin's LLM prompt: capped at 4000.
const { t } = useI18n()
const session = useSessionStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }
const MAX = 4000
const canWrite = computed(() => session.checkPermission('/', 'w'))

const form = ref<AiMonitorSettingsForm>({ ...AI_SETTINGS_DEFAULTS })
const saving = ref(false)
const queryClient = useQueryClient()
const KEY = computed(() => ['aiUsage', 'settings', session.mainDomain])

const query = useQuery({
  queryKey: KEY,
  queryFn: getAiSettings,
  // PluginGate contract: the error goes to the gate below, so the query never runs without the plugin.
  enabled: computed(() => session.activePlugins.includes('session-monitor')),
})
/** The GET has no `status`; missing values are the server's defaults (on, on, none). */
function toForm(d: AiMonitorSettings | undefined): AiMonitorSettingsForm {
  return {
    aiMonitoringEnabled: d?.aiMonitoringEnabled == null ? true : isTrue(d.aiMonitoringEnabled),
    dynamicServiceLearning: d?.dynamicServiceLearning == null ? true : isTrue(d.dynamicServiceLearning),
    aiAnalysisCustomInstructions: String(d?.aiAnalysisCustomInstructions ?? ''),
  }
}
// Every (re)load replaces the form with the server's values.
watch(
  () => query.data.value,
  (d) => {
    if (d !== undefined) form.value = toForm(d)
  },
  { immediate: true },
)
const loaded = computed(() => query.data.value !== undefined && !query.error.value)
const loading = computed(() => query.isPending.value)
/** A plugin 403 or core 404 on load → the PluginGate's EmptyState (as the findings tabs). */
const gateError = computed(() => {
  const s = httpStatus(query.error.value)
  return s === 403 || s === 404 ? query.error.value : undefined
})
const loadError = computed(() =>
  query.error.value && !gateError.value ? errText(query.error.value, t('Could not load settings')) : '',
)
function load() {
  void query.refetch()
}

async function put(values: AiMonitorSettingsForm, okText: string): Promise<boolean> {
  if (saving.value || !loaded.value || !canWrite.value) return false
  saving.value = true
  try {
    const r = await saveAiSettings(values)
    if (Number(r?.status) === 1) {
      toast.success(okText, TOAST)
      void queryClient.invalidateQueries({ queryKey: ['aiUsage', 'settings'] })
      return true
    }
    toast.error(replyText(r) ?? t('Could not save settings'), TOAST)
  } catch (e) {
    toast.error(errText(e, t('Could not save settings')), TOAST)
  } finally {
    saving.value = false
  }
  return false
}

function save() {
  void put(form.value, t('Settings saved successfully'))
}

async function reset() {
  const ok = await confirm({
    title: t('Reset to Default'),
    description: t('Are you sure you want to reset all settings to default? This cannot be undone.'),
    confirmText: t('Reset to Default'),
    destructive: true,
  })
  if (!ok) return
  if (await put({ ...AI_SETTINGS_DEFAULTS }, t('Settings reset to default values'))) form.value = { ...AI_SETTINGS_DEFAULTS }
}

const length = computed(() => (form.value.aiAnalysisCustomInstructions ?? '').length)

usePageContext('aiSettings', () => {
  if (!loaded.value) return loadError.value ? { view: 'settings', error: loadError.value } : undefined
  return {
    view: 'settings',
    summary: {
      aiMonitoringEnabled: form.value.aiMonitoringEnabled,
      dynamicServiceLearning: form.value.dynamicServiceLearning,
      customInstructionsSet: !!form.value.aiAnalysisCustomInstructions.trim(),
    },
  }
})
</script>

<template>
  <PluginGate
    plugin="session-monitor"
    :display-name="t('Session monitoring')"
    :error="gateError"
    data-test="ai-settings-gate"
  >
    <div
      class="mx-auto max-w-3xl"
      data-test="ai-usage-settings"
    >
      <SectionCard
        :title="t('AI Monitor Settings')"
        :description="t('Configure basic AI usage monitoring settings')"
        data-test="ai-settings-card"
      >
        <div
          v-if="loadError"
          class="flex items-center justify-between gap-3 rounded-lg border border-destructive/35 px-4 py-2.5 text-sm"
          data-test="ai-settings-error"
        >
          <span class="text-destructive">{{ loadError }}</span>
          <Button
            variant="outline"
            size="sm"
            data-test="ai-settings-retry"
            @click="load"
          >
            {{ t('Retry') }}
          </Button>
        </div>
        <div
          v-else-if="loading"
          class="space-y-4"
          data-test="ai-settings-loading"
        >
          <Skeleton class="h-24 w-full" />
          <Skeleton class="h-24 w-full" />
          <Skeleton class="h-32 w-full" />
        </div>
        <form
          v-else
          class="space-y-6"
          novalidate
          @submit.prevent="save"
        >
          <section class="space-y-3">
            <h3 class="text-sm font-semibold">
              {{ t('System Monitoring') }}
            </h3>
            <div class="flex items-center gap-3">
              <component
                :is="form.aiMonitoringEnabled ? ShieldCheck : ShieldOff"
                class="size-8 shrink-0"
                :class="form.aiMonitoringEnabled ? 'text-success' : 'text-muted-foreground'"
                aria-hidden="true"
              />
              <label class="flex items-center gap-3">
                <Switch
                  v-model="form.aiMonitoringEnabled"
                  :disabled="!canWrite"
                  data-test="ai-settings-monitoring"
                />
                <span class="text-sm font-medium">{{ t('Enable AI Usage Monitoring') }}</span>
              </label>
            </div>
            <Alert
              :class="form.aiMonitoringEnabled ? 'border-sky-600/40' : 'border-warning/40'"
              data-test="ai-settings-monitoring-alert"
            >
              <component
                :is="form.aiMonitoringEnabled ? Info : TriangleAlert"
                :class="form.aiMonitoringEnabled ? 'text-sky-600' : 'text-warning'"
              />
              <AlertDescription>
                {{ form.aiMonitoringEnabled
                  ? t('AI usage monitoring is active. All AI interactions will be tracked and analyzed.')
                  : t('AI usage monitoring is disabled. No AI interactions will be tracked.') }}
              </AlertDescription>
            </Alert>
          </section>

          <section class="space-y-3 border-t pt-5">
            <h3 class="text-sm font-semibold">
              {{ t('Intelligent Learning') }}
            </h3>
            <div class="flex items-center gap-3">
              <component
                :is="form.dynamicServiceLearning ? Brain : Snowflake"
                class="size-8 shrink-0"
                :class="form.dynamicServiceLearning ? 'text-primary' : 'text-muted-foreground'"
                aria-hidden="true"
              />
              <label class="flex items-center gap-3">
                <Switch
                  v-model="form.dynamicServiceLearning"
                  :disabled="!canWrite"
                  data-test="ai-settings-learning"
                />
                <span class="text-sm font-medium">{{ t('Enable Dynamic Service Learning') }}</span>
              </label>
            </div>
            <Alert
              :class="form.dynamicServiceLearning ? 'border-success/40' : 'border-sky-600/40'"
              data-test="ai-settings-learning-alert"
            >
              <component
                :is="form.dynamicServiceLearning ? CircleCheck : Info"
                :class="form.dynamicServiceLearning ? 'text-success' : 'text-sky-600'"
              />
              <AlertDescription>
                {{ form.dynamicServiceLearning
                  ? t('The system will automatically detect and learn about new AI services as they are used.')
                  : t('Dynamic learning is disabled. Only pre-configured AI services will be monitored.') }}
              </AlertDescription>
            </Alert>
          </section>

          <section class="space-y-2 border-t pt-5">
            <h3 class="text-sm font-semibold">
              {{ t('Custom Analysis Instructions') }}
            </h3>
            <p class="text-sm text-muted-foreground">
              {{ t('Provide additional instructions for the AI usage analysis component') }}
            </p>
            <Label for="ai-settings-instructions">{{ t('Analysis Instructions') }}</Label>
            <Textarea
              id="ai-settings-instructions"
              v-model="form.aiAnalysisCustomInstructions"
              rows="6"
              :maxlength="MAX"
              :disabled="!canWrite"
              :placeholder="t('Enter custom instructions for analyzing AI usage patterns...')"
              aria-describedby="ai-settings-counter"
              data-test="ai-settings-instructions"
            />
            <p
              id="ai-settings-counter"
              class="text-end text-xs text-muted-foreground"
              data-test="ai-settings-counter"
            >
              {{ t('ai-settings-counter', { n: length, max: MAX }) }}
            </p>
          </section>

          <div
            v-if="canWrite"
            class="flex flex-wrap justify-end gap-2 border-t pt-4"
          >
            <Button
              type="button"
              variant="outline"
              class="border-destructive/40 text-destructive"
              :disabled="saving || !loaded"
              data-test="ai-settings-reset"
              @click="reset"
            >
              <RotateCcw class="size-4" />{{ t('Reset to Default') }}
            </Button>
            <Button
              type="submit"
              :disabled="saving || !loaded"
              data-test="ai-settings-save"
            >
              <Save class="size-4" />{{ t('Save Settings') }}
            </Button>
          </div>
        </form>
      </SectionCard>
    </div>
  </PluginGate>
</template>
