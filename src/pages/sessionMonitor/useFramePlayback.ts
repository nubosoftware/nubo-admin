import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'

export interface FramePlaybackOptions {
  /** Frame times (epoch ms), ascending; the frame count is its length. */
  timestamps: Ref<number[]>
  /** True when the current frame is on screen (its image loaded or failed): playback waits for it. */
  ready: Ref<boolean>
  /** Optional external index ref (e.g. a v-model). */
  index?: Ref<number>
  minDelayMs?: number
  maxDelayMs?: number
  /** Clock refresh while playing. */
  tickMs?: number
}

/**
 * Frame replay timing (inv §2.4, the old player's rules): the next frame comes after the real gap between the two
 * frames, clamped to 200 ms .. 10 s, counted from the moment the current frame is on screen (a slow image never makes
 * frames skip). Stops at the last frame; play at the last frame starts over. `clock` interpolates the replay time
 * between frames while playing. Every timer is cleared when the calling scope ends.
 */
export function useFramePlayback(opts: FramePlaybackOptions) {
  const minDelay = opts.minDelayMs ?? 200
  const maxDelay = opts.maxDelayMs ?? 10_000
  const tickMs = opts.tickMs ?? 1000
  const index = opts.index ?? ref(0)
  const playing = ref(false)
  const count = computed(() => opts.timestamps.value.length)

  let timer: ReturnType<typeof setTimeout> | null = null
  let ticker: ReturnType<typeof setInterval> | null = null
  // When the current frame appeared (for the clock), and "now" refreshed by the ticker.
  const shownAt = ref<number | null>(null)
  const now = ref(Date.now())

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const stopTicker = () => {
    if (ticker !== null) clearInterval(ticker)
    ticker = null
  }

  function delayAfter(i: number): number {
    const ts = opts.timestamps.value
    const gap = (ts[i + 1] ?? NaN) - (ts[i] ?? NaN)
    if (Number.isNaN(gap)) return 1000
    return Math.min(maxDelay, Math.max(minDelay, gap))
  }

  function schedule() {
    clearTimer()
    if (!playing.value) return
    if (index.value >= count.value - 1) return pause()
    if (!opts.ready.value) return // resumed by the `ready` watcher
    timer = setTimeout(() => {
      timer = null
      index.value = Math.min(index.value + 1, count.value - 1)
      schedule()
    }, delayAfter(index.value))
  }

  function play() {
    if (count.value <= 1) return
    if (index.value >= count.value - 1) index.value = 0
    playing.value = true
    now.value = Date.now()
    if (opts.ready.value) shownAt.value = now.value
    stopTicker()
    ticker = setInterval(() => (now.value = Date.now()), tickMs)
    schedule()
  }

  function pause() {
    playing.value = false
    clearTimer()
    stopTicker()
  }

  const toggle = () => (playing.value ? pause() : play())

  function seek(i: number) {
    const max = Math.max(0, count.value - 1)
    const next = Math.min(max, Math.max(0, Math.trunc(Number(i)) || 0))
    if (next === index.value) return
    index.value = next
    shownAt.value = null
    if (playing.value) schedule()
  }
  const next = () => seek(index.value + 1)
  const prev = () => seek(index.value - 1)

  watch(
    opts.ready,
    (r) => {
      if (!r) return
      now.value = Date.now()
      shownAt.value = now.value
      if (playing.value && timer === null) schedule()
    },
    { flush: 'sync' },
  )
  watch(count, (n) => {
    if (index.value > Math.max(0, n - 1)) index.value = Math.max(0, n - 1)
    if (n <= 1) pause()
  })

  /** Replay time: interpolated while playing (never past the next frame), else the frame's time. */
  const clock = computed<number>(() => {
    const ts = opts.timestamps.value
    const cur = ts[index.value] ?? NaN
    const nxt = ts[index.value + 1]
    if (!playing.value || shownAt.value === null || nxt === undefined || Number.isNaN(cur)) return cur
    return Math.min(cur + Math.max(0, now.value - shownAt.value), nxt)
  })

  onScopeDispose(pause)

  return { index, playing, count, clock, play, pause, toggle, seek, next, prev }
}

export type FramePlayback = ReturnType<typeof useFramePlayback>
