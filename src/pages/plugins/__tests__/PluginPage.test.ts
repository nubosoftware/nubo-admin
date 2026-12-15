import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  upload: vi.fn(),
  confirm: vi.fn(),
  route: { name: 'Plugin', fullPath: '/Plugin/demo', path: '/Plugin/demo', params: { id: 'demo' } } as {
    name: string
    fullPath: string
    path: string
    params: { id: string }
  },
}))
vi.mock('@/api/client', () => ({ api: { get: (...a: unknown[]) => h.get(...a), post: (...a: unknown[]) => h.post(...a) } }))
vi.mock('@/api/upload', () => ({ uploadFile: (...a: unknown[]) => h.upload(...a) }))
vi.mock('vue-router', async () => {
  const { reactive: r } = await import('vue')
  h.route = r(h.route)
  return { useRoute: () => h.route, useRouter: () => ({ push: vi.fn() }) }
})
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => h.confirm }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import PluginPage from '@/pages/plugins/PluginPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { usePluginsStore } from '@/stores/plugins'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'
import { toast } from 'vue-sonner'
import { SECRET_PLACEHOLDER, type PluginDetails } from '@/api/plugins'

let server: PluginDetails
let w: VueWrapper
const q = (s: string) => w.find(`[data-test="${s}"]`)
const input = (key: string) => q(`plugin-input-${key}`)
const detail = (over: Partial<PluginDetails> = {}): PluginDetails => ({
  id: 'demo',
  name: 'Demo plugin',
  version: '1.2.3',
  description: 'A demo',
  active: true,
  status: 2,
  adminPages: { status: 'ok' },
  configuration: { url: 'http://x', mode: 'b', token: SECRET_PLACEHOLDER, port: 5, on: true, map: { a: 1 }, list: [1], hidden: 'keep' },
  confDescriptions: [
    { key: 'url', name: 'URL', dataType: 'string' },
    { key: 'mode', name: 'Mode', dataType: 'string', enumValues: ['a', 'b'] },
    { key: 'token', name: 'Token', dataType: 'string', secretValue: true },
    { key: 'port', name: 'Port', dataType: 'number' },
    { key: 'on', name: 'On', dataType: 'boolean' },
    { key: 'map', name: 'Map', dataType: 'object' },
    { key: 'list', name: 'List', dataType: 'array' },
  ],
  ...over,
})

async function mountPage(perms: Record<string, string> = { '@/': 'rw' }, setup?: () => void) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.productName = 'Nubo'
  setup?.()
  w = mount(PluginPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await vi.advanceTimersByTimeAsync(0)
  await flushPromises()
}
const record = (r: Record<string, unknown>) => () =>
  usePluginsStore().install({ records: [{ id: 'demo', routes: [], refusedRoutes: [], menuItems: [], dynamicMenu: false, warnings: [], ...r }], loaded: [], disabledMenu: [], chatRoutes: [] } as never)

