import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, nextTick, ref } from 'vue'
import { useFramePlayback } from '../useFramePlayback'

function setup(ts: number[]) {
  const timestamps = ref(ts)
  const displayed = ref<number | null>(0)
  const scope = effectScope()
  const p = scope.run(() => {
    const index = ref(0)
    const ready = computed(() => displayed.value === index.value)
    return useFramePlayback({ timestamps, ready, index })
  })!
  /** The player shows the current frame (image loaded or failed). */
  const show = async () => {
    displayed.value = p.index.value
    await nextTick()
  }
  return { p, scope, timestamps, displayed, show }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

describe('useFramePlayback', () => {
  it('steps with prev/next/seek, clamped to the frames', () => {
    const { p } = setup([0, 1000, 2000])
    p.prev()
    expect(p.index.value).toBe(0)
    p.next()
    p.next()
    p.next()
    expect(p.index.value).toBe(2)
    p.seek(1)
    expect(p.index.value).toBe(1)
    p.seek(99)
    expect(p.index.value).toBe(2)
    p.seek(-4)
    expect(p.index.value).toBe(0)
  })

  it('plays with the real gap between frames, clamped to 200 ms .. 10 s, and stops at the last frame', async () => {
    const { p, show } = setup([0, 50, 30_000, 33_000])
    p.play()
    expect(p.playing.value).toBe(true)
    // gap 50 ms → 200 ms
    vi.advanceTimersByTime(199)
    expect(p.index.value).toBe(0)
    vi.advanceTimersByTime(1)
    expect(p.index.value).toBe(1)
    await show()
    // gap 29.95 s → 10 s
    vi.advanceTimersByTime(9_999)
    expect(p.index.value).toBe(1)
    vi.advanceTimersByTime(1)
    expect(p.index.value).toBe(2)
    await show()
    vi.advanceTimersByTime(3_000)
    expect(p.index.value).toBe(3)
    await show()
    expect(p.playing.value).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for the frame to load before timing the next step', async () => {
    const { p, show } = setup([0, 1000, 2000])
    p.play()
    vi.advanceTimersByTime(1000)
    expect(p.index.value).toBe(1)
    // frame 1 not loaded yet: no step however long we wait
    vi.advanceTimersByTime(60_000)
    expect(p.index.value).toBe(1)
    await show()
    vi.advanceTimersByTime(999)
    expect(p.index.value).toBe(1)
    vi.advanceTimersByTime(1)
    expect(p.index.value).toBe(2)
  })

  it('pause stops; toggle; play at the last frame restarts from the first; one frame never plays', async () => {
    const { p, show } = setup([0, 1000])
    p.toggle()
    expect(p.playing.value).toBe(true)
    p.toggle()
    expect(p.playing.value).toBe(false)
    vi.advanceTimersByTime(5000)
    expect(p.index.value).toBe(0)
    p.seek(1)
    await show()
    p.play()
    expect(p.index.value).toBe(0)
    expect(p.playing.value).toBe(true)

    const one = setup([0])
    one.p.play()
    expect(one.p.playing.value).toBe(false)
  })

  it('a step while playing restarts the timer from the new frame', async () => {
    const { p, show } = setup([0, 5000, 6000, 9000])
    p.play()
    vi.advanceTimersByTime(3000)
    p.next() // frame 1, not loaded
    await show()
    vi.advanceTimersByTime(999)
    expect(p.index.value).toBe(1)
    vi.advanceTimersByTime(1)
    expect(p.index.value).toBe(2)
  })

  it('the clock interpolates between frames while playing and shows the frame time when paused', async () => {
    const base = new Date(2026, 0, 1, 12, 0, 0).getTime()
    const { p, show } = setup([base, base + 5000])
    expect(p.clock.value).toBe(base)
    p.play()
    await show()
    vi.advanceTimersByTime(2000)
    expect(p.clock.value).toBe(base + 2000)
    p.pause()
    expect(p.clock.value).toBe(base)
  })

  it('clamps the index when the frame list shrinks, and clears every timer when the scope ends', async () => {
    const { p, scope, timestamps } = setup([0, 1000, 2000, 3000])
    p.seek(3)
    timestamps.value = [0, 1000]
    await nextTick()
    expect(p.index.value).toBe(1)
    p.seek(0)
    p.play()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
    expect(p.playing.value).toBe(false)
  })
})
