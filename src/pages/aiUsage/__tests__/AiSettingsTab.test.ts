import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/client', () => ({ api: { get: h.get, post: h.post, put: h.put, del: h.del } }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'AIUsage', fullPath: '/AIUsage', path: '/AIUsage', params: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error } }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))

import AiSettingsTab from '@/pages/aiUsage/AiSettingsTab.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'

enableAutoUnmount(afterEach)
const URL = 'api/ai-monitor-settings'
const q = (sel: string) => document.querySelector<HTMLElement>(`[data-test="${sel}"]`)
const click = async (sel: string) => {
  q(sel)!.click()
  await flushPromises()
}
const axiosErr = (status: number, data: object) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } })

let queryClient: QueryClient
function setup(perms: Record<string, string> = { '/': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.mainDomain = 'nubo0.com'
  s.activePlugins = ['session-monitor']
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mount(AiSettingsTab, { attachTo: document.body, global: { plugins: [pinia, i18n, [VueQueryPlugin, { queryClient }]] } })
}
const checked = (sel: string) => q(sel)!.getAttribute('data-state') === 'checked'

beforeEach(() => {
  for (const f of [h.get, h.post, h.put, h.del, h.confirm, h.success, h.error]) f.mockReset()
  document.body.innerHTML = ''
  h.get.mockResolvedValue({ domain: 'nubo0.com', aiMonitoringEnabled: true, dynamicServiceLearning: 0, aiAnalysisCustomInstructions: 'Be strict' })
  h.put.mockResolvedValue({ status: 1 })
})

describe('AiSettingsTab', () => {
  it('shows a loading state, then the server values with the matching alerts', async () => {
    let resolve!: (v: unknown) => void
    h.get.mockImplementationOnce(() => new Promise((r) => { resolve = r }))
    setup()
    await flushPromises()
    expect(q('ai-settings-loading')).not.toBeNull()
    resolve({ aiMonitoringEnabled: true, dynamicServiceLearning: 0, aiAnalysisCustomInstructions: 'Be strict' })
    await flushPromises()
    expect(h.get).toHaveBeenCalledWith(URL)
    expect(q('ai-settings-loading')).toBeNull()
    expect(checked('ai-settings-monitoring')).toBe(true)
    expect(checked('ai-settings-learning')).toBe(false)
    expect(q('ai-settings-monitoring-alert')!.textContent).toContain('AI usage monitoring is active.')
    expect(q('ai-settings-learning-alert')!.textContent).toContain('Dynamic learning is disabled.')
    expect((q('ai-settings-instructions') as HTMLTextAreaElement).value).toBe('Be strict')
    expect((q('ai-settings-instructions') as HTMLTextAreaElement).maxLength).toBe(4000)
    expect(q('ai-settings-counter')!.textContent).toContain('9 / 4000')
  })

  it('missing values default to on / empty (server defaults)', async () => {
    h.get.mockResolvedValue({ domain: 'nubo0.com', aiAnalysisCustomInstructions: null })
    setup()
    await flushPromises()
    expect(checked('ai-settings-monitoring')).toBe(true)
    expect(checked('ai-settings-learning')).toBe(true)
    expect((q('ai-settings-instructions') as HTMLTextAreaElement).value).toBe('')
  })

  it('toggling updates the alert; Save PUTs exactly the three fields', async () => {
    setup()
    await flushPromises()
    await click('ai-settings-monitoring')
    expect(q('ai-settings-monitoring-alert')!.textContent).toContain('AI usage monitoring is disabled.')
    await click('ai-settings-learning')
    expect(q('ai-settings-learning-alert')!.textContent).toContain('automatically detect and learn')
    const ta = q('ai-settings-instructions') as HTMLTextAreaElement
    ta.value = 'Flag code uploads'
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    await click('ai-settings-save')
    expect(h.put).toHaveBeenCalledWith(URL, {
      aiMonitoringEnabled: false, dynamicServiceLearning: true, aiAnalysisCustomInstructions: 'Flag code uploads',
    })
    expect(h.success).toHaveBeenCalledWith('Settings saved successfully', expect.anything())
  })

  it('a failed save shows the server text', async () => {
    setup()
    await flushPromises()
    h.put.mockRejectedValueOnce(axiosErr(500, { error: 'db down' }))
    await click('ai-settings-save')
    expect(h.error).toHaveBeenCalledWith('db down', expect.anything())
    h.put.mockResolvedValueOnce({ status: 0 })
    await click('ai-settings-save')
    expect(h.error).toHaveBeenLastCalledWith('Could not save settings', expect.anything())
  })

  it('Reset asks first; confirmed it saves the defaults and shows them', async () => {
    setup()
    await flushPromises()
    h.confirm.mockResolvedValueOnce(false)
    await click('ai-settings-reset')
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({
      description: 'Are you sure you want to reset all settings to default? This cannot be undone.',
    }))
    expect(h.put).not.toHaveBeenCalled()
    h.confirm.mockResolvedValueOnce(true)
    // the server then returns the defaults (the save invalidates the settings query)
    h.get.mockResolvedValue({ domain: 'nubo0.com', aiMonitoringEnabled: 1, dynamicServiceLearning: 1, aiAnalysisCustomInstructions: '' })
    await click('ai-settings-reset')
    expect(h.put).toHaveBeenCalledWith(URL, { aiMonitoringEnabled: true, dynamicServiceLearning: true, aiAnalysisCustomInstructions: '' })
    expect(checked('ai-settings-learning')).toBe(true)
    expect((q('ai-settings-instructions') as HTMLTextAreaElement).value).toBe('')
    expect(h.success).toHaveBeenCalledWith('Settings reset to default values', expect.anything())
  })

  it('a plugin 403 on load → the permission EmptyState; a core 404 → not enabled', async () => {
    h.get.mockRejectedValueOnce(axiosErr(403, { error: 'Forbidden' }))
    setup()
    await flushPromises()
    expect(q('ai-settings-gate-forbidden')).not.toBeNull()
    expect(q('ai-settings-card')).toBeNull()
    document.body.innerHTML = ''
    h.get.mockRejectedValueOnce(new AxiosError('x', 'ERR', undefined, undefined, {
      status: 404, data: '404 Not Found', statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    }))
    setup()
    await flushPromises()
    expect(q('ai-settings-gate-inactive')).not.toBeNull()
  })

  it('cached per org; a save invalidates the settings query (it loads again)', async () => {
    setup()
    await flushPromises()
    const keys = queryClient.getQueryCache().getAll().map((x) => x.queryKey)
    expect(keys).toContainEqual(['aiUsage', 'settings', 'nubo0.com'])
    expect(h.get).toHaveBeenCalledTimes(1)
    await click('ai-settings-save')
    expect(h.get).toHaveBeenCalledTimes(2)
  })

  it('without / w: no Save or Reset, inputs disabled', async () => {
    setup({ '/profiles': 'rw' })
    await flushPromises()
    expect(q('ai-settings-save')).toBeNull()
    expect(q('ai-settings-reset')).toBeNull()
    expect((q('ai-settings-instructions') as HTMLTextAreaElement).disabled).toBe(true)
    expect(q('ai-settings-monitoring')!.hasAttribute('disabled')).toBe(true)
  })

  it('a load error shows the server text and Retry; no Save', async () => {
    h.get.mockRejectedValueOnce(axiosErr(500, { error: 'settings table missing' }))
    setup()
    await flushPromises()
    expect(q('ai-settings-error')!.textContent).toContain('settings table missing')
    expect(q('ai-settings-save')).toBeNull()
    await click('ai-settings-retry')
    expect(q('ai-settings-error')).toBeNull()
    expect(q('ai-settings-save')).not.toBeNull()
  })

  it('page context: the two booleans and whether instructions are set, never the text', async () => {
    setup()
    await flushPromises()
    const snap = usePageContextStore().snapshot(
      { name: 'AIUsage', fullPath: '/AIUsage', path: '/AIUsage', params: {} } as never,
      { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: false, perms: [] }, routes: [] },
    )
    const sec = (snap.page.sections as Record<string, unknown>).aiSettings
    expect(sec).toEqual({
      view: 'settings',
      summary: { aiMonitoringEnabled: true, dynamicServiceLearning: false, customInstructionsSet: true },
    })
    expect(JSON.stringify(snap)).not.toContain('Be strict')
  })
})
