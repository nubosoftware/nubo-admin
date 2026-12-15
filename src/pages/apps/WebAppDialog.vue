<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import FileUploadField from '@/components/app/FileUploadField.vue'
import { enc } from '@/api/util'
import UploadStatus from './UploadStatus.vue'
import { useWebApp } from './useWebApp'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ built: [] }>()
const { t } = useI18n()
const router = useRouter()

const url = ref('')
const name = ref('')
const icon = ref<File | null>(null)
const iconUrl = ref('')
const touchedUrl = ref(false)
const web = useWebApp({ onBuilt: () => emit('built') })

// The old page's regex, unchanged (parity): loose on purpose so internal URLs like http://10.0.0.5/app.html pass.
const URL_RE = /[(http(s)?)://(www.)?a-zA-Z0-9@:%._+~#=]{2,256}\.[a-z]{2,6}\b([-a-zA-Z0-9@:%_+.~#?&//=]*)/
const urlError = computed(() => {
  if (!touchedUrl.value) return ''
  if (!url.value.trim()) return t('URL is required')
  return URL_RE.test(url.value.trim()) ? '' : t('URL must be valid')
})
const canGenerate = computed(() => !!url.value.trim() && URL_RE.test(url.value.trim()) && !!name.value.trim() && !!icon.value && !!iconUrl.value && !web.busy.value)

watch(open, (o) => {
  if (o) return
  if (web.busy.value) toast.info(t('The server keeps building the app in the background; it appears in the list when done.'), { duration: 5000 })
  web.cancel()
  url.value = name.value = iconUrl.value = ''
  icon.value = null
  touchedUrl.value = false
})
// Icon preview + base64 payload (data-URL prefix stripped on send).
watch(icon, (f) => {
  iconUrl.value = ''
  if (!f) return
  const fr = new FileReader()
  fr.onload = () => { if (icon.value === f) iconUrl.value = String(fr.result) }
  fr.readAsDataURL(f)
})

function generate() {
  const b64 = iconUrl.value.split(',')[1] ?? ''
  void web.start({ appURL: url.value.trim(), appName: name.value.trim(), icLauncher: b64 })
}
// Escape must not silently drop a build in progress (outside clicks are always ignored); Cancel stays explicit,
// as in AppUploadDialog.
function onEscape(e: KeyboardEvent) {
  if (web.busy.value) e.preventDefault()
}
const goto = () => {
  const p = web.packageName.value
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
      data-test="webapp-dialog"
      @interact-outside.prevent
      @escape-key-down="onEscape"
    >
      <DialogHeader>
        <DialogTitle>{{ t('Generate Web App') }}</DialogTitle>
        <DialogDescription class="sr-only">
          {{ t('Generate Web App') }}
        </DialogDescription>
      </DialogHeader>
      <div class="grid gap-4">
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ t('Web App URL') }}</span>
          <Input
            v-model="url"
            placeholder="https://youwebsite.com"
            :disabled="web.busy.value"
            data-test="webapp-url"
            @blur="touchedUrl = true"
          />
          <p
            v-if="urlError"
            class="text-destructive text-sm"
            data-test="webapp-url-error"
          >
            {{ urlError }}
          </p>
        </div>
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ t('App Name') }}</span>
          <Input
            v-model="name"
            :disabled="web.busy.value"
            data-test="webapp-name"
          />
        </div>
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ t('Icon (PNG)') }}</span>
          <div class="flex items-center gap-3">
            <FileUploadField
              v-model="icon"
              accept=".png"
              data-test="webapp-icon"
            />
            <img
              v-if="iconUrl"
              :src="iconUrl"
              width="50"
              height="50"
              class="size-[50px] rounded object-cover"
              alt=""
              data-test="webapp-icon-preview"
            >
          </div>
        </div>
        <UploadStatus
          :stage="web.stage.value"
          :pct="web.pct.value"
          :message="web.message.value"
          :package-name="web.packageName.value"
          data-test="webapp"
          @goto="goto"
        />
      </div>
      <DialogFooter>
        <Button
          variant="outline"
          data-test="webapp-cancel"
          @click="open = false"
        >
          {{ t('Cancel') }}
        </Button>
        <Button
          :disabled="!canGenerate"
          data-test="webapp-submit"
          @click="generate"
        >
          {{ t('Generate App') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
