import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const h = vi.hoisted(() => ({
  getScreenshot: vi.fn(),
}))
vi.mock('@/api/sessionMonitor', () => ({ getScreenshot: (...a: unknown[]) => h.getScreenshot(...a) }))

import FramePlayer from '../FramePlayer.vue'
import i18n from '@/i18n'
import type { Frame } from '../sessionView'

interface Deferred {
  resolve: (b: Blob) => void
  reject: (e: unknown) => void
  signal: AbortSignal
}
let pending: Record<string, Deferred[]>
let urlSeq = 0
const created: string[] = []
const revoked: string[] = []

const frames = (n: number, gap = 1000): Frame[] =>
  Array.from({ length: n }, (_, i) => ({ dataKey: `sess/f${i}.png`, ts: new Date(2026, 0, 1, 12, 0, 0).getTime() + i * gap }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 9, 0, 0))
  pending = {}
  urlSeq = 0
  created.length = 0
  revoked.length = 0
  h.getScreenshot.mockReset()
  h.getScreenshot.mockImplementation(
    (key: string, signal: AbortSignal) =>
      new Promise<Blob>((resolve, reject) => {
        ;(pending[key] ??= []).push({ resolve, reject, signal })
      }),
  )
  URL.createObjectURL = vi.fn(() => {
    const u = `blob:frame-${++urlSeq}`
    created.push(u)
    return u
  })
  URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u))
})

let w: VueWrapper
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
})

const png = () => new Blob(['x'], { type: 'image/png' })
async function answer(key: string, i = 0) {
  pending[key]![i]!.resolve(png())
  await flushPromises()
}
function mountPlayer(list: Frame[], props: Record<string, unknown> = {}) {
  w = mount(FramePlayer, { attachTo: document.body, props: { frames: list, ...props }, global: { plugins: [i18n] } })
  return w
}
const q = (s: string) => w.find(`[data-test="${s}"]`)
const img = () => q('sv-image')
const loadImg = async () => {
  await img().trigger('load')
  await flushPromises()
}

describe('FramePlayer images', () => {
  it('fetches the frame as a blob (auth header, no token in the URL), shows an object URL and prefetches the next frame', async () => {
    mountPlayer(frames(3))
    expect(h.getScreenshot).toHaveBeenCalledWith('sess/f0.png', expect.any(AbortSignal))
    expect(h.getScreenshot).toHaveBeenCalledWith('sess/f1.png', expect.any(AbortSignal))
    expect(h.getScreenshot).not.toHaveBeenCalledWith('sess/f2.png', expect.anything())
    expect(q('sv-loading').exists()).toBe(true)
    await answer('sess/f0.png')
    expect(img().attributes('src')).toBe('blob:frame-1')
    expect(img().attributes('src')).not.toMatch(/token|OAuth/i)
    expect(q('sv-replay-label').text()).toBe('Replay')
    expect(w.text()).not.toContain('REC')
    expect(q('sv-counter').text()).toBe('Frame 1 of 3')
    expect(q('sv-time').text()).toBe('2026-01-01 12:00:00')
  })

  it('a slow earlier frame never replaces a later one', async () => {
    mountPlayer(frames(3))
    await q('sv-next').trigger('click') // frame 1 (already being prefetched)
    await answer('sess/f1.png')
    expect(img().attributes('src')).toBe('blob:frame-1')
    await answer('sess/f0.png') // late reply for frame 0
    expect(img().attributes('src')).toBe('blob:frame-1')
    expect(q('sv-counter').text()).toBe('Frame 2 of 3')
  })

  it('stepping uses the cache; scrubbing away aborts requests for frames no longer needed', async () => {
    mountPlayer(frames(5))
    await answer('sess/f0.png')
    await answer('sess/f1.png')
    await w.find('[data-test="sv-slider"]').setValue('3')
    expect(pending['sess/f1.png']).toHaveLength(1)
    expect(pending['sess/f3.png']).toHaveLength(1)
    await w.find('[data-test="sv-slider"]').setValue('0')
    expect(pending['sess/f3.png']![0]!.signal.aborted).toBe(true)
    // frame 0 comes from the cache: no second request
    expect(pending['sess/f0.png']).toHaveLength(1)
    expect(img().attributes('src')).toBe('blob:frame-1')
  })

  it('a failed request or a broken image shows the placeholder', async () => {
    mountPlayer(frames(2))
    pending['sess/f0.png']![0]!.reject(new Error('404'))
    await flushPromises()
    expect(q('sv-image-error').text()).toContain('Image not available')
    await q('sv-next').trigger('click')
    await answer('sess/f1.png')
    expect(q('sv-image-error').exists()).toBe(false)
    await img().trigger('error')
    expect(q('sv-image-error').exists()).toBe(true)
  })

  it('revokes every object URL and drops requests on unmount', async () => {
    mountPlayer(frames(3))
    await answer('sess/f0.png')
    await answer('sess/f1.png')
    const sig = pending['sess/f0.png']![0]!.signal
    expect(created).toHaveLength(2)
    await q('sv-next').trigger('click')
    await q('sv-next').trigger('click')
    const f2 = pending['sess/f2.png']![0]!
    w.unmount()
    expect(revoked.sort()).toEqual(created.sort())
    expect(f2.signal.aborted).toBe(true)
    expect(sig.aborted).toBe(false) // finished earlier
    // a reply after unmount creates no URL
    f2.resolve(png())
    await flushPromises()
    expect(created).toHaveLength(2)
  })
})

