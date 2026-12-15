<script setup lang="ts">
import { computed, h, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ColumnDef } from '@tanstack/vue-table'
import { Play } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import DataTable from '@/components/app/DataTable.vue'
import DataTableToolbar from '@/components/app/DataTableToolbar.vue'
import DateRangeSelect from '@/components/app/DateRangeSelect.vue'
import MediaPlayer from '@/components/app/MediaPlayer.vue'
import { getLongOperation } from '@/api/longOperations'
import { downloadRecording, getRecordingVideoUrl, listRecordings, prepareRecording, type RecordingRow } from '@/api/recordings'
import { usePolling } from '@/composables/usePolling'
import { saveBlob } from '@/lib/download'
import type { DateRange } from '@/lib/dateRanges'
import { formatDateTime } from '@/lib/format'
import { toServerQuery, type TableState } from '@/lib/tableQuery'
import { SIZES, fromTableState, legacyId, restoreRange, toTableState, type Opts } from './state'

const options = defineModel<Opts>('options', { required: true })
const search = defineModel<string>('search', { required: true })
const rangeId = defineModel<string>('rangeId', { required: true })
const from = defineModel<string>('from', { required: true })
const to = defineModel<string>('to', { required: true })
const { t } = useI18n()
const TOAST = { duration: 2000 }

// ---- list -------------------------------------------------------------------------------------------------
const rows = ref<RecordingRow[]>([])
const total = ref(0)
const loading = ref(false)

const range = computed<DateRange>(() => ({ ...restoreRange(rangeId.value, from.value, to.value), from: from.value, to: to.value }))
const state = computed(() => toTableState(options.value, search.value))
const query = computed(() => ({ from: from.value, to: to.value, ...toServerQuery(state.value) }))

// One request per distinct query; a stale reply never overwrites a newer one.
let seq = 0
watch(
  () => JSON.stringify(query.value),
  async () => {
    const mine = ++seq
    loading.value = true
    try {
      const d = await listRecordings(query.value)
      if (mine !== seq) return
      if (Number(d.status) === 1) {
        rows.value = d.results
        total.value = d.count
      }
    } catch {
      /* network failures surface through the shell's network dialog */
    } finally {
      if (mine === seq) loading.value = false
    }
  },
  { immediate: true },
)

function onRange(r: DateRange) {
  rangeId.value = legacyId(r.preset)
  from.value = r.from ?? from.value
  to.value = r.to ?? to.value
  options.value = { ...options.value, page: 1 }
}
function onState(s: TableState | undefined) {
  if (s) options.value = fromTableState(s)
}
function onSearch(q: string) {
  if (q === search.value) return
  search.value = q
  options.value = { ...options.value, page: 1 }
}

const personal = (r: RecordingRow) => r.session_history?.user
const columns = computed<ColumnDef<RecordingRow>[]>(() => [
  { id: 'start_time', accessorFn: (r) => r.start_time, header: t('Start'), cell: (c) => h('span', formatDateTime(c.getValue<string>())) },
  { id: 'end_time', accessorFn: (r) => r.end_time, header: t('End'), cell: (c) => h('span', formatDateTime(c.getValue<string>())) },
  { id: 'active_seconds', accessorFn: (r) => r.active_seconds, header: t('Seconds') },
  { id: 'session_history.email', accessorFn: (r) => r.session_history?.email, header: t('Email') },
  // Sorting by the nested user is not possible server-side (inv §4.3), so these two are not sortable.
  { id: 'session_history.user.firstname', accessorFn: (r) => personal(r)?.firstname, header: t('First Name'), enableSorting: false },
  { id: 'session_history.user.lastname', accessorFn: (r) => personal(r)?.lastname, header: t('Last Name'), enableSorting: false },
  { id: 'session_history.device_id', accessorFn: (r) => r.session_history?.device_id, header: t('Device ID') },
  { id: 'session_history.devicename', accessorFn: (r) => r.session_history?.devicename, header: t('Device Name') },
  { id: 'actions', header: () => t('Actions'), enableSorting: false },
])

// ---- playback ---------------------------------------------------------------------------------------------
const current = ref<RecordingRow>()
const preparing = ref(false)
const playing = ref(false)
let opToken = ''
let attempt = 0

const poll = usePolling(
  async () => {
    const mine = attempt
    let status: number
    try {
      status = Number((await getLongOperation(opToken)).status)
    } catch {
      return failPrepare(mine)
    }
    if (mine !== attempt) return
    if (status === 50 || status === 2) return
    if (status === 1) return void ready(mine)
    failPrepare(mine)
  },
  { intervalMs: 1000, immediate: false },
)

function failPrepare(mine: number) {
  if (mine !== attempt) return
  poll.stop()
  preparing.value = false
  toast.error(t('Error'), TOAST)
}
/** Signed, short-lived link for the player (never the admin token in a URL); null when it cannot be had. */
async function fetchVideoUrl(r: RecordingRow): Promise<string | null> {
  try {
    return (await getRecordingVideoUrl(r.session_id, r.start_time))?.url ?? null
  } catch {
    return null
  }
}
/** Prepared (status 1): ask for the video link, then open the player. */
async function ready(mine: number) {
  if (mine !== attempt) return
  poll.stop()
  const r = current.value
  const url = r ? await fetchVideoUrl(r) : null
  if (mine !== attempt) return
  if (!url) return failPrepare(mine)
  videoSrc.value = url
  retried = false
  resumeAt = 0
  preparing.value = false
  playing.value = true
}
function cancelPrepare() {
  attempt++
  poll.stop()
  preparing.value = false
}

