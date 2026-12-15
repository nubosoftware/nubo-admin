<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { CircleAlert, Hourglass, Power, PowerOff, Puzzle, RotateCw, ShieldAlert, UploadCloud } from 'lucide-vue-next'
import DescriptionList from '@/components/app/DescriptionList.vue'
import EmptyState from '@/components/app/EmptyState.vue'
import SecretField from '@/components/app/SecretField.vue'
import SectionCard from '@/components/app/SectionCard.vue'
import ToneBadge from '@/components/app/ToneBadge.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { getPlugin, savePluginConfig, setPluginActive, type AdminPagesStatus, type ConfDescription, type PluginDetails } from '@/api/plugins'
import { enc } from '@/api/util'
import { useConfirm } from '@/composables/useConfirm'
import { usePageContext } from '@/composables/usePageContext'
import { errText, httpStatus, replyError } from '@/lib/httpError'
import { useSessionStore } from '@/stores/session'
import { usePluginsStore } from '@/stores/plugins'
import { useUiStore } from '@/stores/ui'
import AdminPagesBadge from './AdminPagesBadge.vue'
import PluginUploadDialog from './PluginUploadDialog.vue'
import { fieldKind, fromForm, toForm, validate, type FormModel } from './config'
import { adminPagesBadge, adminPagesSettled, isActive, pluginStatus } from './status'
import { useAdminPagesWatch, type WatchKind } from './useAdminPagesWatch'

const route = useRoute()
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()
const pluginsStore = usePluginsStore()
const confirm = useConfirm()
const TOAST = { duration: 2000 }

const allowed = computed(() => session.checkPermission('@/', 'rw'))
const id = computed(() => {
  const p = route.params.id
  return String((Array.isArray(p) ? p[0] : p) ?? '')
})

const details = ref<PluginDetails | null>(null)
const loading = ref(false)
const loadError = ref('')
const notFound = ref(false)
const denied = ref(false)
const form = reactive<FormModel>({ values: {}, secretSet: {} })
const changedSecrets = reactive(new Set<string>())
const errors = ref<Record<string, string>>({})
const saving = ref(false)
const toggling = ref(false)
let gen = 0

const descs = computed<ConfDescription[]>(() => (Array.isArray(details.value?.confDescriptions) ? details.value!.confDescriptions! : []).filter((d) => d && typeof d.key === 'string'))
const name = computed(() => details.value?.name || id.value)

function fill(p: PluginDetails) {
  const m = toForm(descs.value, p.configuration ?? {})
  form.values = m.values
  form.secretSet = m.secretSet
  changedSecrets.clear()
  errors.value = {}
}

/** Reads the plugin. `refill` re-fills the form (first load, after Save / upload); polls only update the status. */
async function load(refill = true) {
  if (!allowed.value || !id.value) return
  const my = gen
  loading.value = true
  try {
    const r = await getPlugin(id.value)
    if (my !== gen) return
    if (Number(r.status) === 1 && r.plugin) {
      details.value = r.plugin
      notFound.value = false
      loadError.value = ''
      if (refill) fill(r.plugin)
      if (!adminPagesSettled(adminPagesBadge(r.plugin.adminPages).status) && !pw.isWatching(id.value)) pw.watch(id.value, 'building')
    } else if (!details.value) {
      // Management answers an unknown id with "Internal error".
      notFound.value = true
      loadError.value = replyError(r, t)
    } else {
      loadError.value = replyError(r, t)
    }
  } catch (e) {
    if (my !== gen) return
    if (httpStatus(e) === 403) denied.value = true
    else loadError.value = errText(e, t('Error'))
  } finally {
    if (my === gen) loading.value = false
  }
}

const reloadNeeded = ref(false)
const stillBuilding = ref(false)
const pw = useAdminPagesWatch({
  onUpdate: (p) => {
    if (!details.value || p.id !== details.value.id) return
    details.value = { ...details.value, active: p.active, status: p.status, error: p.error, adminPages: p.adminPages }
  },
  onSettled: (_id: string, status: AdminPagesStatus, kind: WatchKind, timedOut: boolean) => {
    stillBuilding.value = timedOut
    if (timedOut) return
    const wasLoaded = pluginsStore.record(_id)?.status === 'loaded'
    if ((status === 'ok' && kind !== 'deactivate') || (kind === 'deactivate' && wasLoaded)) reloadNeeded.value = true
  },
})
const reload = () => location.reload()

