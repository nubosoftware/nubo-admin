import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { useTheme } from '@/composables/useTheme'

const KEY = 'nubo-admin-theme'

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
})

describe('useTheme', () => {
  it('defaults to light with empty storage', async () => {
    const { mode, isDark } = useTheme()
    await nextTick()
    expect(mode.value).toBe('light')
    expect(isDark.value).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it("toggle persists 'dark' under nubo-admin-theme", async () => {
    const { mode, isDark, toggle } = useTheme()
    toggle()
    await nextTick()
    expect(mode.value).toBe('dark')
    expect(isDark.value).toBe(true)
    expect(localStorage.getItem(KEY)).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('reads stored dark on init', async () => {
    localStorage.setItem(KEY, 'dark')
    const { mode, isDark } = useTheme()
    await nextTick()
    expect(mode.value).toBe('dark')
    expect(isDark.value).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })
})
