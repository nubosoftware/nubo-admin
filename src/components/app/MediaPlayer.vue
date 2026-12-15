<script setup lang="ts">
// Video player (artplayer 4.3.7) with a clock overlay (`startTime + currentTime`), fullscreen, screenshot and a
// download control. The player is created once the container exists and is always destroyed on unmount or when
// `src` changes (old page: created after a 1 s timeout, never destroyed on close; inv §4.7-5/7).
// `src` is a signed, recording-scoped link (a <video> element cannot send headers; no admin token in URLs, M6 M7).
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Artplayer from 'artplayer'
import { dateTimeSeconds } from '@/lib/format'

const props = defineProps<{ src: string; startTime: string; downloadLabel: string }>()
const emit = defineEmits<{ download: [] }>()

const container = ref<HTMLElement>()
let art: Artplayer | null = null

const DOWNLOAD_ICON =
  '<svg class="art-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'

function destroy() {
  if (!art) return
  // artplayer's destroy() only removes the DOM: release the media first so the (signed-link) range request ends now.
  const video = art.template?.$video as HTMLVideoElement | undefined
  if (video) {
    try {
      video.pause()
      video.removeAttribute('src')
      video.load()
    } catch {
      /* best effort */
    }
  }
  art.destroy()
  art = null
}

function create() {
  if (!container.value) return
  const stamp = document.createElement('div')
  stamp.textContent = dateTimeSeconds(props.startTime)
  const startMs = new Date(props.startTime).getTime()
  const player = new Artplayer({
    container: container.value,
    url: props.src,
    autoplay: true,
    autoSize: true,
    fullscreen: true,
    screenshot: true,
    layers: [
      {
        name: 'timestamp',
        html: stamp,
        style: { position: 'absolute', top: '20px', right: '20px', opacity: '.9', backgroundColor: '#000000', padding: '2px 6px', borderRadius: '4px' } as Partial<CSSStyleDeclaration> as CSSStyleDeclaration,
      },
    ],
    controls: [
      {
        position: 'right',
        html: DOWNLOAD_ICON,
        tooltip: props.downloadLabel,
        click: () => emit('download'),
      },
    ],
  }, () => {})
  player.on('video:timeupdate', () => {
    stamp.textContent = dateTimeSeconds(new Date(startMs + player.currentTime * 1000))
  })
  art = player
}

onMounted(create)
watch(() => [props.src, props.startTime], () => {
  destroy()
  create()
})
onBeforeUnmount(destroy)
</script>

<template>
  <div
    ref="container"
    class="aspect-[4/3] w-full overflow-hidden rounded-md bg-black"
    data-test="mediaplayer"
  />
</template>
