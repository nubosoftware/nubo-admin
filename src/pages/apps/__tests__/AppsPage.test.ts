import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const h = vi.hoisted(() => ({
  listApps: vi.fn(), deleteApp: vi.fn(), listDebs: vi.fn(), push: vi.fn(),
  installUploadedApp: vi.fn(), checkUploadStatus: vi.fn(), uploadFile: vi.fn(), buildWebApp: vi.fn(), getWebAppStatus: vi.fn(),
  success: vi.fn(), error: vi.fn(), info: vi.fn(),
}))
vi.mock('@/api/apps', () => ({
  listApps: h.listApps, deleteApp: h.deleteApp, listDebs: h.listDebs, installUploadedApp: h.installUploadedApp,
  checkUploadStatus: h.checkUploadStatus, buildWebApp: h.buildWebApp, getWebAppStatus: h.getWebAppStatus,
}))
vi.mock('@/api/upload', () => ({ uploadFile: h.uploadFile }))
const route = { name: 'Apps', fullPath: '/Apps', path: '/Apps', params: {} }
vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }), useRoute: () => route }))
vi.mock('vue-sonner', () => ({ toast: { success: h.success, error: h.error, info: h.info } }))

import i18n from '@/i18n'
import AppsPage from '../AppsPage.vue'
import { sanitizeAppsState } from '../state'
import { useSessionStore } from '@/stores/session'
import { usePageContextStore } from '@/stores/pageContext'
import { contextSections, expectNoPii } from '@/pages/__tests__/pageContextTestUtils'

enableAutoUnmount(afterEach)
const q = (s: string) => document.querySelector<HTMLElement>(`[data-test="${s}"]`)
const qa = (s: string) => [...document.querySelectorAll<HTMLElement>(`[data-test="${s}"]`)]
const apps = [
  { appName: 'Zed', packageName: 'com.z', imageUrl: 'z.png' },
  { appName: 'Alpha', packageName: 'com.a/b', imageUrl: 'a.png' },
]

async function mountPage(perms: Record<string, string> = { '/apps': 'rw' }, types = ['mobile']) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.permissions = perms
  s.deviceTypes = types
  const w = mount(AppsPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of Object.values(h)) m.mockReset()
  h.listApps.mockResolvedValue({ status: 1, apps })
})

describe('Apps list', () => {
  it('lists apps and navigates to the app with an encoded package', async () => {
    await mountPage()
    expect(qa('apps-row')).toHaveLength(2)
    qa('apps-row')[1]!.click()
    expect(h.push).toHaveBeenCalledWith('/App/com.a%2Fb')
  })

  it('a non-1 status shows an empty list (no /Login redirect)', async () => {
    h.listApps.mockResolvedValue({ status: 0, apps: [] })
    await mountPage()
    expect(qa('apps-row')).toHaveLength(0)
    expect(h.push).not.toHaveBeenCalled()
  })

  it('hides write actions without /apps w, web app only for mobile', async () => {
    const w1 = await mountPage({ '/apps': 'r' })
    expect(q('apps-upload')).toBeNull()
    expect(q('apps-delete')).toBeNull()
    expect(q('apps-webapp')).toBeNull()
    w1.unmount()
    await mountPage({ '/apps': 'rw' }, ['desktop'])
    expect(q('apps-upload')).not.toBeNull()
    expect(q('apps-webapp')).toBeNull()
  })

  it('delete sends the rebuildImage body flag and refreshes', async () => {
    h.deleteApp.mockResolvedValue({ status: 1 })
    await mountPage()
    qa('apps-delete')[0]!.click()
    await flushPromises()
    expect(q('apps-delete-dialog')!.textContent).toContain('Delete Zed?')
    q('apps-delete-confirm')!.click()
    await flushPromises()
    expect(h.deleteApp).toHaveBeenCalledWith('com.z', true)
    expect(h.success).toHaveBeenCalledWith('Deleted', { duration: 2000 })
    expect(h.listApps).toHaveBeenCalledTimes(2)
  })

  it('delete failure shows the server message', async () => {
    h.deleteApp.mockResolvedValue({ status: 0, message: 'in use' })
    await mountPage()
    qa('apps-delete')[0]!.click()
    await flushPromises()
    q('apps-delete-confirm')!.click()
    await flushPromises()
    expect(h.error).toHaveBeenCalledWith('Error - in use', { duration: 2000 })
  })

  it('page state lives under the old key page_data_Apps; legacy values are read and sanitised', async () => {
    localStorage.setItem('page_data_Apps', JSON.stringify({ options: { page: 3, itemsPerPage: 20, sortBy: ['appName'] }, searchApps: 'al', rebuildImage: false }))
    await mountPage()
    expect(qa('apps-row')).toHaveLength(1) // search "al" restored from the old page's key
    expect(sanitizeAppsState({ options: { page: 3, itemsPerPage: 20, sortBy: ['appName'], sortDesc: [] }, searchApps: 'al', rebuildImage: false }))
      .toEqual({ options: { page: 1, itemsPerPage: 10, sortBy: ['appName'], sortDesc: [false] }, searchApps: 'al', rebuildImage: false })
    expect(localStorage.getItem('page_data_AppsPage')).toBeNull()
  })
})

