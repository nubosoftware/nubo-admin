import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn() }))
vi.mock('@/api/client', () => ({ http: { post: h.post, put: h.put } }))
import { uploadFile } from '@/api/upload'

beforeEach(() => { h.post.mockReset(); h.put.mockReset() })

describe('uploadFile', () => {
  it('posts multipart with file + fields, timeout, signal; returns data', async () => {
    h.post.mockResolvedValue({ data: { status: 1, uploadFileName: 'x' } })
    const file = new File(['abc'], 'a.apk')
    const signal = new AbortController().signal
    const d = await uploadFile('api/upload', file, { fields: { k: 'v' }, onProgress: vi.fn(), signal })
    expect(d).toEqual({ status: 1, uploadFileName: 'x' })
    const [url, body, cfg] = h.post.mock.calls[0]!
    expect(url).toBe('api/upload')
    expect(body).toBeInstanceOf(FormData)
    expect((body as FormData).get('file')).toBeInstanceOf(File)
    expect((body as FormData).get('k')).toBe('v')
    expect(cfg.timeout).toBe(600000)
    expect(cfg.signal).toBe(signal)
  })
  it('reports progress as a percentage', async () => {
    const onProgress = vi.fn()
    h.post.mockImplementation(async (_u: string, _b: unknown, cfg: { onUploadProgress: (e: { loaded: number; total?: number }) => void }) => {
      cfg.onUploadProgress({ loaded: 25, total: 100 })
      cfg.onUploadProgress({ loaded: 100, total: 100 })
      cfg.onUploadProgress({ loaded: 5 }) // no total: ignored
      return { data: {} }
    })
    await uploadFile('u', new File(['a'], 'a'), { onProgress, signal: new AbortController().signal })
    expect(onProgress.mock.calls).toEqual([[25], [100]])
  })
  it('abort rejects', async () => {
    const ac = new AbortController()
    h.post.mockImplementation((_u, _b, cfg) => new Promise((_, rej) => cfg.signal.addEventListener('abort', () => rej(new Error('canceled')))))
    const p = uploadFile('u', new File(['a'], 'a'), { onProgress: vi.fn(), signal: ac.signal })
    ac.abort()
    await expect(p).rejects.toThrow('canceled')
  })
  it('method PUT (plugin upload), extra headers, custom file field; options are optional', async () => {
    h.put.mockResolvedValue({ data: { status: 1, id: 'p' } })
    const d = await uploadFile('api/plugins', new File(['a'], 'p.tgz'), { method: 'PUT', headers: { 'X-A': '1' }, fileField: 'pkg' })
    expect(d).toEqual({ status: 1, id: 'p' })
    expect(h.post).not.toHaveBeenCalled()
    const [url, body, cfg] = h.put.mock.calls[0]!
    expect(url).toBe('api/plugins')
    expect((body as FormData).get('pkg')).toBeInstanceOf(File)
    expect(cfg.headers).toEqual({ 'X-A': '1' })
  })
})
