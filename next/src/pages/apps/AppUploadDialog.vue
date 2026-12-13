<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { UploadCloud } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import AsyncAutocomplete from '@/components/app/AsyncAutocomplete.vue'
import FileUploadField from '@/components/app/FileUploadField.vue'
import ReadonlyField from '@/components/app/ReadonlyField.vue'
import { listDebs } from '@/api/apps'
import { enc } from '@/api/util'
import { useSessionStore } from '@/stores/session'
import { usePageContext } from '@/composables/usePageContext'
import UploadStatus from './UploadStatus.vue'
import { useAppUpload } from './useAppUpload'

const open = defineModel<boolean>('open', { required: true })
const rebuildImage = defineModel<boolean>('rebuildImage', { required: true })
const emit = defineEmits<{ installed: [] }>()
const { t } = useI18n()
const router = useRouter()
const session = useSessionStore()

const types = computed(() => {
  const l: { value: string; label: string }[] = []
  if (session.isMobile) l.push({ value: 'apk', label: t('Android (APK)') })
  if (session.isDesktop) l.push({ value: 'deb', label: t('Linux (DEB)') })
  return l
})
const appType = ref('apk')
const file = ref<File | null>(null)
const aptText = ref('')
const aptLines = ref<string[] | null>(null)
let debsLoading: Promise<string[]> | undefined

const up = useAppUpload({ onInstalled: () => emit('installed') })
const isDeb = computed(() => appType.value === 'deb')

// Chat context: section `dialog` while the upload dialog is open (stage, progress, file name, status text).
usePageContext('dialog', () =>
  open.value
    ? {
        view: 'upload',
        summary: {
          stage: up.stage.value,
          progress: up.pct.value,
          fileName: file.value?.name ?? null,
          aptPackage: aptPackage.value || null,
          appType: appType.value,
          status: up.message.value || null,
          packageName: up.packageName.value || null,
        },
      }
    : undefined,
)

watch(open, (o) => {
  if (!o) {
    // The server goes on installing once the file is up: say so, as the web-app dialog does.
    if (up.stage.value === 'server') toast.info(t('The server keeps installing the app in the background; it appears in the list when done.'), { duration: 5000 })
    up.reset()
    return
  }
  appType.value = types.value[0]?.value ?? 'apk'
  file.value = null
  aptText.value = ''
})
watch(appType, () => {
  aptText.value = ''
  file.value = null
})

// Fetched once, on the first keystroke (old page): header line skipped, only `pkg/dist ver arch` lines kept.
function loadApt(q: string): Promise<string[]> {
  debsLoading ??= listDebs()
    .then((r) => {
      const lines = Number(r.status) === 1 && r.aptList ? r.aptList.split('\n').slice(1).filter((l) => l.includes('/')) : []
      aptLines.value = lines
      return lines
    })
    .catch(() => {
      debsLoading = undefined
      return [] as string[]
    })
  const needle = q.trim().toLowerCase()
  return debsLoading.then((lines) => (needle ? lines.filter((l) => l.toLowerCase().includes(needle)) : lines).slice(0, 50))
}
// Only a line picked from the list is an APT package (its name is the part before the first "/").
const aptPackage = computed(() => (aptLines.value?.includes(aptText.value) ? aptText.value.slice(0, aptText.value.indexOf('/')) : ''))
const conflict = computed(() => isDeb.value && !!aptPackage.value && !!file.value)
const canUpload = computed(() => (!!file.value || !!aptPackage.value) && !conflict.value && !up.busy.value)

// Escape must not silently abort an upload that may be minutes in: while busy it is ignored (Cancel stays explicit).
function onEscape(e: KeyboardEvent) {
  if (up.busy.value) e.preventDefault()
}

const submit = () => up.start({ file: file.value, appType: appType.value, aptPackage: aptPackage.value, rebuildImage: rebuildImage.value })
const goto = () => {
  const p = up.packageName.value
  open.value = false
  void router.push(`/App/${enc(p)}`)
}
</script>

<template>
  <Dialog
    :open="open"
    @update:open="(o) => (open = o)"
  >
    <DialogContent
      class="max-w-2xl"
      data-test="upload-dialog"
      @interact-outside.prevent
      @escape-key-down="onEscape"
    >
      <DialogHeader>
        <DialogTitle>{{ t('Upload App') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ t('Upload App') }}
        </DialogDescription>
      </DialogHeader>
      <div class="grid gap-4">
        <div
          v-if="types.length"
          class="grid gap-1"
        >
          <span class="text-sm font-medium">{{ t('App Type') }}</span>
          <Select
            v-model="appType"
            :disabled="up.busy.value"
          >
            <SelectTrigger
              class="w-64"
              data-test="upload-type"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="o in types"
                :key="o.value"
                :value="o.value"
              >
                {{ o.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div
          v-if="isDeb"
          class="grid gap-1"
        >
          <span class="text-sm font-medium">{{ t('APT Package Name') }}</span>
          <AsyncAutocomplete
            v-model="aptText"
            :load="loadApt"
            :placeholder="t('Start typing to Search')"
            data-test="upload-apt"
          />
        </div>
        <label
          v-else
          class="flex items-center gap-2 text-sm"
        >
          <Checkbox
            v-model="rebuildImage"
            data-test="upload-rebuild"
          />{{ t('Rebuild platform image after upload') }}
        </label>
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ isDeb ? t('DEB File') : t('APK File') }}</span>
          <FileUploadField
            :key="appType"
            v-model="file"
            :accept="isDeb ? '.deb' : '.apk'"
            data-test="upload-file"
          />
        </div>
        <p
          v-if="conflict"
          class="text-destructive text-sm"
          data-test="upload-conflict"
        >
          {{ t('Please select either APT package or DEB file') }}
        </p>
        <div
          v-if="up.desc.value.appName"
          class="grid gap-3 sm:grid-cols-2"
          data-test="upload-desc"
        >
          <ReadonlyField
            :label="t('App Name')"
            :value="up.desc.value.appName"
            data-test="upload-desc-name"
          />
          <ReadonlyField
            :label="t('Package Name')"
            :value="up.desc.value.packageName"
            data-test="upload-desc-package"
          />
          <ReadonlyField
            :label="t('Version Name')"
            :value="up.desc.value.versionName"
            data-test="upload-desc-versionname"
          />
          <ReadonlyField
            :label="t('Version Code')"
            :value="up.desc.value.versionCode"
            data-test="upload-desc-versioncode"
          />
        </div>
        <UploadStatus
          :stage="up.stage.value"
          :pct="up.pct.value"
          :message="up.message.value"
          :package-name="up.packageName.value"
          data-test="upload"
          @goto="goto"
        />
      </div>
      <DialogFooter>
        <Button
          variant="outline"
          data-test="upload-cancel"
          @click="open = false"
        >
          {{ t('Cancel') }}
        </Button>
        <Button
          :disabled="!canUpload"
          data-test="upload-submit"
          @click="submit"
        >
          <UploadCloud class="size-4" />{{ t('Upload') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
