import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { AxiosError } from 'axios'

const h = vi.hoisted(() => ({
  uploadFile: vi.fn(), installUploadedApp: vi.fn(), checkUploadStatus: vi.fn(),
}))
vi.mock('@/api/upload', () => ({ uploadFile: h.uploadFile }))
vi.mock('@/api/apps', () => ({ installUploadedApp: h.installUploadedApp, checkUploadStatus: h.checkUploadStatus }))

import i18n from '@/i18n'
import { useAppUpload } from '../useAppUpload'

enableAutoUnmount(afterEach)
const file = new File(['x'], 'a.apk')
const onInstalled = vi.fn()

function setup() {
  let api!: ReturnType<typeof useAppUpload>
  const C = defineComponent({ setup() { api = useAppUpload({ onInstalled }); return () => null } })
  const w = mount(C, { global: { plugins: [i18n] } })
  return { api, w }
}
const ok = { status: 1, packageName: 'com.x', appName: 'X', versionName: '1.0', versionCode: 3 }

beforeEach(() => {
  vi.useFakeTimers()
  for (const m of [h.uploadFile, h.installUploadedApp, h.checkUploadStatus, onInstalled]) m.mockReset()
  h.uploadFile.mockResolvedValue({ status: 1, uploadFileName: 'up.apk' })
  h.installUploadedApp.mockResolvedValue(ok)
})
afterEach(() => vi.useRealTimers())

