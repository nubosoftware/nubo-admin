import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
  upload: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
}))
vi.mock('@/api/client', () => ({
  api: {
    get: (...a: unknown[]) => h.get(...a),
    post: (...a: unknown[]) => h.post(...a),
    del: (...a: unknown[]) => h.del(...a),
  },
}))
vi.mock('@/api/upload', () => ({ uploadFile: (...a: unknown[]) => h.upload(...a) }))
const route = { name: 'Plugins', fullPath: '/Plugins', path: '/Plugins', params: {} }
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: h.push }) }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import PluginsPage from '@/pages/plugins/PluginsPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePluginsStore } from '@/stores/plugins'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'
import { toast } from 'vue-sonner'
import type { PluginRow } from '@/api/plugins'

let list: PluginRow[]
let detail: Record<string, PluginRow>
let w: VueWrapper
const q = (s: string) => w.find(`[data-test="${s}"]`)
const body = (s: string) => document.body.querySelector(`[data-test="${s}"]`) as HTMLElement | null
const listCalls = () => h.get.mock.calls.filter((c) => c[0] === 'api/plugins').length

async function mountPage(perms: Record<string, string> = { '@/': 'rw' }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.productName = 'Nubo'
  w = mount(PluginsPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await vi.advanceTimersByTimeAsync(0)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  list = [
    { id: 'appbuilder', name: 'App Builder', version: '0.1.0', description: 'Build apps', active: true, status: 2, adminPages: { status: 'ok' } },
    { id: 'old-one', name: 'Old', version: '1.0.0', description: 'v1 pages', active: 1, status: 2, adminPages: { status: 'needsMigration' } },
    { id: 'broken', name: 'Broken', version: '2.0.0', description: '', active: false, status: 1, error: 'Error initializing plugin: boom', adminPages: { status: 'buildFailed', message: 'src/plugins/broken/main.ts(3,1): error TS2304\nline 2' } },
  ]
  detail = {}
  Object.values(h).forEach((m) => m.mockReset())
  h.get.mockImplementation(async (url: string) => {
    if (url === 'api/plugins') return { status: 1, results: list }
    const id = decodeURIComponent(url.replace('api/plugins/', ''))
    return { status: 1, plugin: detail[id] ?? list.find((p) => p.id === id) }
  })
  h.post.mockResolvedValue({ status: 1 })
  h.del.mockResolvedValue({ status: 1 })
  h.confirm.mockResolvedValue(true)
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.error).mockReset()
})
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('PluginsPage', () => {
  it('lists plugins with active, status and admin-pages badges', async () => {
    await mountPage()
    expect(h.get).toHaveBeenCalledWith('api/plugins')
    expect(w.findAll('[data-test="plugins-table-row"]')).toHaveLength(3)
    expect(q('plugins-active-appbuilder').text()).toBe('Active')
    expect(q('plugins-active-broken').text()).toBe('Inactive')
    expect(q('plugins-status-appbuilder').text()).toBe('Loaded')
    expect(q('plugins-status-broken').text()).toBe('Error')
    expect(q('plugins-admin-pages-appbuilder').attributes('data-status')).toBe('ok')
    expect(q('plugins-admin-pages-appbuilder').text()).toBe('Ready')
    expect(q('plugins-admin-pages-old-one').text()).toBe('Needs migration')
    expect(q('plugins-admin-pages-broken').text()).toBe('Build failed')
    expect(q('plugins-deactivate-appbuilder').exists()).toBe(true)
    expect(q('plugins-activate-broken').exists()).toBe(true)
  })

  it('shows a build failure message preformatted in a dialog', async () => {
    await mountPage()
    await q('plugins-admin-pages-broken-details').trigger('click')
    await flushPromises()
    const pre = body('plugins-admin-pages-broken-message')!
    expect(pre.tagName).toBe('PRE')
    expect(pre.textContent).toContain('error TS2304\nline 2')
    expect(h.push).not.toHaveBeenCalled() // the badge click does not open the row
  })

  it('a row click opens the plugin page (encoded id)', async () => {
    list[0]!.id = 'a/b'
    await mountPage()
    await w.findAll('[data-test="plugins-table-row"]')[0]!.trigger('click')
    expect(h.push).toHaveBeenCalledWith('/Plugin/a%2Fb')
  })

  it('deactivate asks first; activate does not; both post {active} only', async () => {
    await mountPage()
    h.confirm.mockResolvedValueOnce(false)
    await q('plugins-deactivate-appbuilder').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Deactivate App Builder?', destructive: true }))
    expect(h.post).not.toHaveBeenCalled()

    await q('plugins-deactivate-appbuilder').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/plugins/appbuilder', { active: false })
    expect(toast.success).toHaveBeenCalledWith('Saved', expect.anything())

    h.confirm.mockClear()
    await q('plugins-activate-broken').trigger('click')
    await flushPromises()
    expect(h.confirm).not.toHaveBeenCalled()
    expect(h.post).toHaveBeenCalledWith('api/plugins/broken', { active: true })
  })

  it('after activate polls the plugin until the build settles, then offers a reload', async () => {
    await mountPage()
    let n = 0
    detail.broken = { ...list[2]!, active: true, status: 2, adminPages: { status: 'none' } }
    h.get.mockImplementation(async (url: string) => {
      if (url === 'api/plugins') return { status: 1, results: list }
      n++
      const st = n === 1 ? 'pending' : n < 4 ? 'building' : 'ok'
      return { status: 1, plugin: { ...detail.broken, adminPages: { status: st } } }
    })
    await q('plugins-activate-broken').trigger('click')
    await flushPromises()
    expect(q('plugins-reload').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(q('plugins-admin-pages-broken').attributes('data-status')).toBe('pending')
    expect(q('plugins-admin-pages-broken').text()).toBe('Building…')
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(q('plugins-admin-pages-broken').attributes('data-status')).toBe('building')
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(q('plugins-admin-pages-broken').attributes('data-status')).toBe('ok')
    expect(q('plugins-reload').exists()).toBe(true)
    expect(q('plugins-reload').text()).toContain('broken')
    const calls = n
    await vi.advanceTimersByTimeAsync(10000)
    expect(n).toBe(calls) // stopped
  })

  it('a deactivated plugin that loaded in this console offers a reload once it reads none', async () => {
    await mountPage()
    usePluginsStore().install({ records: [{ id: 'appbuilder', status: 'loaded', routes: [], refusedRoutes: [], menuItems: [], dynamicMenu: false, warnings: [] }], loaded: [], disabledMenu: [], chatRoutes: [] } as never)
    detail.appbuilder = { ...list[0]!, active: false, status: 0, adminPages: { status: 'none' } }
    await q('plugins-deactivate-appbuilder').trigger('click')
    await flushPromises()
    expect(q('plugins-reload').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(q('plugins-reload').exists()).toBe(true)
  })

  it('a build still pending / building after 5 minutes stops polling and says so', async () => {
    list[0]!.adminPages = { status: 'building' }
    await mountPage() // a building row is watched on load
    const polls = () => h.get.mock.calls.filter((c) => c[0] === 'api/plugins/appbuilder').length
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(q('plugins-still-building').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(62_000)
    await flushPromises()
    expect(q('plugins-still-building').text()).toContain('Still building — check again later')
    const n = polls()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(polls()).toBe(n)
  })

  it('delete confirms with the plugin name and deletes', async () => {
    await mountPage()
    h.confirm.mockResolvedValueOnce(false)
    await q('plugins-delete-broken').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Delete Broken?', description: expect.stringContaining('Broken'), destructive: true }),
    )
    expect(h.del).not.toHaveBeenCalled()
    await q('plugins-delete-broken').trigger('click')
    await flushPromises()
    expect(h.del).toHaveBeenCalledWith('api/plugins/broken')
    expect(toast.success).toHaveBeenCalledWith('Deleted', expect.anything())
    expect(listCalls()).toBe(2)
  })

  it('shows server and network errors of actions', async () => {
    await mountPage()
    h.del.mockResolvedValueOnce({ status: 0, message: 'Internal error' })
    await q('plugins-delete-broken').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Error: Internal error', expect.anything())
    h.post.mockRejectedValueOnce(new AxiosError('x', 'ERR', undefined, undefined, { status: 500, data: { message: 'boom' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }))
    await q('plugins-activate-broken').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('boom', expect.anything())
  })

  it('shows a load error with Retry', async () => {
    h.get.mockResolvedValueOnce({ status: 0, message: 'Internal error' })
    await mountPage()
    expect(q('plugins-error').text()).toContain('Internal error')
    await q('plugins-retry').trigger('click')
    await flushPromises()
    expect(q('plugins-error').exists()).toBe(false)
    expect(w.findAll('[data-test="plugins-table-row"]')).toHaveLength(3)
  })

  it('without @/ rw: not permitted and no API call', async () => {
    await mountPage({ '/': 'rw' })
    expect(q('plugins-denied').exists()).toBe(true)
    expect(h.get).not.toHaveBeenCalled()
  })

  it('a 403 shows not permitted', async () => {
    h.get.mockRejectedValueOnce(new AxiosError('x', 'ERR', undefined, undefined, { status: 403, data: 'Forbidden', statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }))
    await mountPage()
    expect(q('plugins-denied').exists()).toBe(true)
  })

  it('uploads a package with PUT; a new plugin is installed active and the dialog offers Open', async () => {
    h.upload.mockImplementation(async (_url: string, _f: File, o: { onProgress?: (p: number) => void }) => {
      o.onProgress?.(100)
      return { status: 1, message: 'Uploaded', id: 'newplug' }
    })
    await mountPage()
    await q('plugins-upload').trigger('click')
    await flushPromises()
    // GAP-C2: the help text says a new plugin is installed active
    expect(body('plugin-upload-help')!.textContent).toContain('A new plugin is installed active')
    expect(body('plugin-upload-help')!.textContent).not.toContain('inactive')
    const input = body('plugin-upload-file-input') as HTMLInputElement
    const file = new File(['x'], 'p.tgz')
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    body('plugin-upload-submit')!.click()
    await flushPromises()
    expect(h.upload).toHaveBeenCalledWith('api/plugins', file, expect.objectContaining({ method: 'PUT' }))
    expect(body('plugin-upload-installed')!.textContent).toContain('newplug')
    expect(body('plugin-upload-installed')!.textContent).toContain('active')
    expect(listCalls()).toBe(2)
    expect(body('plugin-upload-activate')).toBeNull()
    expect(h.post).not.toHaveBeenCalled()
  })

  it('upload failure shows the server message; Open plugin navigates', async () => {
    h.upload.mockResolvedValueOnce({ status: 0, message: 'Error: bad package' })
    await mountPage()
    await q('plugins-upload').trigger('click')
    await flushPromises()
    const input = body('plugin-upload-file-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'p.tgz')] })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    body('plugin-upload-submit')!.click()
    await flushPromises()
    expect(body('upload-progress-text')!.textContent).toContain('Error uploading plugin - Error: bad package')
    h.upload.mockResolvedValueOnce({ status: 1, id: 'p2' })
    body('plugin-upload-submit')!.click()
    await flushPromises()
    body('plugin-upload-open')!.click()
    await flushPromises()
    expect(h.push).toHaveBeenCalledWith('/Plugin/p2')
  })

  it('chat context lists the plugins without configuration', async () => {
    await mountPage()
    const page = contextSections(route).page
    expect(page.summary).toMatchObject({ total: 3, active: 2, loaded: 2, error: 1 })
    expect(page.items.sample[0]).toEqual({ id: 'appbuilder', name: 'App Builder', version: '0.1.0', active: true, status: 'Loaded', adminPages: 'ok' })
    expectNoPii(page)
  })
})