watch(
  id,
  () => {
    gen++
    pw.unwatch(id.value)
    details.value = null
    notFound.value = false
    denied.value = false
    loadError.value = ''
    reloadNeeded.value = false
    stillBuilding.value = false
    ui.setBreadcrumbs([
      { title: session.productName, to: '/' },
      { title: t('Plugins'), to: '/Plugins' },
      { title: id.value, to: `/Plugin/${enc(id.value)}` },
    ])
    void load()
  },
  { immediate: true },
)

const active = computed(() => (details.value ? isActive(details.value) : false))
const status = computed(() => pluginStatus(details.value?.status))

async function toggle() {
  if (!details.value || toggling.value) return
  const next = !active.value
  if (!next) {
    const yes = await confirm({
      title: t('Deactivate pluginName', { pluginName: name.value }),
      description: t('plugin-deactivate-help'),
      confirmText: t('Deactivate'),
      destructive: true,
    })
    if (!yes) return
  }
  toggling.value = true
  try {
    const r = await setPluginActive(id.value, next)
    if (Number(r.status) === 1) {
      toast.success(t('Saved'), TOAST)
      reloadNeeded.value = false
      stillBuilding.value = false
      pw.watch(id.value, next ? 'activate' : 'deactivate')
      await load(false)
    } else {
      toast.error(replyError(r, t), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    toggling.value = false
  }
}

function setValue(key: string, v: string | boolean) {
  form.values = { ...form.values, [key]: v }
  if (errors.value[key]) errors.value = Object.fromEntries(Object.entries(errors.value).filter(([k]) => k !== key))
}
function setSecret(key: string, v: string) {
  changedSecrets.add(key)
  setValue(key, v)
}
const strValue = (key: string) => String(form.values[key] ?? '')

async function save() {
  if (!details.value || saving.value) return
  const errs = validate(descs.value, form.values)
  errors.value = errs
  if (Object.keys(errs).length) return
  const configuration = fromForm(descs.value, details.value.configuration ?? {}, form, changedSecrets)
  saving.value = true
  const my = gen
  try {
    const r = await savePluginConfig(id.value, configuration)
    if (my !== gen) return
    if (Number(r.status) === 1) {
      toast.success(t('Saved'), TOAST)
      await load(true)
    } else {
      toast.error(replyError(r, t), TOAST)
    }
  } catch (e) {
    toast.error(errText(e, t('Error')), TOAST)
  } finally {
    saving.value = false
  }
}

const uploadOpen = ref(false)
async function onUploaded() {
  await load(true)
  if (active.value) pw.watch(id.value, 'upload')
}

const record = computed(() => pluginsStore.record(id.value))
const info = computed(() => [
  { label: t('ID'), value: details.value?.id ?? id.value, mono: true },
  { label: t('Name'), value: details.value?.name },
  { label: t('Version'), value: details.value?.version },
  { label: t('Description'), value: details.value?.description },
])

// Chat context: the plugin (configuration keys only, never values: secrets stay out).
usePageContext('page', () =>
  details.value
    ? {
        view: 'plugin',
        summary: {
          id: details.value.id,
          name: details.value.name ?? null,
          version: details.value.version ?? null,
          active: active.value,
          status: t(status.value.labelKey),
          error: details.value.error ?? null,
          adminPages: adminPagesBadge(details.value.adminPages).status,
          loadedInConsole: record.value?.status ?? null,
        },
        items: { kind: 'configurationKey', total: descs.value.length, sample: descs.value.map((d) => ({ key: d.key, name: d.name ?? null, type: fieldKind(d) })) },
      }
    : undefined,
)
</script>

<template>
  <div
    class="grid gap-4"
    data-test="plugin-page"
  >
    <EmptyState
      v-if="!allowed || denied"
      :icon="ShieldAlert"
      :title="t('Not permitted')"
      :description="t('Only site administrators can manage plugins.')"
      data-test="plugin-denied"
    />
    <EmptyState
      v-else-if="notFound"
      :icon="Puzzle"
      :title="t('Plugin not found')"
      :description="loadError"
      data-test="plugin-not-found"
    />
    <template v-else>
      <div
        class="rounded-xl border bg-card text-card-foreground"
        data-test="plugin-header"
      >
        <div class="flex flex-wrap items-center gap-4 px-6 py-5">
          <div
            class="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            <Puzzle class="size-5" />
          </div>
          <div class="min-w-0 flex-1">
            <h1
              class="truncate text-xl font-semibold tracking-tight"
              data-test="plugin-title"
            >
              {{ name }}
            </h1>
            <div
              v-if="details"
              class="mt-1 flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground"
            >
              <span v-if="details.version">{{ t('Version') }} {{ details.version }}</span>
              <ToneBadge
                :tone="active ? 'ok' : 'neutral'"
                :label="active ? t('Active') : t('Inactive')"
                variant="chip"
                data-test="plugin-active"
              />
              <ToneBadge
                :tone="status.tone"
                :label="t(status.labelKey)"
                variant="chip"
                data-test="plugin-status"
              />
            </div>
          </div>
          <div
            v-if="details"
            class="flex shrink-0 flex-wrap items-center gap-2"
          >
            <Button
              variant="outline"
              data-test="plugin-upload"
              @click="uploadOpen = true"
            >
              <UploadCloud class="size-4" />{{ t('Upload Plugin Update') }}
            </Button>
            <Button
              v-if="active"
              variant="outline"
              :disabled="toggling"
              data-test="plugin-deactivate"
              @click="toggle"
            >
              <PowerOff class="size-4" />{{ t('Deactivate') }}
            </Button>
            <Button
              v-else
              :disabled="toggling"
              data-test="plugin-activate"
              @click="toggle"
            >
              <Power class="size-4" />{{ t('Activate') }}
            </Button>
          </div>
        </div>
      </div>

      <Alert
        v-if="reloadNeeded"
        data-test="plugin-reload"
      >
        <RotateCw />
        <AlertTitle>{{ t('Reload to see the plugin\'s pages') }}</AlertTitle>
        <AlertDescription class="flex flex-wrap items-center gap-3">
          <span>{{ t('plugin-reload-help', { plugins: name }) }}</span>
          <Button
            size="sm"
            data-test="plugin-reload-button"
            @click="reload"
          >
            {{ t('Reload') }}
          </Button>
        </AlertDescription>
      </Alert>

      <Alert
        v-if="stillBuilding"
        data-test="plugin-still-building"
      >
        <Hourglass />
        <AlertTitle>{{ t('Still building — check again later') }}</AlertTitle>
      </Alert>
      <Alert
        v-if="loadError"
        variant="destructive"
        data-test="plugin-error"
      >
        <CircleAlert />
        <AlertTitle>{{ t('Could not load the plugin') }}</AlertTitle>
        <AlertDescription class="flex flex-wrap items-center gap-3">
          <span>{{ loadError }}</span>
          <Button
            size="sm"
            variant="outline"
            :disabled="loading"
            data-test="plugin-retry"
            @click="load(true)"
          >
            {{ t('Retry') }}
          </Button>
        </AlertDescription>
      </Alert>

      <template v-if="details">
        <SectionCard
          :title="t('Details')"
          data-test="plugin-details"
        >
          <DescriptionList :items="info" />
          <div
            v-if="Number(details.status) === 1 && details.error"
            class="mt-4 grid gap-1"
          >
            <span class="text-xs text-muted-foreground">{{ t('Error') }}</span>
            <pre
              class="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-3 font-mono text-xs text-destructive"
              data-test="plugin-status-error"
            >{{ details.error }}</pre>
          </div>
        </SectionCard>

        <SectionCard
          :title="t('Admin pages')"
          :description="t('plugin-admin-pages-help')"
          data-test="plugin-admin-pages-card"
        >
          <div class="grid gap-4">
            <AdminPagesBadge
              :admin-pages="details.adminPages"
              inline
              data-test="plugin-admin-pages"
            />
            <div
              class="grid gap-1 text-sm"
              data-test="plugin-loader"
              :data-status="record?.status ?? 'none'"
            >
              <template v-if="record?.status === 'loaded'">
                <ToneBadge
                  tone="ok"
                  :label="t('Loaded in this console')"
                />
                <ul
                  v-if="record.refusedRoutes.length"
                  class="list-disc ps-5 text-xs text-muted-foreground"
                  data-test="plugin-loader-refused"
                >
                  <li
                    v-for="r in record.refusedRoutes"
                    :key="r.name + r.path"
                  >
                    {{ t('Route refused', { route: r.path || r.name, reason: r.reason }) }}
                  </li>
                </ul>
              </template>
              <template v-else-if="record?.status === 'failed'">
                <ToneBadge
                  tone="bad"
                  :label="t('Failed to load in this console')"
                />
                <pre
                  v-if="record.error"
                  class="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-3 font-mono text-xs"
                  data-test="plugin-loader-error"
                >{{ record.error }}</pre>
              </template>
              <span
                v-else
                class="text-muted-foreground"
              >{{ adminPagesBadge(details.adminPages).status === 'ok' ? t('Not loaded in this console yet: reload the page.') : t('Not loaded in this console') }}</span>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          :title="t('Configuration')"
          data-test="plugin-config"
        >
          <p
            v-if="!descs.length"
            class="text-sm text-muted-foreground"
            data-test="plugin-config-empty"
          >
            {{ t('This plugin has no settings.') }}
          </p>
          <form
            v-else
            class="grid max-w-2xl gap-4"
            novalidate
            data-test="plugin-config-form"
            @submit.prevent="save"
          >
            <div
              v-for="d in descs"
              :key="d.key"
              class="grid gap-1.5"
              :data-test="`plugin-field-${d.key}`"
              :data-kind="fieldKind(d)"
            >
              <label
                v-if="fieldKind(d) === 'boolean'"
                class="flex items-center gap-3"
              >
                <Switch
                  :model-value="form.values[d.key] === true"
                  :data-test="`plugin-input-${d.key}`"
                  @update:model-value="(v: boolean) => setValue(d.key, v)"
                />
                <span class="text-sm font-medium">{{ d.name || d.key }}</span>
              </label>
              <SecretField
                v-else-if="fieldKind(d) === 'secret'"
                :id="`plugin-input-${d.key}`"
                :label="d.name || d.key"
                :model-value="strValue(d.key)"
                :placeholder="form.secretSet[d.key] ? t('Enter new value to change') : t('Enter secret value')"
                :data-test="`plugin-input-${d.key}`"
                @update:model-value="(v: string) => setSecret(d.key, v)"
              />
              <template v-else>
                <Label :for="`plugin-input-${d.key}`">{{ d.name || d.key }}</Label>
                <Select
                  v-if="fieldKind(d) === 'select'"
                  :model-value="strValue(d.key)"
                  @update:model-value="(v) => setValue(d.key, String(v ?? ''))"
                >
                  <SelectTrigger
                    :id="`plugin-input-${d.key}`"
                    class="w-full sm:w-80"
                    :data-test="`plugin-input-${d.key}`"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="o in d.enumValues ?? []"
                      :key="o"
                      :value="o"
                    >
                      {{ o }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Textarea
                  v-else-if="fieldKind(d) === 'object' || fieldKind(d) === 'array'"
                  :id="`plugin-input-${d.key}`"
                  :model-value="strValue(d.key)"
                  class="min-h-32 font-mono text-xs"
                  spellcheck="false"
                  :aria-invalid="!!errors[d.key] || undefined"
                  :data-test="`plugin-input-${d.key}`"
                  @update:model-value="(v: string | number) => setValue(d.key, String(v))"
                />
                <Input
                  v-else
                  :id="`plugin-input-${d.key}`"
                  :model-value="strValue(d.key)"
                  :inputmode="fieldKind(d) === 'number' ? 'decimal' : undefined"
                  :aria-invalid="!!errors[d.key] || undefined"
                  :data-test="`plugin-input-${d.key}`"
                  @update:model-value="(v: string | number) => setValue(d.key, String(v))"
                />
              </template>
              <p
                v-if="errors[d.key]"
                class="text-sm text-destructive"
                :data-test="`plugin-input-${d.key}-error`"
              >
                {{ t(errors[d.key]!) }}
              </p>
            </div>
          </form>
          <template
            v-if="descs.length"
            #footer
          >
            <Button
              :disabled="saving"
              data-test="plugin-save"
              @click="save"
            >
              {{ t('Save') }}
            </Button>
          </template>
        </SectionCard>
      </template>
    </template>
    <PluginUploadDialog
      v-model:open="uploadOpen"
      :plugin-id="id"
      @uploaded="onUploaded"
    />
  </div>
</template>
