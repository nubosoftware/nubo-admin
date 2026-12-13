<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ImageOff, LoaderCircle, Maximize, Minimize, Pause, Play, SkipBack, SkipForward } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { getScreenshot } from '@/api/sessionMonitor'
import { createBlobCache } from '@/lib/blobCache'
import { formatFrameTime, type Frame } from './sessionView'
import { useFramePlayback } from './useFramePlayback'

/**
 * Replay of the recorded screenshots (inv §2.3, rulings §2.8-4..8/B7). Frames are fetched as blobs with the auth
 * header and shown through object URLs from an LRU (revoked on eviction and on unmount): no token in any URL. A
 * request id keeps a slow earlier frame from replacing a later one; the next frame is prefetched; a failed image shows
 * a placeholder. Keys (player focused): ←/→ step, Space plays/pauses. Fullscreen through the Fullscreen API (Esc
 * exits; nothing is set on document.body).
 */
const props = defineProps<{ frames: Frame[] }>()
const index = defineModel<number>('index', { default: 0 })
const playingModel = defineModel<boolean>('playing', { default: false })
const { t } = useI18n()

// ---- images -----------------------------------------------------------------------------------------------
const cache = createBlobCache(30)
const inflight = new Map<string, Promise<string>>()
const controllers = new Map<string, AbortController>()
let disposed = false
let req = 0
/** The frame whose URL is in `src` (its load/error event makes it the displayed one). */
let pending = -1

const src = ref<string | null>(null)
const failed = ref(false)
const loading = ref(false)
/** The frame on screen (loaded or failed); playback waits until it is the current one. */
const displayed = ref<number | null>(null)

function fetchKey(key: string): Promise<string> {
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  const running = inflight.get(key)
  if (running) return running
  const ctrl = new AbortController()
  controllers.set(key, ctrl)
  const p = getScreenshot(key, ctrl.signal)
    .then((blob) => {
      if (disposed) throw new Error('disposed')
      return cache.set(key, blob.type ? blob : new Blob([blob], { type: 'image/png' }))
    })
    .finally(() => {
      inflight.delete(key)
      controllers.delete(key)
    })
  inflight.set(key, p)
  return p
}

function load(i: number) {
  const mine = ++req
  const f = props.frames[i]
  if (!f) {
    src.value = null
    return
  }
  const nextKey = props.frames[i + 1]?.dataKey
  // Requests for frames we moved away from (scrubbing) are dropped; the current and the next one stay.
  for (const [k, c] of controllers) if (k !== f.dataKey && k !== nextKey) c.abort()
  failed.value = false
  loading.value = true
  fetchKey(f.dataKey).then(
    (url) => {
      if (mine !== req) return
      pending = i
      if (src.value === url) {
        displayed.value = i
        loading.value = false
      } else {
        src.value = url
      }
    },
    () => {
      if (mine !== req) return
      failed.value = true
      loading.value = false
      displayed.value = i
    },
  )
  if (nextKey && !cache.has(nextKey)) fetchKey(nextKey).catch(() => undefined)
}

function onLoad() {
  displayed.value = pending
  loading.value = false
}
function onError() {
  failed.value = true
  loading.value = false
  displayed.value = pending
}

// ---- playback ---------------------------------------------------------------------------------------------
const timestamps = computed(() => props.frames.map((f) => f.ts))
const ready = computed(() => displayed.value === index.value)
const playback = useFramePlayback({ timestamps, ready, index })
watch(playback.playing, (v) => (playingModel.value = v), { immediate: true })
watch(
  () => props.frames[index.value]?.dataKey,
  () => load(index.value),
  { immediate: true },
)

const total = computed(() => props.frames.length)
const timeText = computed(() => formatFrameTime(playback.clock.value))
const frameTime = computed(() => formatFrameTime(props.frames[index.value]?.ts ?? NaN))

function onSlider(e: Event) {
  playback.seek(Number((e.target as HTMLInputElement).value))
}

function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  const tag = el?.tagName
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (tag === 'INPUT') return // the slider steps by itself
    e.preventDefault()
    // Visual direction (as PageTabs): i18n sets <html dir> from the locale, so in RTL ← moves forward.
    const rtl = !!(e.currentTarget as HTMLElement | null)?.closest('[dir="rtl"]')
    const back = rtl ? 'ArrowRight' : 'ArrowLeft'
    if (e.key === back) playback.prev()
    else playback.next()
  } else if (e.key === ' ' || e.code === 'Space') {
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A') return // native activation
    e.preventDefault()
    playback.toggle()
  }
}

// ---- fullscreen -------------------------------------------------------------------------------------------
const container = ref<HTMLElement>()
const fsSupported = ref(false)
const isFullscreen = ref(false)

