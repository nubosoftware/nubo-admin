<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink, Power, UploadCloud } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import FileUploadField from '@/components/app/FileUploadField.vue'
import UploadProgress from '@/components/app/UploadProgress.vue'
import { uploadPlugin } from '@/api/plugins'
import { errText } from '@/lib/httpError'

/**
 * Upload a plugin package (`.tgz`): a new plugin (`PUT api/plugins`), or with `pluginId` an update of that plugin
 * (`PUT api/plugins/<id>`). After a new upload the dialog offers to open the plugin or activate it (a new plugin is
 * inactive, ruling C14).
 */
const props = defineProps<{ pluginId?: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  /** Upload finished; `id` = the plugin's id (the reply's, or `pluginId`). */
  uploaded: [id: string]
  openPlugin: [id: string]
  activate: [id: string]
}>()
const { t } = useI18n()

const file = ref<File | null>(null)
const phase = ref<'idle' | 'upload' | 'server' | 'done' | 'error'>('idle')
const pct = ref(0)
const message = ref('')
const uploadedId = ref('')
let ctrl: AbortController | null = null

const busy = computed(() => phase.value === 'upload' || phase.value === 'server')
const canUpload = computed(() => !!file.value && !busy.value)

watch(open, (o) => {
  if (o) {
    file.value = null
    phase.value = 'idle'
    pct.value = 0
    message.value = ''
    uploadedId.value = ''
  } else {
    ctrl?.abort()
    ctrl = null
  }
})

async function submit() {
  if (!file.value || busy.value) return
  phase.value = 'upload'
  pct.value = 0
  message.value = ''
  ctrl = new AbortController()
  const mine = ctrl
  try {
    const r = await uploadPlugin(file.value, {
      id: props.pluginId,
      signal: mine.signal,
      onProgress: (p) => {
        if (ctrl !== mine) return
        pct.value = p
        // Upload done: the server now unpacks and installs the package before it answers.
        if (p >= 100) {
          phase.value = 'server'
          pct.value = 0
        }
      },
    })
    if (ctrl !== mine) return
    if (Number(r.status) === 1) {
      phase.value = 'done'
      message.value = t('The plugin was installed successfully')
      uploadedId.value = String(r.id ?? props.pluginId ?? '')
      emit('uploaded', uploadedId.value)
    } else {
      phase.value = 'error'
      message.value = r.message ? `${t('Error uploading plugin')} - ${r.message}` : t('Error uploading plugin')
    }
  } catch (e) {
    if (ctrl !== mine) return
    phase.value = 'error'
    message.value = `${t('Error uploading plugin')} - ${errText(e, t('Error'))}`
  } finally {
    if (ctrl === mine) ctrl = null
  }
}

// Escape / outside click must not drop an upload in flight (Cancel stays explicit).
function onEscape(e: KeyboardEvent) {
  if (busy.value) e.preventDefault()
}
const newDone = computed(() => phase.value === 'done' && !props.pluginId && !!uploadedId.value)
function openIt() {
  const id = uploadedId.value
  open.value = false
  emit('openPlugin', id)
}
function activateIt() {
  const id = uploadedId.value
  open.value = false
  emit('activate', id)
}
</script>

<template>
  <Dialog
    :open="open"
    @update:open="(o) => (open = o)"
  >
    <DialogContent
      class="max-w-xl"
      data-test="plugin-upload-dialog"
      @interact-outside.prevent
      @escape-key-down="onEscape"
    >
      <DialogHeader>
        <DialogTitle>{{ pluginId ? t('Upload Plugin Update') : t('Upload New Plugin') }}</DialogTitle>
        <DialogDescription>
          {{ pluginId ? t('plugin-upload-update-help', { id: pluginId }) : t('plugin-upload-new-help') }}
        </DialogDescription>
      </DialogHeader>
      <div class="grid gap-4">
        <div class="grid gap-1">
          <span class="text-sm font-medium">{{ t('Plugin Package') }}</span>
          <FileUploadField
            v-model="file"
            accept=".tgz"
            data-test="plugin-upload-file"
          />
        </div>
        <UploadProgress
          v-if="phase !== 'idle'"
          :phase="phase"
          :pct="pct"
          :message="phase === 'server' ? t('Installing the plugin...') : message || undefined"
        />
        <p
          v-if="newDone"
          class="text-sm text-muted-foreground"
          data-test="plugin-upload-inactive"
        >
          {{ t('plugin-upload-inactive', { id: uploadedId }) }}
        </p>
      </div>
      <DialogFooter>
        <template v-if="newDone">
          <Button
            variant="outline"
            data-test="plugin-upload-close"
            @click="open = false"
          >
            {{ t('Close') }}
          </Button>
          <Button
            variant="outline"
            data-test="plugin-upload-open"
            @click="openIt"
          >
            <ExternalLink class="size-4" />{{ t('Open plugin') }}
          </Button>
          <Button
            data-test="plugin-upload-activate"
            @click="activateIt"
          >
            <Power class="size-4" />{{ t('Activate') }}
          </Button>
        </template>
        <template v-else>
          <Button
            variant="outline"
            data-test="plugin-upload-cancel"
            @click="open = false"
          >
            {{ phase === 'done' ? t('Close') : t('Cancel') }}
          </Button>
          <Button
            v-if="phase !== 'done'"
            :disabled="!canUpload"
            data-test="plugin-upload-submit"
            @click="submit"
          >
            <UploadCloud class="size-4" />{{ t('Upload') }}
          </Button>
        </template>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
