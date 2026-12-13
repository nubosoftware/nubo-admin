import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

const getDashboard = vi.fn()
vi.mock('@/api/dashboard', () => ({ getDashboard: (...a: unknown[]) => getDashboard(...a) }))
const push = vi.fn()
const route = { name: 'Home', fullPath: '/Home', path: '/Home', params: {} }
vi.mock('vue-router', () => ({ useRouter: () => ({ push }), useRoute: () => route }))

// jsdom has no SVG layout (getBBox / text metrics), so the unovis components are stubbed.
vi.mock('@unovis/vue', async () => {
  const { defineComponent, h } = await import('vue')
  const stub = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
  return { VisXYContainer: stub, VisArea: stub, VisLine: stub, VisAxis: stub }
})

import DashboardPage from '@/pages/dashboard/DashboardPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

const fixture = {
  status: 1,
  onlineUsers: 2,
  totalUsers: 41,
  onlineDevices: 4,
  totalDevices: 67,
  runningPlatforms: 1,
  availablePlatforms: 1,
  totalUsedSpaceMB: 9339,
  totalSpaceMB: 37000,
  deviceNames: [
    { devicename: 'Samsung SM-S908E', count: 18 },
    { devicename: 'iPhone 15', count: 14 },
  ],
  lastSessions: [
    { count: 9, time: '2026-12-10T10:00:00Z' },
    { count: 5, time: '2026-12-10T09:00:00Z' },
    { count: 1, time: '2026-12-10T08:00:00Z' },
  ],
}

async function mountPage(data: unknown, siteAdmin = false) {
  if (data instanceof Error) getDashboard.mockRejectedValue(data)
  else getDashboard.mockResolvedValue(data)
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'nubo0.com'
  s.permissions = siteAdmin ? { '@/': 'rw' } : { '/': 'rw' }
  const w = mount(DashboardPage, {
    global: {
      plugins: [pinia, i18n, [VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]],
    },
  })
  await flushPromises()
  return w
}

beforeEach(() => {
  getDashboard.mockReset()
  push.mockReset()
})

describe('DashboardPage', () => {
  it('renders users tile "2 / 41" with progress 5', async () => {
    const w = await mountPage(fixture)
    const tile = w.find('[data-test="kpi-users"]')
    expect(tile.find('[data-test="kpi-value"]').text()).toBe('2')
    expect(tile.text()).toContain('/ 41')
    expect(tile.find('[data-test="kpi-progress"]').attributes('style')).toContain('width: 5%')
    expect(w.find('[data-test="kpi-devices"]').text()).toContain('/ 67')
  })

  it('hides Platforms and Storage without @/ r, shows them with it', async () => {
    let w = await mountPage(fixture, false)
    expect(w.find('[data-test="kpi-platforms"]').exists()).toBe(false)
    expect(w.find('[data-test="kpi-storage"]').exists()).toBe(false)
    w = await mountPage(fixture, true)
    expect(w.find('[data-test="kpi-platforms"]').text()).toContain('/ 1')
    expect(w.find('[data-test="kpi-storage"]').text()).toContain('9.3')
    expect(w.find('[data-test="kpi-storage"]').text()).toContain('37.0')
  })

  it('platforms tile tone is neutral when none are available', async () => {
    const w = await mountPage({ ...fixture, runningPlatforms: 0, availablePlatforms: 0 }, true)
    expect(w.find('[data-test="kpi-platforms"]').attributes('data-tone')).toBe('neutral')
  })

  it('shows an em dash when totalSpaceMB is undefined', async () => {
    const w = await mountPage({ ...fixture, totalSpaceMB: undefined, totalUsedSpaceMB: undefined }, true)
    expect(w.find('[data-test="kpi-storage"]').text()).toContain('—')
    expect(w.text()).not.toContain('NaN')
  })

  it('reverses lastSessions to chronological order', async () => {
    const w = await mountPage(fixture)
    const series = JSON.parse(w.find('[data-test="sessions-chart"]').attributes('data-series')!)
    expect(series.map((p: { count: number }) => p.count)).toEqual([1, 5, 9])
  })

  it('lists devices by model (top 10)', async () => {
    const w = await mountPage({
      ...fixture,
      deviceNames: Array.from({ length: 12 }, (_, i) => ({ devicename: `m${i}`, count: 12 - i })),
    })
    expect(w.findAll('[data-test="model-row"]')).toHaveLength(10)
  })

  it('status 0 pushes /Login', async () => {
    await mountPage({ status: 0 })
    expect(push).toHaveBeenCalledWith('/Login')
  })

  it('network error shows a retry state that refetches', async () => {
    const w = await mountPage(new Error('Network Error'))
    expect(push).not.toHaveBeenCalled()
    const retry = w.find('[data-test="dashboard-retry"]')
    expect(retry.exists()).toBe(true)
    getDashboard.mockResolvedValue(fixture)
    await retry.trigger('click')
    await flushPromises()
    expect(w.find('[data-test="kpi-users"]').exists()).toBe(true)
  })

  it('registers the dashboard chat context and drops it on unmount', async () => {
    const w = await mountPage({ ...fixture, androidDevices: 50, iPhoneDevices: 17 })
    const sec = contextSections(route).dashboard
    expect(sec).toEqual({
      view: 'dashboard',
      summary: {
        usersTotal: 41,
        usersOnline: 2,
        devicesTotal: 67,
        devicesOnline: 4,
        android: 50,
        ios: 17,
        platformsTotal: 1,
        platformsRunning: 1,
        storageTotalGB: 37,
        storageUsedGB: 9,
        lastSessions: 3,
      },
    })
    expectNoPii(sec)
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('sends no dashboard section while loading failed', async () => {
    await mountPage(new Error('Network Error'))
    expect(contextSections(route).dashboard).toBeUndefined()
  })
})
