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
  it('minLength 2 (server searches): a 1-char query is not sent, fires for 0', async () => {
    const src = ref(''); const fn = vi.fn()
    useDebouncedSearch(src, fn)
    src.value = 'a'; await nextTick(); vi.advanceTimersByTime(500)
    expect(fn).not.toHaveBeenCalled()
    src.value = 'ab'; await nextTick(); vi.advanceTimersByTime(300)
    expect(fn).toHaveBeenLastCalledWith('ab')
    src.value = ''; await nextTick(); vi.advanceTimersByTime(300)
    expect(fn).toHaveBeenLastCalledWith('')
  })
  it('minLength 2: shrinking "ab" -> "a" clears the filter instead of keeping "ab" (GAP-A20)', async () => {
    const src = ref(''); const fn = vi.fn()
    useDebouncedSearch(src, fn, { minLength: 2 })
    src.value = 'ab'; await nextTick(); vi.advanceTimersByTime(300)
    src.value = 'a'; await nextTick(); vi.advanceTimersByTime(300)
    expect(fn.mock.calls).toEqual([['ab'], ['']])
    // an initial (already applied) long query counts as sent too
    const src2 = ref('abc'); const fn2 = vi.fn()
    useDebouncedSearch(src2, fn2)
    src2.value = 'a'; await nextTick(); vi.advanceTimersByTime(300)
    expect(fn2).toHaveBeenCalledWith('')
  })
  it('minLength 1 (client tables): every value is sent, also when shrinking', async () => {
    const src = ref(''); const fn = vi.fn()
    useDebouncedSearch(src, fn, { minLength: 1 })
    for (const v of ['a', 'ab', 'a', '']) {
      src.value = v; await nextTick(); vi.advanceTimersByTime(300)
    }
    expect(fn.mock.calls).toEqual([['a'], ['ab'], ['a'], ['']])
  })
})
