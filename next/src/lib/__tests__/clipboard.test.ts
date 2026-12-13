import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from '@/lib/clipboard'

const setClipboard = (v: unknown) => Object.defineProperty(navigator, 'clipboard', { value: v, configurable: true })

afterEach(() => {
  setClipboard(undefined)
})

describe('copyText', () => {
  it('uses the Clipboard API when present', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    setClipboard({ writeText })
    document.execCommand = vi.fn(() => true)
    expect(await copyText('abc')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc')
    expect(document.execCommand).not.toHaveBeenCalled()
  })

  it('falls back to execCommand when the API is missing or rejects; removes its textarea', async () => {
    setClipboard(undefined)
    document.execCommand = vi.fn(() => true)
    expect(await copyText('x')).toBe(true)
    setClipboard({ writeText: vi.fn(() => Promise.reject(new Error('denied'))) })
    expect(await copyText('y')).toBe(true)
    expect(document.execCommand).toHaveBeenCalledTimes(2)
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('false when both fail', async () => {
    setClipboard(undefined)
    document.execCommand = vi.fn(() => {
      throw new Error('nope')
    })
    expect(await copyText('z')).toBe(false)
    document.execCommand = vi.fn(() => false)
    expect(await copyText('z')).toBe(false)
  })
})
