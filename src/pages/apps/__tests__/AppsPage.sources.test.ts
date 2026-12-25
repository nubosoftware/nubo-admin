import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({ listApps: vi.fn(), deleteApp: vi.fn(), push: vi.fn() }))
vi.mock('@/api/apps', () => ({
  listApps: h.listApps, deleteApp: h.deleteApp, listDebs: vi.fn(), installUploadedApp: vi.fn(),
  checkUploadStatus: vi.fn(), buildWebApp: vi.fn(), getWebAppStatus: vi.fn(),
}))
vi.mock('@/api/upload', () => ({ uploadFile: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }), useRoute: () => ({ name: 'Apps', fullPath: '/Apps', path: '/Apps', params: {} }) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import i18n from '@/i18n'
import AppsPage from '../AppsPage.vue'
import { registerExtension, resetExtensions } from '@/extensions/registry'
import type { AppSourceInfo } from '@/extensions/types'
import { useSessionStore } from '@/stores/session'

enableAutoUnmount(afterEach)
const q = (s: string) => document.querySelector<HTMLElement>(`[data-test="${s}"]`)
const qa = (s: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${s}"]`)]
const apps = [
  { appName: 'Builder App', packageName: 'com.built', imageUrl: 'b.png' },
  { appName: 'Plain', packageName: 'com.plain', imageUrl: 'p.png' },
]
const info: AppSourceInfo = { label: 'App Builder', version: '0.2.1', status: 'Running', statusTone: 'ok', managed: true }

async function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = { '/apps': 'rw' }
  s.deviceTypes = ['mobile']
  const w = mount(AppsPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}
const headers = () => [...document.querySelectorAll('th')].map((x) => x.textContent!.trim())

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  resetExtensions()
  h.listApps.mockReset().mockResolvedValue({ status: 1, apps })
  h.deleteApp.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Apps list sources', () => {
  it('no_sources_no_column', async () => {
    await mountPage()
    expect(headers()).not.toContain('Source')
    expect(q('app-source-com.built')).toBeNull()
    expect(qa('apps-delete')).toHaveLength(2)
  })

  it('shows the Source column: label, version and status', async () => {
    const lookup = vi.fn().mockResolvedValue({ 'com.built': info })
    registerExtension('apps.source', [{ id: 'appbuilder', lookup }], 'appbuilder')
    await mountPage()
    expect(lookup).toHaveBeenCalledWith(['com.built', 'com.plain'])
    expect(headers()).toContain('Source')
    expect(q('app-source-com.built')!.textContent).toMatch(/App Builder\s+0\.2\.1\s+Running/)
    expect(q('app-source-com.plain')!.textContent!.trim()).toBe('')
  })

  it('shows where an app runs as a second badge next to the label; none when the source does not say or mistypes it', async () => {
    registerExtension('apps.source', [{
      id: 'appbuilder',
      lookup: async () => ({ 'com.built': { ...info, runsOn: 'Web portal only', packaged: false }, 'com.plain': { ...info, runsOn: 5, packaged: 'no' } } as never),
    }], 'appbuilder')
    await mountPage()
    expect(q('app-runs-on-com.built')!.textContent!.trim()).toBe('Web portal only')
    expect(q('app-source-com.built')!.textContent).toMatch(/App Builder\s*Web portal only\s*0\.2\.1\s*Running/)
    expect(q('app-runs-on-com.plain')).toBeNull()
    expect(q('app-source-com.plain')!.textContent).toMatch(/App Builder\s+0\.2\.1\s+Running/)
  })

  it('a runsOn text is shown as text and cut to 40 characters; an empty one is dropped', async () => {
    registerExtension('apps.source', [{
      id: 'appbuilder',
      lookup: async () => ({ 'com.built': { ...info, runsOn: `<b>x</b>${'y'.repeat(100)}` }, 'com.plain': { ...info, runsOn: '  ' } }),
    }], 'appbuilder')
    await mountPage()
    expect(q('app-runs-on-com.built')!.textContent!.trim()).toBe(`<b>x</b>${'y'.repeat(32)}…`)
    expect(q('app-runs-on-com.plain')).toBeNull()
  })

  it('hides delete for managed rows only', async () => {
    registerExtension('apps.source', [{ id: 'appbuilder', lookup: async () => ({ 'com.built': info }) }], 'appbuilder')
    await mountPage()
    expect(qa('apps-delete')).toHaveLength(1)
    const rows = qa('apps-row')
    expect(rows[0]!.querySelector('[data-test="apps-delete"]')).toBeNull()
    expect(rows[1]!.querySelector('[data-test="apps-delete"]')).not.toBeNull()
  })

  it('source_failure_leaves_list', async () => {
    registerExtension('apps.source', [{ id: 'bad', lookup: async () => { throw new Error('down') } }], 'bad')
    const w1 = await mountPage()
    expect(qa('apps-row')).toHaveLength(2)
    expect(q('app-source-com.built')!.textContent!.trim()).toBe('')
    expect(qa('apps-delete')).toHaveLength(2)
    expect(console.error).not.toHaveBeenCalled()

    w1.unmount()
    resetExtensions()
    vi.useFakeTimers()
    registerExtension('apps.source', [{ id: 'slow', lookup: () => new Promise(() => {}) }], 'slow')
    const w = await mountPage()
    await vi.advanceTimersByTimeAsync(6000)
    await flushPromises()
    expect(qa('apps-row')).toHaveLength(2)
    expect(q('app-source-com.built')!.textContent!.trim()).toBe('')
    expect(qa('apps-delete')).toHaveLength(2)
    w.unmount()
  })

  it('bad_lookup_shape_ignored', async () => {
    registerExtension('apps.source', [{
      id: 'garbage',
      lookup: async () => ({ 'com.built': 'x', 'com.plain': { label: 'X', managed: 'yes' } } as never),
    }], 'garbage')
    await mountPage()
    expect(q('app-source-com.built')!.textContent!.trim()).toBe('')
    expect(q('app-source-com.plain')!.textContent!.trim()).toBe('')
    expect(qa('apps-delete')).toHaveLength(2)
  })
})