describe('FramePlayer playback and keys', () => {
  it('plays with the real gap, waiting for each frame to load; emits index/playing', async () => {
    mountPlayer(frames(3, 3000))
    await answer('sess/f0.png')
    await answer('sess/f1.png')
    await loadImg()
    await q('sv-play').trigger('click')
    expect(q('sv-play').attributes('data-playing')).toBe('true')
    expect(w.emitted('update:playing')?.at(-1)).toEqual([true])
    vi.advanceTimersByTime(3000)
    await flushPromises()
    expect(q('sv-counter').text()).toBe('Frame 2 of 3')
    expect(w.emitted('update:index')?.at(-1)).toEqual([1])
    // frame 1's image not loaded yet: no further step
    vi.advanceTimersByTime(10_000)
    await flushPromises()
    expect(q('sv-counter').text()).toBe('Frame 2 of 3')
    await loadImg()
    await answer('sess/f2.png')
    vi.advanceTimersByTime(3000)
    await flushPromises()
    expect(q('sv-counter').text()).toBe('Frame 3 of 3')
    await loadImg()
    expect(q('sv-play').attributes('data-playing')).toBe('false')
  })

  it('←/→ step and Space plays/pauses when the player is focused; Space on a button is left to the button', async () => {
    mountPlayer(frames(3))
    const box = q('sv-player')
    await box.trigger('keydown', { key: 'ArrowRight' })
    expect(q('sv-counter').text()).toBe('Frame 2 of 3')
    await box.trigger('keydown', { key: 'ArrowLeft' })
    expect(q('sv-counter').text()).toBe('Frame 1 of 3')
    await box.trigger('keydown', { key: ' ', code: 'Space' })
    expect(q('sv-play').attributes('data-playing')).toBe('true')
    await q('sv-play').trigger('keydown', { key: ' ', code: 'Space' })
    expect(q('sv-play').attributes('data-playing')).toBe('true')
    await box.trigger('keydown', { key: ' ', code: 'Space' })
    expect(q('sv-play').attributes('data-playing')).toBe('false')
    // the slider handles its own arrows
    await q('sv-slider').trigger('keydown', { key: 'ArrowRight' })
    expect(q('sv-counter').text()).toBe('Frame 1 of 3')
  })

  it('in RTL (the document dir, set from the locale) ← is next and → is previous', async () => {
    document.documentElement.dir = 'rtl'
    try {
      mountPlayer(frames(3))
      const box = q('sv-player')
      await box.trigger('keydown', { key: 'ArrowLeft' })
      expect(q('sv-counter').text()).toBe('Frame 2 of 3')
      await box.trigger('keydown', { key: 'ArrowLeft' })
      expect(q('sv-counter').text()).toBe('Frame 3 of 3')
      await box.trigger('keydown', { key: 'ArrowRight' })
      expect(q('sv-counter').text()).toBe('Frame 2 of 3')
    } finally {
      document.documentElement.dir = ''
    }
  })

  it('buttons are disabled at the ends and with a single frame', async () => {
    mountPlayer(frames(1))
    expect(q('sv-prev').attributes('disabled')).toBeDefined()
    expect(q('sv-next').attributes('disabled')).toBeDefined()
    expect(q('sv-play').attributes('disabled')).toBeDefined()
    expect(q('sv-slider').attributes('disabled')).toBeDefined()
  })

  it('stops its timers on unmount', async () => {
    mountPlayer(frames(3))
    await answer('sess/f0.png')
    await loadImg()
    await q('sv-play').trigger('click')
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    w.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('FramePlayer fullscreen', () => {
  let fsEl: Element | null
  beforeEach(() => {
    fsEl = null
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsEl })
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    HTMLElement.prototype.requestFullscreen = vi.fn(async function (this: HTMLElement) {
      fsEl = this // eslint-disable-line @typescript-eslint/no-this-alias -- the element the stub made fullscreen
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    document.exitFullscreen = vi.fn(async () => {
      fsEl = null
      document.dispatchEvent(new Event('fullscreenchange'))
    })
  })
  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen
  })

  it('uses the Fullscreen API on the player; Esc (browser exit) is reflected; leaving exits and leaves body alone', async () => {
    mountPlayer(frames(2))
    await flushPromises()
    const before = document.body.getAttribute('style')
    await q('sv-fullscreen').trigger('click')
    await flushPromises()
    expect(HTMLElement.prototype.requestFullscreen).toHaveBeenCalledTimes(1)
    expect(fsEl).toBe(q('sv-player').element)
    expect(q('sv-fullscreen').attributes('aria-pressed')).toBe('true')
    // Esc: the browser leaves fullscreen and fires the event
    fsEl = null
    document.dispatchEvent(new Event('fullscreenchange'))
    await flushPromises()
    expect(q('sv-fullscreen').attributes('aria-pressed')).toBe('false')
    await q('sv-fullscreen').trigger('click')
    await flushPromises()
    w.unmount()
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1)
    expect(fsEl).toBeNull()
    expect(document.body.getAttribute('style')).toBe(before)
  })

  it('hides the button where the API is missing', async () => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen
    mountPlayer(frames(2))
    await flushPromises()
    expect(q('sv-fullscreen').exists()).toBe(false)
  })
})