beforeEach(() => {
  vi.useFakeTimers()
  h.route.params.id = 'demo'
  server = detail()
  h.get.mockReset()
  h.post.mockReset()
  h.upload.mockReset()
  h.confirm.mockReset()
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.error).mockReset()
  h.get.mockImplementation(async () => ({ status: 1, plugin: server }))
  h.post.mockResolvedValue({ status: 1 })
  h.confirm.mockResolvedValue(true)
})
afterEach(() => {
  w?.unmount()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('PluginPage', () => {
  it('renders header, details, admin pages and the config form from confDescriptions', async () => {
    await mountPage()
    expect(h.get).toHaveBeenCalledWith('api/plugins/demo')
    expect(q('plugin-title').text()).toBe('Demo plugin')
    expect(q('plugin-header').text()).toContain('1.2.3')
    expect(q('plugin-active').text()).toBe('Active')
    expect(q('plugin-status').text()).toBe('Loaded')
    expect(q('plugin-admin-pages').attributes('data-status')).toBe('ok')
    expect(q('plugin-details').text()).toContain('A demo')
    expect(q('plugin-field-url').attributes('data-kind')).toBe('text')
    expect((input('url').element as HTMLInputElement).value).toBe('http://x')
    expect(q('plugin-field-mode').attributes('data-kind')).toBe('select')
    expect(input('mode').text()).toBe('b')
    expect((input('token').element as HTMLInputElement).value).toBe('')
    expect(input('token').attributes('placeholder')).toBe('Enter new value to change')
    expect(input('token').attributes('type')).toBe('password')
    expect((input('port').element as HTMLInputElement).value).toBe('5')
    expect(input('on').attributes('aria-checked')).toBe('true')
    expect((input('map').element as HTMLTextAreaElement).value).toBe('{\n  "a": 1\n}')
    expect((input('list').element as HTMLTextAreaElement).value).toBe('[\n  1\n]')
  })

  it('Save posts {configuration} only: number as number, untouched secret placeholder, unknown keys kept', async () => {
    await mountPage()
    await input('port').setValue('8080')
    await q('plugin-save').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/plugins/demo', {
      configuration: { url: 'http://x', mode: 'b', token: SECRET_PLACEHOLDER, port: 8080, on: true, map: { a: 1 }, list: [1], hidden: 'keep' },
    })
    expect(toast.success).toHaveBeenCalledWith('Saved', expect.anything())
    expect(h.get).toHaveBeenCalledTimes(2) // re-read after save
  })

  it('a typed secret is sent as typed', async () => {
    await mountPage()
    await input('token').setValue('new-secret')
    await q('plugin-save').trigger('click')
    await flushPromises()
    expect(h.post.mock.calls[0]![1].configuration.token).toBe('new-secret')
  })

  it('invalid number / JSON blocks Save and shows the field errors', async () => {
    await mountPage()
    await input('port').setValue('abc')
    await input('map').setValue('[1]')
    await input('list').setValue('{')
    await q('plugin-save').trigger('click')
    await flushPromises()
    expect(h.post).not.toHaveBeenCalled()
    expect(q('plugin-input-port-error').text()).toBe('Enter a number')
    expect(q('plugin-input-map-error').text()).toBe('Enter a JSON object')
    expect(q('plugin-input-list-error').text()).toBe('Enter a JSON array')
    await input('port').setValue('1')
    expect(q('plugin-input-port-error').exists()).toBe(false)
  })

  it('save errors are shown (server message, HTTP error)', async () => {
    await mountPage()
    h.post.mockResolvedValueOnce({ status: 0, message: 'Internal error' })
    await q('plugin-save').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('Error: Internal error', expect.anything())
    h.post.mockRejectedValueOnce(new AxiosError('x', 'ERR', undefined, undefined, { status: 500, data: { message: 'db down' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }))
    await q('plugin-save').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('db down', expect.anything())
  })

  it('no confDescriptions: says so, no Save', async () => {
    server = detail({ confDescriptions: undefined })
    await mountPage()
    expect(q('plugin-config-empty').exists()).toBe(true)
    expect(q('plugin-save').exists()).toBe(false)
  })

  it('deactivate confirms, posts {active:false}, then watches the build', async () => {
    await mountPage()
    h.confirm.mockResolvedValueOnce(false)
    await q('plugin-deactivate').trigger('click')
    await flushPromises()
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Deactivate Demo plugin?', destructive: true }))
    expect(h.post).not.toHaveBeenCalled()
    await q('plugin-deactivate').trigger('click')
    await flushPromises()
    expect(h.post).toHaveBeenCalledWith('api/plugins/demo', { active: false })
  })

  it('activate polls until ok, then offers "Reload to see the plugin\'s pages"', async () => {
    server = detail({ active: false, status: 0, adminPages: { status: 'none' } })
    await mountPage()
    expect(q('plugin-activate').exists()).toBe(true)
    const seq = ['pending', 'building', 'building', 'ok']
    h.get.mockImplementation(async () => {
      const st = seq.shift() ?? 'ok'
      return { status: 1, plugin: { ...server, active: true, status: 2, adminPages: { status: st } } }
    })
    await q('plugin-activate').trigger('click')
    await flushPromises()
    expect(h.confirm).not.toHaveBeenCalled()
    expect(h.post).toHaveBeenCalledWith('api/plugins/demo', { active: true })
    // The re-read right after the toggle already sees management's synchronous `pending`.
    expect(q('plugin-admin-pages').attributes('data-status')).toBe('pending')
    expect(q('plugin-admin-pages').text()).toBe('Building…')
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(q('plugin-admin-pages').attributes('data-status')).toBe('building')
    expect(q('plugin-reload').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(q('plugin-admin-pages').attributes('data-status')).toBe('ok')
    expect(q('plugin-still-building').exists()).toBe(false)
    expect(q('plugin-reload').text()).toContain("Reload to see the plugin's pages")
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    await q('plugin-reload-button').trigger('click')
    expect(reload).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('a pending build on load is watched; after 5 minutes: "Still building — check again later"', async () => {
    server = detail({ adminPages: { status: 'pending' } })
    await mountPage()
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 2000)
    await flushPromises()
    expect(q('plugin-still-building').text()).toContain('Still building — check again later')
    const n = h.get.mock.calls.length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(h.get.mock.calls.length).toBe(n)
  })

  it('build failure: message preformatted on the page', async () => {
    server = detail({ adminPages: { status: 'buildFailed', message: 'error TS1\n  at main.ts' } })
    await mountPage()
    const pre = q('plugin-admin-pages-message')
    expect(pre.element.tagName).toBe('PRE')
    expect(pre.text()).toContain('error TS1\n  at main.ts')
  })

  it('status error shows the plugin error', async () => {
    server = detail({ status: 1, error: 'Error initializing plugin: x' })
    await mountPage()
    expect(q('plugin-status').text()).toBe('Error')
    expect(q('plugin-status-error').text()).toBe('Error initializing plugin: x')
  })

  it('shows the loader result: loaded (with refused routes) / failed / not loaded', async () => {
    await mountPage(undefined, record({ status: 'loaded', refusedRoutes: [{ name: 'Apps', path: '/Apps', reason: 'core route' }] }))
    expect(q('plugin-loader').attributes('data-status')).toBe('loaded')
    expect(q('plugin-loader').text()).toContain('Loaded in this console')
    expect(q('plugin-loader-refused').text()).toContain('/Apps')
    w.unmount()
    await mountPage(undefined, record({ status: 'failed', error: 'TypeError: boom' }))
    expect(q('plugin-loader').text()).toContain('Failed to load in this console')
    expect(q('plugin-loader-error').text()).toBe('TypeError: boom')
    w.unmount()
    await mountPage()
    expect(q('plugin-loader').attributes('data-status')).toBe('none')
    expect(q('plugin-loader').text()).toContain('reload the page')
  })

  it('load errors: unknown plugin → not found; network error → error with Retry', async () => {
    h.get.mockResolvedValueOnce({ status: 0, message: 'Internal error' })
    await mountPage()
    expect(q('plugin-not-found').exists()).toBe(true)
    w.unmount()
    h.get.mockRejectedValueOnce(new AxiosError('x', 'ERR', undefined, undefined, { status: 500, data: { message: 'oops' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }))
    await mountPage()
    expect(q('plugin-error').text()).toContain('oops')
    await q('plugin-retry').trigger('click')
    await flushPromises()
    expect(q('plugin-error').exists()).toBe(false)
    expect(q('plugin-config-form').exists()).toBe(true)
  })

  it('without @/ rw: not permitted, no API call', async () => {
    await mountPage({ '/': 'rw' })
    expect(q('plugin-denied').exists()).toBe(true)
    expect(h.get).not.toHaveBeenCalled()
  })

  it('upload update: PUT api/plugins/<id>, then re-read', async () => {
    h.upload.mockResolvedValue({ status: 1, message: 'Uploaded' })
    await mountPage()
    await q('plugin-upload').trigger('click')
    await flushPromises()
    const el = document.body.querySelector('[data-test="plugin-upload-file-input"]') as HTMLInputElement
    const file = new File(['x'], 'demo.tgz')
    Object.defineProperty(el, 'files', { value: [file] })
    el.dispatchEvent(new Event('change'))
    await flushPromises()
    ;(document.body.querySelector('[data-test="plugin-upload-submit"]') as HTMLElement).click()
    await flushPromises()
    expect(h.upload).toHaveBeenCalledWith('api/plugins/demo', file, expect.objectContaining({ method: 'PUT' }))
    expect(document.body.querySelector('[data-test="plugin-upload-activate"]')).toBeNull()
    expect(h.get).toHaveBeenCalledTimes(2)
  })

  it('chat context: configuration keys, never values', async () => {
    await mountPage()
    const page = contextSections(h.route).page
    expect(page.summary).toMatchObject({ id: 'demo', active: true, status: 'Loaded', adminPages: 'ok' })
    expect(page.items.sample.map((x: { key: string }) => x.key)).toEqual(['url', 'mode', 'token', 'port', 'on', 'map', 'list'])
    expect(JSON.stringify(page)).not.toContain('http://x')
    expect(JSON.stringify(page)).not.toContain(SECRET_PLACEHOLDER)
    expectNoPii(page)
  })
})
