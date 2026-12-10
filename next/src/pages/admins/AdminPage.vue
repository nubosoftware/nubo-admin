<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import PageHeader from '@/components/app/PageHeader.vue'
import { getAdmin, saveAdmin } from '@/api/admins'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'
import { isHttpError } from '@/lib/httpError'
import { fromForm, MODULES, toForm, type AdminForm, type ModuleName } from './permissions'

const { t } = useI18n()
const route = useRoute()
const session = useSessionStore()
const ui = useUiStore()

const email = ref('')
const form = ref<AdminForm>(toForm({}))
const saving = ref(false)
// Save and the form stay disabled until the permissions of the current email loaded, so a failed load can never
// overwrite real permissions with an empty form.
const loaded = ref(false)
const notice = ref(false)

const showSite = computed(() => session.mainDomain === session.siteAdminDomain && !!session.siteAdmin)
const labels: Record<ModuleName, string> = { profiles: 'Profiles', groups: 'Groups', apps: 'Apps', reports: 'Reports' }
const defaults: Record<ModuleName, string> = { profiles: 'rw', groups: 'rw', apps: 'rw', reports: 'r' }
const options = (m: ModuleName) =>
  m === 'apps'
    ? [['r', 'Read only'], ['rw', 'Read and Write'], ['ri', 'Read and Install/Uninstall']]
    : [['r', 'Read only'], ['rw', 'Read and Write']]

let loadSeq = 0
async function load() {
  const mine = ++loadSeq
  loaded.value = false
  form.value = toForm({})
  try {
    const d = await getAdmin(email.value)
    if (mine !== loadSeq) return
    if (d.status == 1) {
      const raw = d.details?.admin?.permissions
      form.value = toForm(raw ? JSON.parse(raw) : {})
      loaded.value = true
    } else if (/^Admin not found/.test(String(d.message ?? ''))) {
      // Not an admin yet (getAdminInDB answers status 0 + this message): empty form, Save promotes (inv §6.6, §7.2).
      // Status 0 also covers session/DB errors, so only this message unlocks the form.
      form.value = toForm({})
      loaded.value = true
    } else toast.error(t('Error'), { duration: 2000 })
  } catch {
    if (mine === loadSeq) toast.error(t('Error'), { duration: 2000 })
  }
}

// Breadcrumbs clear only on route NAME changes, so re-set them and reload whenever the email changes.
watch(
  () => route.params.email,
  (e) => {
    email.value = (Array.isArray(e) ? e[0] : e) ?? ''
    ui.setBreadcrumbs([
      { title: session.productName, to: '/' },
      { title: t('Admins'), to: '/Admins' },
      { title: email.value, to: `/Admin/${encodeURIComponent(email.value)}` },
    ])
    load()
  },
  { immediate: true },
)

// Immutable updates keep the selects reactive (inv §7.6).
function setSite(on: boolean | 'indeterminate') {
  form.value = { ...form.value, siteAdmin: on === true, domainAdmin: false, modules: {} }
}
function setDomain(on: boolean | 'indeterminate') {
  form.value = { ...form.value, domainAdmin: on === true, modules: {} }
}
function setModule(m: ModuleName, on: boolean | 'indeterminate') {
  const modules = { ...form.value.modules } as Record<string, string>
  if (on === true) modules[m] = defaults[m]
  else delete modules[m]
  form.value = { ...form.value, modules: modules as AdminForm['modules'] }
}
function setAccess(m: ModuleName, v: unknown) {
  form.value = { ...form.value, modules: { ...form.value.modules, [m]: String(v) } as AdminForm['modules'] }
}

async function save() {
  if (!loaded.value) return
  const permissions = fromForm(form.value)
  if (Object.keys(permissions).length === 0) {
    notice.value = true
    return
  }
  saving.value = true
  try {
    const d = await saveAdmin(email.value, permissions)
    if (d.status == 1) {
      toast.success(t('Saved'), { duration: 2000 })
      await load()
    } else toast.error(t('Error'), { duration: 2000 })
  } catch (e) {
    // No-response failures raise the shared network dialog; HTTP 403/500 get the old "Error" text.
    if (isHttpError(e)) toast.error(t('Error'), { duration: 2000 })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div data-test="admin-page">
    <PageHeader :title="t('Permissions')">
      <template #actions>
        <Button
          data-test="admin-save"
          :disabled="saving || !loaded"
          @click="save"
        >
          {{ t('Save') }}
        </Button>
      </template>
    </PageHeader>
    <div class="max-w-xl space-y-4 rounded-xl border bg-card p-4">
      <label
        v-if="showSite"
        class="flex items-center gap-2 text-sm"
      >
        <Checkbox
          data-test="admin-site"
          :disabled="!loaded"
          :model-value="form.siteAdmin"
          @update:model-value="setSite"
        />{{ t('Site administrator') }}
      </label>
      <label
        v-if="!form.siteAdmin"
        class="flex items-center gap-2 text-sm"
      >
        <Checkbox
          data-test="admin-domain"
          :disabled="!loaded"
          :model-value="form.domainAdmin"
          @update:model-value="setDomain"
        />{{ t('Domain administrator') }}
      </label>
      <template v-if="!form.siteAdmin && !form.domainAdmin">
        <div
          v-for="m in MODULES"
          :key="m"
          class="flex items-center justify-between gap-4"
        >
          <label class="flex items-center gap-2 text-sm">
            <Checkbox
              :data-test="`admin-module-${m}`"
              :disabled="!loaded"
              :model-value="form.modules[m] !== undefined"
              @update:model-value="(v) => setModule(m, v)"
            />{{ t(labels[m]) }}
          </label>
          <Select
            v-if="m !== 'reports'"
            :model-value="form.modules[m]"
            :disabled="!loaded || form.modules[m] === undefined"
            @update:model-value="(v) => setAccess(m, v)"
          >
            <SelectTrigger
              class="w-64"
              :data-test="`admin-access-${m}`"
              :aria-label="t('Access type')"
            >
              <SelectValue :placeholder="t('Access type')" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="[v, l] in options(m)"
                :key="v"
                :value="v!"
              >
                {{ t(l!) }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </template>
    </div>
    <Dialog v-model:open="notice">
      <DialogContent data-test="admin-notice">
        <DialogHeader>
          <DialogTitle>{{ t('Please select atleast one permission') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Please select atleast one permission') }}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            data-test="admin-notice-close"
            @click="notice = false"
          >
            {{ t('Close') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
