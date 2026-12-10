import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useDebouncedSearch } from '@/composables/useDebouncedSearch'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useDebouncedSearch', () => {
  it('fires after 300 ms with the last value', async () => {
    const src = ref(''); const fn = vi.fn()
    useDebouncedSearch(src, fn)
    src.value = 'ab'; await nextTick()
    vi.advanceTimersByTime(299); expect(fn).not.toHaveBeenCalled()
    src.value = 'abc'; await nextTick()
    vi.advanceTimersByTime(299); expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1); expect(fn).toHaveBeenCalledOnce(); expect(fn).toHaveBeenCalledWith('abc')
  })
  it('ignores length 1, fires for 0', async () => {
    const src = ref('abc'); const fn = vi.fn()
    useDebouncedSearch(src, fn)
    src.value = 'a'; await nextTick(); vi.advanceTimersByTime(500)
    expect(fn).not.toHaveBeenCalled()
    src.value = ''; await nextTick(); vi.advanceTimersByTime(300)
    expect(fn).toHaveBeenCalledWith('')
  })
})
