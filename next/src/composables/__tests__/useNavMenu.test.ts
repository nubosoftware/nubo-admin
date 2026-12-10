import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/api/client', () => ({ api: { get: vi.fn().mockResolvedValue({ status: 1, showActiveDirectory: false }) } }))

import { useNavMenu } from '@/composables/useNavMenu'
import { useSessionStore } from '@/stores/session'

beforeEach(() => {
  setActivePinia(createPinia())
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = { '/': 'rw' }
  s.mainDomain = 'a.com'
})
afterEach(() => {
  delete window.customDisabledMenuItems
})

const keys = (m: ReturnType<typeof useNavMenu>) => m.value.flatMap((g) => g.items.map((i) => i.key))

describe('useNavMenu site customisations', () => {
  it('shows Logs without a customisation', () => {
    expect(keys(useNavMenu())).toContain('Logs')
  })
  it('hides items listed in window.customDisabledMenuItems set before boot', () => {
    window.customDisabledMenuItems = ['Logs']
    expect(keys(useNavMenu())).not.toContain('Logs')
  })
})