async function play(row: RecordingRow) {
  const mine = ++attempt
  poll.stop()
  current.value = row
  playing.value = false
  preparing.value = true
  try {
    const d = await prepareRecording(row.session_id, row.start_time)
    if (mine !== attempt) return
    const status = Number(d.status)
    if (status === 1) return await ready(mine)
    if (status === 2 && d.notifToken) {
      opToken = d.notifToken
      poll.start()
      return
    }
    failPrepare(mine)
  } catch {
    failPrepare(mine)
  }
}

// ---- video link expiry ------------------------------------------------------------------------------------
// The link expires (~1 h). On a media error the player asks for a fresh link once and resumes where it was; if the
// fresh link fails too, the player's own error state stays ("Video Load Failed"). `playerKey` rebuilds the player.
const videoSrc = ref('')
const playerKey = ref(0)
let retried = false
let refreshing = false
let resumeAt = 0

async function onMediaError(e: Event) {
  const video = e.target
  if (!(video instanceof HTMLVideoElement) || !video.getAttribute('src')) return // not ours / the player tearing down
  if (!playing.value || refreshing || retried) return
  // an expired/refused link surfaces as a network (2) or "source not supported" (4) error; a decode error (3) of a
  // corrupt file would only loop (new link, rebuild, same error)
  const code = video.error?.code
  if (code !== 2 && code !== 4) return // MEDIA_ERR_NETWORK, MEDIA_ERR_SRC_NOT_SUPPORTED
  const r = current.value
  if (!r) return
  retried = true
  refreshing = true
  const mine = attempt
  const at = video.currentTime || 0
  const url = await fetchVideoUrl(r)
  refreshing = false
  if (mine !== attempt || !playing.value || !url) return
  resumeAt = at
  videoSrc.value = url
  playerKey.value++
}
function onMediaLoaded(e: Event) {
  const video = e.target
  if (!(video instanceof HTMLVideoElement)) return
  // the fresh link works: a later expiry (viewing longer than the link's life) may refresh again
  retried = false
  if (resumeAt <= 0) return
  video.currentTime = resumeAt
  resumeAt = 0
}

async function download() {
  const r = current.value
  if (!r) return
  try {
    const blob = await downloadRecording(r.session_id, r.start_time)
    saveBlob(blob, `recording_${r.session_history?.email ?? ''}_${r.start_time}.mp4`)
  } catch {
    toast.error(t('Download Error'), TOAST)
  }
}

onBeforeUnmount(() => {
  attempt++
  playing.value = false // unmounts <MediaPlayer>, which destroys the player
})
watch(playing, (v) => {
  if (!v) videoSrc.value = ''
})
</script>

<template>
  <div data-test="recordings-view">
    <DataTable
      :columns="columns"
      :data="rows"
      mode="server"
      :total="total"
      :loading="loading"
      :page-size-options="SIZES"
      :row-key="(r: RecordingRow) => `${r.session_id}/${r.start_time}`"
      :state="state"
      data-test="recordings"
      @update:state="onState"
    >
      <template #toolbar>
        <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
          <DateRangeSelect
            :model-value="range"
            data-test="recordings-range"
            @update:model-value="onRange"
          />
          <DataTableToolbar
            :model-value="search"
            data-test="recordings"
            :min-length="2"
            @update:model-value="onSearch"
          />
        </div>
      </template>
      <template #cell-actions="{ row }">
        <Button
          variant="ghost"
          size="icon"
          :aria-label="t('Play Recording')"
          data-test="recordings-play"
          @click.stop="play(row)"
        >
          <Play class="size-4" />
        </Button>
      </template>
    </DataTable>

    <Dialog :open="preparing">
      <DialogContent
        class="max-w-sm"
        :show-close-button="false"
        data-test="recordings-preparing"
        @escape-key-down.prevent
        @pointer-down-outside.prevent
        @interact-outside.prevent
      >
        <DialogHeader>
          <DialogTitle>{{ t('Preparing recording video') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ t('Preparing recording video') }}
          </DialogDescription>
        </DialogHeader>
        <div
          class="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          :aria-label="t('Preparing recording video')"
        >
          <div class="h-full w-1/3 animate-pulse rounded-full bg-primary" />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            data-test="recordings-preparing-cancel"
            @click="cancelPrepare"
          >
            {{ t('Cancel') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog
      :open="playing"
      @update:open="(v: boolean) => { if (!v) playing = false }"
    >
      <DialogContent
        class="max-h-[90vh] overflow-y-auto sm:max-w-[700px]"
        data-test="recordings-player"
      >
        <DialogHeader>
          <DialogTitle>{{ t('Play Recording') }}</DialogTitle>
          <DialogDescription class="sr-only">
            {{ current?.session_history?.email }}
          </DialogDescription>
        </DialogHeader>
        <!-- v-if: closing the dialog unmounts the player, which destroys it. -->
        <!-- Media events do not bubble: the capture phase sees the player's <video> errors and metadata. -->
        <div
          @error.capture="onMediaError"
          @loadedmetadata.capture="onMediaLoaded"
        >
          <MediaPlayer
            v-if="playing && current && videoSrc"
            :key="playerKey"
            :src="videoSrc"
            :start-time="current.start_time"
            :download-label="t('Download')"
            @download="download"
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            data-test="recordings-player-close"
            @click="playing = false"
          >
            {{ t('Close') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