const onFsChange = () => {
  isFullscreen.value = !!container.value && document.fullscreenElement === container.value
}
async function toggleFullscreen() {
  try {
    if (isFullscreen.value) await document.exitFullscreen()
    else await container.value?.requestFullscreen()
  } catch {
    /* refused by the browser (no user gesture, iframe policy): stay as we are */
  }
}

onMounted(() => {
  fsSupported.value = typeof container.value?.requestFullscreen === 'function' && document.fullscreenEnabled !== false
  document.addEventListener('fullscreenchange', onFsChange)
})
onBeforeUnmount(() => {
  disposed = true
  req++
  document.removeEventListener('fullscreenchange', onFsChange)
  if (container.value && document.fullscreenElement === container.value) document.exitFullscreen?.().catch(() => undefined)
  for (const c of controllers.values()) c.abort()
  cache.clear()
})
</script>

<template>
  <div
    ref="container"
    tabindex="0"
    role="region"
    :aria-label="t('Replay')"
    :aria-roledescription="t('Replay')"
    :title="t('Arrow keys step through frames, Space plays or pauses')"
    class="flex flex-col overflow-hidden rounded-xl border bg-neutral-950 text-white outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    :class="isFullscreen && 'h-full justify-center rounded-none border-0'"
    data-test="sv-player"
    @keydown="onKey"
  >
    <div
      class="relative flex min-h-64 items-center justify-center"
      :class="isFullscreen ? 'flex-1' : ''"
    >
      <img
        v-if="src && !failed"
        :src="src"
        :alt="t('Screenshot at {time}', { time: frameTime })"
        class="block w-full object-contain"
        :class="isFullscreen ? 'max-h-[calc(100vh-7rem)]' : 'max-h-[70vh]'"
        data-test="sv-image"
        @load="onLoad"
        @error="onError"
      >
      <div
        v-if="failed"
        class="flex flex-col items-center gap-2 py-24 text-neutral-400"
        data-test="sv-image-error"
      >
        <ImageOff class="size-10" />
        <span class="text-sm">{{ t('Image not available') }}</span>
      </div>
      <LoaderCircle
        v-if="loading && !failed"
        class="absolute size-8 animate-spin text-neutral-300"
        :class="!src && 'static my-24'"
        :aria-label="t('Loading')"
        data-test="sv-loading"
      />

      <div class="pointer-events-none absolute start-3 top-3 flex flex-col gap-0.5 rounded-md bg-black/60 px-2 py-1 font-mono text-xs">
        <span data-test="sv-time">{{ timeText }}</span>
        <span data-test="sv-counter">{{ t('Frame {n} of {total}', { n: index + 1, total }) }}</span>
      </div>
      <div
        class="pointer-events-none absolute end-3 top-3 rounded-md bg-black/60 px-2 py-1 text-xs font-medium"
        data-test="sv-replay-label"
      >
        {{ t('Replay') }}
      </div>
    </div>

    <div class="flex flex-col gap-2 border-t border-white/10 px-3 py-2">
      <input
        type="range"
        min="0"
        :max="Math.max(0, total - 1)"
        step="1"
        :value="index"
        :disabled="total <= 1"
        :aria-label="t('Frame')"
        :aria-valuetext="t('Frame {n} of {total}', { n: index + 1, total })"
        class="w-full accent-sky-500"
        data-test="sv-slider"
        @input="onSlider"
      >
      <div class="flex items-center justify-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          class="text-white hover:bg-white/10 hover:text-white"
          :disabled="index <= 0"
          :aria-label="t('Previous frame')"
          :title="t('Previous frame')"
          data-test="sv-prev"
          @click="playback.prev()"
        >
          <SkipBack class="rtl:-scale-x-100" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          class="text-white hover:bg-white/10 hover:text-white"
          :disabled="total <= 1"
          :aria-label="playback.playing.value ? t('Pause') : t('Play')"
          :title="playback.playing.value ? t('Pause') : t('Play')"
          :data-playing="playback.playing.value"
          data-test="sv-play"
          @click="playback.toggle()"
        >
          <Pause v-if="playback.playing.value" />
          <Play v-else />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          class="text-white hover:bg-white/10 hover:text-white"
          :disabled="index >= total - 1"
          :aria-label="t('Next frame')"
          :title="t('Next frame')"
          data-test="sv-next"
          @click="playback.next()"
        >
          <SkipForward class="rtl:-scale-x-100" />
        </Button>
        <Button
          v-if="fsSupported"
          variant="ghost"
          size="icon-sm"
          class="ms-auto text-white hover:bg-white/10 hover:text-white"
          :aria-label="isFullscreen ? t('Exit full screen') : t('Full screen')"
          :title="isFullscreen ? t('Exit full screen') : t('Full screen')"
          :aria-pressed="isFullscreen"
          data-test="sv-fullscreen"
          @click="toggleFullscreen"
        >
          <Minimize v-if="isFullscreen" />
          <Maximize v-else />
        </Button>
      </div>
    </div>
  </div>
</template>
