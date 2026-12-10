import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { AxiosError } from 'axios'
import { usePolling } from '@/composables/usePolling'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('usePolling', () => {
  it('polls immediately then every interval', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const p = usePolling(fn, { intervalMs: 1000 })
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(p.running.value).toBe(true)
    p.stop()
    expect(p.running.value).toBe(false)
  })
  it('immediate:false waits one interval', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const p = usePolling(fn, { intervalMs: 1000, immediate: false })
    p.start()
    await vi.advanceTimersByTimeAsync(999)
    expect(fn).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(fn).toHaveBeenCalledTimes(1)
    p.stop()
  })
  it('re-start keeps a single loop', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const p = usePolling(fn, { intervalMs: 1000 })
    p.start()
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(3000)
    expect(fn).toHaveBeenCalledTimes(4)
    p.stop()
  })
  it('does not overlap a slow call', async () => {
    let calls = 0
    const fn = vi.fn(() => { calls++; return new Promise<void>((r) => setTimeout(r, 2500)) })
    const p = usePolling(fn, { intervalMs: 1000 })
    p.start()
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls).toBe(1)
    p.stop()
  })
  it('stops on scope dispose', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const scope = effectScope()
    const p = scope.run(() => usePolling(fn, { intervalMs: 1000 }))!
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    scope.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(p.running.value).toBe(false)
  })
  it('paused skips calls but keeps the loop', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const paused = ref(true)
    const p = usePolling(fn, { intervalMs: 1000, paused })
    p.start()
    await vi.advanceTimersByTimeAsync(3000)
    expect(fn).not.toHaveBeenCalled()
    paused.value = false
    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(1)
    p.stop()
  })
  it('backs off on errors (x2, capped) and recovers', async () => {
    const fn = vi.fn().mockRejectedValue(new AxiosError('net', 'ERR_NETWORK'))
    const p = usePolling(fn, { intervalMs: 1000, maxBackoffMs: 4000 })
    p.start()
    await vi.advanceTimersByTimeAsync(0) // call 1 fails -> next in 2000
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1) // call 2 -> next in 4000
    expect(fn).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(4000) // call 3 -> capped 4000
    expect(fn).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(4000)
    expect(fn).toHaveBeenCalledTimes(4)
    expect(p.running.value).toBe(true)
    fn.mockResolvedValue(undefined)
    await vi.advanceTimersByTimeAsync(4000) // call 5 ok -> back to 1000
    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(6)
    p.stop()
  })
  it('stop during an in-flight call prevents rescheduling', async () => {
    const fn = vi.fn(() => new Promise<void>((r) => setTimeout(r, 500)))
    const p = usePolling(fn, { intervalMs: 1000 })
    p.start()
    await vi.advanceTimersByTimeAsync(100)
    p.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('restart while a call is in flight never overlaps it', async () => {
    let active = 0
    let maxActive = 0
    let release!: () => void
    const fn = vi.fn(() => {
      active++
      maxActive = Math.max(maxActive, active)
      return new Promise<void>((r) => { release = () => { active--; r() } })
    })
    const p = usePolling(fn, { intervalMs: 1000 })
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(1)
    p.start()
    await vi.advanceTimersByTimeAsync(500)
    expect(fn).toHaveBeenCalledTimes(1)
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(2)
    release()
    expect(maxActive).toBe(1)
    p.stop()
  })
  it('non-network errors keep the interval and call onError', async () => {
    const onError = vi.fn()
    const err = new AxiosError('boom', 'ERR_BAD_RESPONSE', undefined, undefined, { status: 500 } as never)
    const fn = vi.fn().mockRejectedValue(err)
    const p = usePolling(fn, { intervalMs: 1000, onError })
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(3)
    expect(onError).toHaveBeenCalledTimes(3)
    p.stop()
  })
  it('a throwing onError does not kill the loop', async () => {
    const onError = vi.fn(() => { throw new Error('handler broke') })
    const fn = vi.fn().mockRejectedValue(new Error('x'))
    const p = usePolling(fn, { intervalMs: 1000, onError })
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenCalledTimes(2)
    expect(p.running.value).toBe(true)
    p.stop()
  })
})
