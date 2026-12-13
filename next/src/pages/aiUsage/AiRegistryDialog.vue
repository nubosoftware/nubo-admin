<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Lock } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import MultiSelect from '@/components/app/MultiSelect.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import {
  ACCESS_METHODS,
  RISK_LEVELS,
  SERVICE_CATEGORIES,
  SERVICE_STATUSES,
  createAiService,
  serviceNameTaken,
  unwrapList,
  updateAiService,
  type AccessMethod,
  type AiService,
  type AiServiceForm,
  type RiskLevel,
  type ServiceCategory,
  type ServiceStatus,
} from '@/api/aiUsage'
import { errText } from '@/lib/httpError'
import { severityTones, lookupTone } from '@/lib/tones'
import { dbBool } from '@/lib/format'
import { replyText } from './AiRegistryRules'

// Add / Edit AI service (inv §3E). Lists go out as arrays (B10); edit unwraps double-encoded lists so the save repairs
// them; a name already in the registry is refused (3.8-S7); Access Method / Status offer only the DB values (3.8-25).
const props = defineProps<{ service: AiService | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const TOAST = { duration: 2000 }
const NAME_MAX = 100
const DESC_MAX = 500

const blank = (): AiServiceForm => ({
  name: '',
  description: '',
  category: 'conversational_ai',
  riskLevel: 'medium',
  accessMethod: 'web',
  allowed: true,
  status: 'active',
  domains: [],
  urlPatterns: [],
  applicationNames: [],
  windowTitlePatterns: [],
})
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  (list as readonly string[]).includes(String(v)) ? (v as T) : fallback

const form = ref<AiServiceForm>(blank())
const submitted = ref(false)
const saving = ref(false)
const nameTaken = ref(false)

watch(open, (v) => {
  if (!v) return
  const s = props.service
  submitted.value = false
  nameTaken.value = false
  form.value = s
    ? {
        name: s.name ?? '',
        description: s.description ?? '',
        // Values outside the enums (old rows) fall back to a valid one rather than an empty select.
        category: oneOf<ServiceCategory>(SERVICE_CATEGORIES, s.category, 'other'),
        riskLevel: oneOf<RiskLevel>(RISK_LEVELS, s.riskLevel, 'medium'),
        accessMethod: oneOf<AccessMethod>(ACCESS_METHODS, s.accessMethod, 'web'),
        allowed: dbBool(s.allowed),
        status: oneOf<ServiceStatus>(SERVICE_STATUSES, s.status, 'active'),
        domains: unwrapList(s.domains),
        urlPatterns: unwrapList(s.urlPatterns),
        applicationNames: unwrapList(s.applicationNames),
        windowTitlePatterns: unwrapList(s.windowTitlePatterns),
      }
    : blank()
})
watch(() => form.value.name, () => { nameTaken.value = false })

const editing = computed(() => !!props.service)
const builtIn = computed(() => !!props.service && dbBool(props.service.isBuiltIn))
const nameError = computed(() => {
  const n = form.value.name.trim()
  if (submitted.value && !n) return t('Name is required')
  if (n.length > NAME_MAX) return t('Name must be less than 100 characters')
  if (nameTaken.value) return t('A service with this name already exists')
  return ''
})
const descError = computed(() =>
  (form.value.description ?? '').length > DESC_MAX ? t('Description must be less than 500 characters') : '',
)

const categoryOptions = computed(() => SERVICE_CATEGORIES.map((v) => ({ value: v, label: t(`ai-category-${v}`) })))
const riskOptions = computed(() => RISK_LEVELS.map((v) => ({ value: v, label: t(lookupTone(severityTones, v).labelKey) })))
const accessOptions = computed(() => ACCESS_METHODS.map((v) => ({ value: v, label: t(`ai-access-${v}`) })))
const statusOptions = computed(() => SERVICE_STATUSES.map((v) => ({ value: v, label: t(`ai-status-${v}`) })))
const lists = computed(() => [
  { key: 'domains' as const, label: t('Domains'), hint: t('ai-hint-domains'), test: 'ai-registry-form-domains' },
  { key: 'urlPatterns' as const, label: t('URL Patterns'), hint: t('ai-hint-url-patterns'), test: 'ai-registry-form-urls' },
  { key: 'applicationNames' as const, label: t('Application Names'), hint: '', test: 'ai-registry-form-apps' },
  { key: 'windowTitlePatterns' as const, label: t('Window Title Patterns'), hint: t('ai-hint-window-titles'), test: 'ai-registry-form-titles' },
])

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

async function save() {
  if (saving.value) return
  submitted.value = true
  if (nameError.value || descError.value || !form.value.name.trim()) return
  saving.value = true
  try {
    const s = props.service
    const name = form.value.name
    // The server's create is an upsert on the name: refuse a duplicate here (also on rename).
    if (!s || !sameName(name, s.name ?? '')) {
      if (await serviceNameTaken(name, s?.id)) {
        nameTaken.value = true
        return
      }
    }
    const r = s ? await updateAiService(s.id, form.value) : await createAiService(form.value)
    if (Number(r?.status) === 1) {
      toast.success(t(s ? 'Service updated successfully' : 'Service created successfully'), TOAST)
      open.value = false
      emit('saved')
    } else {
      toast.error(replyText(r) ?? t('Could not save the service'), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Could not save the service')), TOAST)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="max-h-[90vh] overflow-y-auto sm:max-w-[800px]"
      data-test="ai-registry-dialog"
    >
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          {{ editing ? t('Edit AI Service') : t('Add AI Service') }}
          <ToneBadge
            v-if="builtIn"
            variant="chip"
            tone="slate"
            :icon="Lock"
            :label="t('Built-in')"
          />
        </DialogTitle>
        <DialogDescription class="sr-only">
          {{ editing ? t('Edit AI Service') : t('Add AI Service') }}
        </DialogDescription>
      </DialogHeader>
      <p
        v-if="builtIn"
        class="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
        data-test="ai-registry-form-builtin-note"
      >
        <Lock class="size-4 shrink-0" />
        {{ t('Built-in service') }}. {{ t('ai-registry-builtin-note') }}
      </p>
      <form
        class="grid gap-4"
        novalidate
        @submit.prevent="save"
      >
        <div class="grid gap-1.5">
          <Label for="ai-registry-form-name">{{ t('Service Name') }} *</Label>
          <Input
            id="ai-registry-form-name"
            v-model="form.name"
            :aria-invalid="nameError ? true : undefined"
            data-test="ai-registry-form-name"
          />
          <p
            v-if="nameError"
            class="text-sm text-destructive"
            data-test="ai-registry-form-name-error"
          >
            {{ nameError }}
          </p>
        </div>
        <div class="grid gap-1.5">
          <Label for="ai-registry-form-description">{{ t('Description') }}</Label>
          <Textarea
            id="ai-registry-form-description"
            v-model="form.description"
            rows="3"
            :aria-invalid="descError ? true : undefined"
            data-test="ai-registry-form-description"
          />
          <p
            v-if="descError"
            class="text-sm text-destructive"
            data-test="ai-registry-form-description-error"
          >
            {{ descError }}
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="grid gap-1.5">
            <Label for="ai-registry-form-category">{{ t('Category') }}</Label>
            <select
              id="ai-registry-form-category"
              v-model="form.category"
              class="h-9 rounded-md border border-input bg-background px-3 text-sm"
              data-test="ai-registry-form-category"
            >
              <option
                v-for="o in categoryOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </div>
          <div class="grid gap-1.5">
            <Label for="ai-registry-form-risk">{{ t('Risk Level') }}</Label>
            <select
              id="ai-registry-form-risk"
              v-model="form.riskLevel"
              class="h-9 rounded-md border border-input bg-background px-3 text-sm"
              data-test="ai-registry-form-risk"
            >
              <option
                v-for="o in riskOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </div>
          <div class="grid gap-1.5">
            <Label for="ai-registry-form-access">{{ t('Access Method') }}</Label>
            <select
              id="ai-registry-form-access"
              v-model="form.accessMethod"
              class="h-9 rounded-md border border-input bg-background px-3 text-sm"
              data-test="ai-registry-form-access"
            >
              <option
                v-for="o in accessOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </div>
          <div class="grid gap-1.5">
            <Label for="ai-registry-form-status">{{ t('Status') }}</Label>
            <select
              id="ai-registry-form-status"
              v-model="form.status"
              class="h-9 rounded-md border border-input bg-background px-3 text-sm"
              data-test="ai-registry-form-status"
            >
              <option
                v-for="o in statusOptions"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </option>
            </select>
          </div>
        </div>
        <label class="flex items-center gap-3">
          <Switch
            v-model="form.allowed"
            data-test="ai-registry-form-allowed"
          />
          <span class="text-sm font-medium">{{ t('Service Allowed') }}</span>
        </label>
        <div class="grid gap-4 sm:grid-cols-2">
          <div
            v-for="l in lists"
            :key="l.key"
            class="grid content-start gap-1.5"
          >
            <Label :for="l.test">{{ l.label }}</Label>
            <MultiSelect
              :id="l.test"
              v-model="form[l.key]"
              :options="[]"
              free-text
              :placeholder="l.hint"
              :aria-label="l.label"
              :data-test="l.test"
            />
            <p class="text-xs text-muted-foreground">
              {{ t('Press Enter after each value') }}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            data-test="ai-registry-cancel"
            @click="open = false"
          >
            {{ t('Cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="saving || !form.name.trim()"
            data-test="ai-registry-save"
          >
            {{ editing ? t('Update Service') : t('Add Service') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
