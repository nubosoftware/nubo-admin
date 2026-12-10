import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

interface Inst {
  option: Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  handlers: Record<string, () => void>
  currentTime: number
  destroy: ReturnType<typeof vi.fn>
}
const instances: Inst[] = []
vi.mock('artplayer', () => ({
  default: class {
    option: Inst['option']
    handlers: Inst['handlers'] = {}
    currentTime = 0
    destroy = vi.fn()
    constructor(option: Inst['option']) {
      this.option = option
      instances.push(this as unknown as Inst)
    }
    on(ev: string, fn: () => void) {
      this.handlers[ev] = fn
    }
  },
}))

import MediaPlayer from '@/components/app/MediaPlayer.vue'
import { dateTimeSeconds } from '@/lib/format'

const START = '2026-01-02T10:00:00.000Z'
const mk = (props: Record<string, unknown> = {}) =>
  mount(MediaPlayer, { props: { src: '/api/x.mp4?adminLoginToken=t', startTime: START, downloadLabel: 'Download', ...props }, attachTo: document.body })

beforeEach(() => {
  instances.length = 0
  document.body.innerHTML = ''
})

describe('MediaPlayer', () => {
  it('creates the player on mount in its own container with the url, fullscreen, screenshot and a download control', () => {
    const w = mk()
    expect(instances).toHaveLength(1)
    const o = instances[0].option
    expect(o.container).toBe(w.find('[data-test="mediaplayer"]').element)
    expect(o.url).toBe('/api/x.mp4?adminLoginToken=t')
    expect(o.autoplay).toBe(true)
    expect(o.fullscreen).toBe(true)
    expect(o.screenshot).toBe(true)
    expect(o.controls[0].position).toBe('right')
  })

  it('shows start_time first, then start_time + currentTime on every timeupdate', () => {
    mk()
    const inst = instances[0]
    const layer = inst.option.layers[0]
    const el = layer.html as HTMLElement
    expect(el.textContent).toBe(dateTimeSeconds(START))
    inst.currentTime = 65
    inst.handlers['video:timeupdate']()
    expect(el.textContent).toBe(dateTimeSeconds(new Date(new Date(START).getTime() + 65_000)))
  })

  it('emits download from the control', () => {
    const w = mk()
    instances[0].option.controls[0].click()
    expect(w.emitted('download')).toHaveLength(1)
  })

  it('destroys the player on unmount', () => {
    const w = mk()
    w.unmount()
    expect(instances[0].destroy).toHaveBeenCalledTimes(1)
  })

  it('rebuilds when only startTime changes', async () => {
    const w = mk()
    await w.setProps({ startTime: '2026-02-02T10:00:00.000Z' })
    expect(instances).toHaveLength(2)
    expect(instances[0].destroy).toHaveBeenCalledTimes(1)
  })

  it('rebuilds (destroying the old one) when src changes, and never leaks', async () => {
    const w = mk()
    await w.setProps({ src: '/api/y.mp4' })
    await nextTick()
    expect(instances[0].destroy).toHaveBeenCalledTimes(1)
    expect(instances).toHaveLength(2)
    expect(instances[1].option.url).toBe('/api/y.mp4')
    w.unmount()
    expect(instances[1].destroy).toHaveBeenCalledTimes(1)
    expect(instances[0].destroy).toHaveBeenCalledTimes(1)
  })
})