describe('Upload dialog', () => {
  async function openUpload(types = ['mobile']) {
    const w = await mountPage({ '/apps': 'rw' }, types)
    q('apps-upload')!.click()
    await flushPromises()
    return w
  }
  const pick = async (f: File) => {
    const input = q('upload-file-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [f], configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
  }

  it('APK: Upload is disabled until a file is chosen; installs and offers Go to App', async () => {
    h.uploadFile.mockResolvedValue({ status: 1, uploadFileName: 'u.apk' })
    h.installUploadedApp.mockResolvedValue({ status: 1, packageName: 'com.n', appName: 'N', versionName: '1', versionCode: 2 })
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 0 })
    await openUpload()
    expect(q('upload-type')).not.toBeNull()
    expect((q('upload-submit') as HTMLButtonElement).disabled).toBe(true)
    await pick(new File(['x'], 'n.apk'))
    expect((q('upload-submit') as HTMLButtonElement).disabled).toBe(false)
    vi.useFakeTimers()
    q('upload-submit')!.click()
    await vi.advanceTimersByTimeAsync(1500)
    vi.useRealTimers()
    await flushPromises()
    expect(q('upload-desc-name')!.textContent).toBe('N')
    expect(q('upload-status')!.textContent).toContain('The APK was installed successfully')
    expect(h.listApps).toHaveBeenCalledTimes(2)
    q('upload-goto')!.click()
    expect(h.push).toHaveBeenCalledWith('/App/com.n')
  })

  it('Cancel while uploading aborts the request', async () => {
    let signal!: AbortSignal
    h.uploadFile.mockImplementation((_u: string, _f: File, o: { signal: AbortSignal }) => {
      signal = o.signal
      return new Promise(() => {})
    })
    await openUpload()
    await pick(new File(['x'], 'n.apk'))
    q('upload-submit')!.click()
    await flushPromises()
    q('upload-cancel')!.click()
    await flushPromises()
    expect(signal.aborted).toBe(true)
  })

  it('Escape while uploading keeps the dialog and the upload; Escape when idle closes it', async () => {
    let signal!: AbortSignal
    h.uploadFile.mockImplementation((_u: string, _f: File, o: { signal: AbortSignal }) => {
      signal = o.signal
      return new Promise(() => {})
    })
    await openUpload()
    await pick(new File(['x'], 'n.apk'))
    q('upload-submit')!.click()
    await flushPromises()
    q('upload-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(q('upload-dialog')).not.toBeNull()
    expect(signal.aborted).toBe(false)
    q('upload-cancel')!.click()
    await flushPromises()
    expect(signal.aborted).toBe(true)
    q('apps-upload')!.click()
    await flushPromises()
    q('upload-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(q('upload-dialog')).toBeNull()
  })

  it('closing while the server installs says it continues in the background', async () => {
    h.uploadFile.mockResolvedValue({ status: 1, uploadFileName: 'u.apk' })
    h.installUploadedApp.mockResolvedValue({ status: 1, packageName: 'com.n' })
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 1 })
    await openUpload()
    await pick(new File(['x'], 'n.apk'))
    q('upload-submit')!.click()
    await flushPromises()
    q('upload-cancel')!.click()
    await flushPromises()
    expect(h.info).toHaveBeenCalledWith(expect.stringContaining('keeps installing'), expect.anything())
  })

  it('DEB option only for desktop sessions; APT list loaded once, header skipped', async () => {
    h.listDebs.mockResolvedValue({ status: 1, aptList: 'Listing...\nhtop/stable 3.0 amd64\nvim/stable 9 amd64\nnoslash' })
    vi.useFakeTimers()
    const w = await mountPage({ '/apps': 'rw' }, ['desktop'])
    q('apps-upload')!.click()
    await flushPromises()
    expect(q('upload-apt')).not.toBeNull()
    const input = q('upload-apt') as HTMLInputElement
    input.value = 'ht'
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()
    expect(h.listDebs).toHaveBeenCalledTimes(1)
    expect(qa('upload-apt-option').map((e) => e.textContent!.trim())).toEqual(['htop/stable 3.0 amd64'])
    qa('upload-apt-option')[0]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect((q('upload-submit') as HTMLButtonElement).disabled).toBe(false)
    // a file next to an APT package is the old "select either" rule
    await pick(new File(['x'], 'a.deb'))
    expect(q('upload-conflict')).not.toBeNull()
    expect((q('upload-submit') as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })
})

describe('Generate Web App dialog', () => {
  it('needs a valid URL, a name and an icon, then PUTs base64 without the data-URL prefix', async () => {
    h.buildWebApp.mockResolvedValue({ status: 1, apkname: 'com.web' })
    h.getWebAppStatus.mockResolvedValue({ status: 1, URLLauncherStatus: 2 })
    await mountPage()
    q('apps-webapp')!.click()
    await flushPromises()
    expect((q('webapp-submit') as HTMLButtonElement).disabled).toBe(true)
    const set = async (s: string, v: string) => {
      const el = q(s) as HTMLInputElement
      el.value = v
      el.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    await set('webapp-url', 'nonsense')
    await set('webapp-name', 'My App')
    ;(q('webapp-url') as HTMLInputElement).dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(q('webapp-url-error')!.textContent).toContain('URL must be valid')
    await set('webapp-url', 'http://10.0.0.5/app.html')
    expect(q('webapp-url-error')).toBeNull()
    await set('webapp-url', 'https://x.co')
    const input = q('webapp-icon-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([1, 2, 3])], 'i.png', { type: 'image/png' })], configurable: true })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(q('webapp-icon-preview')).not.toBeNull())
    expect((q('webapp-submit') as HTMLButtonElement).disabled).toBe(false)
    q('webapp-submit')!.click()
    await flushPromises()
    expect(h.buildWebApp).toHaveBeenCalledWith({ appURL: 'https://x.co', appName: 'My App', icLauncher: 'AQID' })
  })

  it('closing while the server builds says it continues in the background', async () => {
    h.buildWebApp.mockResolvedValue({ status: 1, apkname: 'com.web' })
    h.getWebAppStatus.mockResolvedValue({ status: 1, URLLauncherStatus: 2 })
    await mountPage()
    q('apps-webapp')!.click()
    await flushPromises()
    const set = async (sel: string, v: string) => { const el = q(sel) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event('input')); await flushPromises() }
    await set('webapp-url', 'https://x.co')
    await set('webapp-name', 'A')
    const input = q('webapp-icon-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([1])], 'i.png')], configurable: true })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(q('webapp-icon-preview')).not.toBeNull())
    q('webapp-submit')!.click()
    await flushPromises()
    q('webapp-cancel')!.click()
    await flushPromises()
    expect(h.info).toHaveBeenCalled()
  })

  it('Escape or an outside click while the server builds keeps the dialog; Escape when idle closes it', async () => {
    h.buildWebApp.mockResolvedValue({ status: 1, apkname: 'com.web' })
    h.getWebAppStatus.mockResolvedValue({ status: 1, URLLauncherStatus: 2 })
    await mountPage()
    q('apps-webapp')!.click()
    await flushPromises()
    const set = async (sel: string, v: string) => { const el = q(sel) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event('input')); await flushPromises() }
    await set('webapp-url', 'https://x.co')
    await set('webapp-name', 'A')
    const input = q('webapp-icon-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([1])], 'i.png')], configurable: true })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(q('webapp-icon-preview')).not.toBeNull())
    q('webapp-submit')!.click()
    await flushPromises()
    q('webapp-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(q('webapp-dialog')).not.toBeNull()
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(q('webapp-dialog')).not.toBeNull()
    expect(h.info).not.toHaveBeenCalled()
    q('webapp-cancel')!.click()
    await flushPromises()
    q('apps-webapp')!.click()
    await flushPromises()
    q('webapp-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()
    expect(q('webapp-dialog')).toBeNull()
  })
})

describe('Apps chat context', () => {
  it('list section: package/name/version, permissions, search; no dialog section while closed', async () => {
    h.listApps.mockResolvedValue({ status: 1, apps: apps.map((a) => ({ ...a, versionName: '1.0', description: 'long text' })) })
    const w = await mountPage()
    const secs = contextSections(route)
    expect(secs.page.summary).toEqual({ total: 2, canUpload: true, canDelete: true, isMobile: true, isDesktop: false })
    expect(secs.page.items.sample[0]).toEqual({ packageName: 'com.z', appName: 'Zed', versionName: '1.0' })
    expect(secs.page.filters).toEqual({ search: '' })
    expect(secs.dialog).toBeUndefined()
    expectNoPii(secs, ['long text'])
    w.unmount()
    expect(usePageContextStore().size()).toBe(0)
  })

  it('upload dialog section while open: stage, progress, file name', async () => {
    h.uploadFile.mockImplementation(() => new Promise(() => {}))
    await mountPage()
    q('apps-upload')!.click()
    await flushPromises()
    expect(contextSections(route).dialog).toEqual({ view: 'upload', summary: { stage: 'idle', progress: 0, fileName: null, aptPackage: null, appType: 'apk', status: null, packageName: null } })
    const input = q('upload-file-input') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'n.apk')], configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    q('upload-submit')!.click()
    await flushPromises()
    expect(contextSections(route).dialog.summary).toMatchObject({ stage: 'upload', fileName: 'n.apk', appType: 'apk' })
  })
})