describe('useAppUpload', () => {
  it('uploads, installs, polls 1 s until apkStatus 0, then refreshes', async () => {
    h.checkUploadStatus.mockResolvedValueOnce({ status: 1, apkStatus: 1 })
      .mockResolvedValueOnce({ status: 1, apkStatus: 2 }).mockResolvedValueOnce({ status: 1, apkStatus: 0 })
    const { api } = setup()
    const p = api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await flushPromises()
    expect(h.uploadFile.mock.calls[0]![0]).toBe('api/upload')
    expect(h.installUploadedApp).toHaveBeenCalledWith({ fileName: 'up.apk', packageName: '', appType: 'apk', rebuildImage: true })
    await p
    expect(api.desc.value).toMatchObject({ appName: 'X', versionCode: 3 })
    expect(api.stage.value).toBe('server')
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(3)
    expect(h.checkUploadStatus).toHaveBeenCalledWith('com.x')
    expect(api.stage.value).toBe('done')
    expect(api.packageName.value).toBe('com.x')
    expect(onInstalled).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(3) // polling stopped at the terminal state
    expect(api.busy.value).toBe(false)
  })

  it('apkStatus < 0 is an error and stops polling', async () => {
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: -1 })
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(3000)
    expect(api.stage.value).toBe('error')
    expect(api.message.value).toContain('Error installing APK')
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(1)
    expect(onInstalled).not.toHaveBeenCalled()
  })

  it('upload failure shows the server message and never installs', async () => {
    h.uploadFile.mockResolvedValue({ status: 0, message: 'too big' })
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    expect(api.stage.value).toBe('error')
    expect(api.message.value).toBe('Error uploading APK - too big')
    expect(h.installUploadedApp).not.toHaveBeenCalled()
  })

  it('install (PUT) failure shows the message', async () => {
    h.installUploadedApp.mockResolvedValue({ status: 0, message: 'bad apk' })
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: false })
    expect(api.message.value).toBe('Error installing APK - bad apk')
    expect(api.busy.value).toBe(false)
  })

  it('Cancel aborts the upload request and stops (Review Focus 1)', async () => {
    let signal!: AbortSignal
    h.uploadFile.mockImplementation((_u: string, _f: File, o: { signal: AbortSignal }) => {
      signal = o.signal
      return new Promise((_res, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' }))))
    })
    const { api } = setup()
    const p = api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await flushPromises()
    expect(api.busy.value).toBe(true)
    api.cancel()
    await p
    expect(signal.aborted).toBe(true)
    expect(api.busy.value).toBe(false)
    expect(api.stage.value).toBe('idle')
    expect(h.installUploadedApp).not.toHaveBeenCalled()
  })

  it('Cancel while polling stops the poll loop', async () => {
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 2 })
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(2000)
    const n = h.checkUploadStatus.mock.calls.length
    expect(n).toBeGreaterThan(0)
    api.cancel()
    await vi.advanceTimersByTimeAsync(10000)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(n)
    expect(api.stage.value).toBe('idle')
  })

  it('a late poll reply after Cancel is ignored', async () => {
    let release!: (v: unknown) => void
    h.checkUploadStatus.mockImplementation(() => new Promise((r) => { release = r }))
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(1000)
    api.cancel()
    release({ status: 1, apkStatus: 0 })
    await flushPromises()
    expect(onInstalled).not.toHaveBeenCalled()
    expect(api.stage.value).toBe('idle')
  })

  it('unmount stops polling', async () => {
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 2 })
    const { api, w } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(1000)
    w.unmount()
    const n = h.checkUploadStatus.mock.calls.length
    await vi.advanceTimersByTimeAsync(10000)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(n)
  })

  it('DEB with an APT package and no file skips the upload (server installs by package name)', async () => {
    h.installUploadedApp.mockResolvedValue({ ...ok, packageName: 'htop' })
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 0 })
    const { api } = setup()
    await api.start({ file: null, appType: 'deb', aptPackage: 'htop', rebuildImage: true })
    expect(h.uploadFile).not.toHaveBeenCalled()
    expect(h.installUploadedApp).toHaveBeenCalledWith({ fileName: undefined, packageName: 'htop', appType: 'deb', rebuildImage: true })
  })

  it('DEB with a file uploads it and sends no apt package name', async () => {
    h.checkUploadStatus.mockResolvedValue({ status: 1, apkStatus: 0 })
    const { api } = setup()
    await api.start({ file: new File(['d'], 'a.deb'), appType: 'deb', aptPackage: '', rebuildImage: true })
    expect(h.uploadFile).toHaveBeenCalled()
    expect(h.installUploadedApp).toHaveBeenCalledWith({ fileName: 'up.apk', packageName: '', appType: 'deb', rebuildImage: true })
  })

  it('unmount during the upload aborts it and never installs or polls', async () => {
    let signal!: AbortSignal
    h.uploadFile.mockImplementation((_u: string, _f: File, o: { signal: AbortSignal }) => {
      signal = o.signal
      return new Promise((_res, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('c'), { code: 'ERR_CANCELED' }))))
    })
    const { api, w } = setup()
    const p = api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await flushPromises()
    w.unmount()
    await p
    expect(signal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.installUploadedApp).not.toHaveBeenCalled()
    expect(h.checkUploadStatus).not.toHaveBeenCalled()
  })

  it('unmount during the PUT starts no poll loop', async () => {
    let release!: (v: unknown) => void
    h.installUploadedApp.mockImplementation(() => new Promise((r) => { release = r }))
    const { api, w } = setup()
    const p = api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await flushPromises()
    w.unmount()
    release(ok)
    await p
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.checkUploadStatus).not.toHaveBeenCalled()
  })

  it('an HTTP error (403/500) on the status poll ends it with an error instead of repeating forever', async () => {
    h.checkUploadStatus.mockRejectedValue(new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, { status: 403 } as never))
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.stage.value).toBe('error')
    expect(api.busy.value).toBe(false)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(1)
  })

  it('a network error on the status poll backs off and keeps polling', async () => {
    h.checkUploadStatus.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK')).mockResolvedValue({ status: 1, apkStatus: 0 })
    const { api } = setup()
    await api.start({ file, appType: 'apk', aptPackage: '', rebuildImage: true })
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.stage.value).toBe('server')
    await vi.advanceTimersByTimeAsync(2000)
    expect(h.checkUploadStatus).toHaveBeenCalledTimes(2)
    expect(api.stage.value).toBe('done')
  })
})
