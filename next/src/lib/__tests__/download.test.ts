import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosHeaders } from 'axios'
import { downloadBlob, filenameFromDisposition } from '@/lib/download'

describe('filenameFromDisposition', () => {
  it.each([
    ['attachment; filename="nubo-ca.cer"', 'nubo-ca.cer'],
    ['attachment; filename=plain.log', 'plain.log'],
    ["attachment; filename*=UTF-8''%D7%A9%D7%9C%D7%95%D7%9D.txt", 'שלום.txt'],
    ['attachment; filename="fallback.txt"; filename*=UTF-8\'\'real%20name.txt', 'real name.txt'],
    ['attachment', null],
    ['', null],
    [undefined, null],
  ])('%s -> %s', (cd, name) => expect(filenameFromDisposition(cd)).toBe(name))
  it('strips path parts', () => expect(filenameFromDisposition('attachment; filename="../../etc/x.cer"')).toBe('x.cer'))
})

describe('downloadBlob', () => {
  let clicked: { href: string; download: string; inDom: boolean }[]
  let revoked: string[]
  beforeEach(() => {
    clicked = []
    revoked = []
    URL.createObjectURL = vi.fn(() => 'blob:x1')
    URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, inDom: document.body.contains(this) })
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('saves with the Content-Disposition name, removes the anchor and revokes the URL after the click', async () => {
    const headers = new AxiosHeaders({ 'Content-Disposition': 'attachment; filename="logs.zip"', 'Content-Type': 'application/zip' })
    const name = await downloadBlob({ blob: new Blob(['PK..']), headers }, 'fallback.zip')
    expect(name).toBe('logs.zip')
    expect(clicked).toEqual([{ href: 'blob:x1', download: 'logs.zip', inDom: true }])
    expect(revoked).toEqual(['blob:x1'])
    expect(document.querySelectorAll('a').length).toBe(0)
  })
  it('falls back to the given name; plain header objects work too', async () => {
    expect(await downloadBlob({ blob: new Blob(['abc']), headers: { 'content-type': 'text/plain' } }, 'f.txt')).toBe('f.txt')
    expect(clicked[0]!.download).toBe('f.txt')
  })
  it('a JSON content-type throws with the server message and downloads nothing', async () => {
    const blob = new Blob([JSON.stringify({ status: 0, message: 'File not found' })])
    await expect(downloadBlob({ blob, headers: { 'Content-Type': 'application/json; charset=utf-8' } }, 'f')).rejects.toThrow('File not found')
    expect(clicked).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })
  it('a JSON reply without message throws "Error"', async () => {
    const blob = new Blob(['{"status":0}'])
    await expect(downloadBlob({ blob, headers: { 'content-type': 'application/json' } }, 'f')).rejects.toThrow(/^Error$/)
  })
  it('a small body that parses as {status} throws even with another content-type', async () => {
    const blob = new Blob(['{"status":0,"message":"Not allowed"}'])
    await expect(downloadBlob({ blob, headers: { 'content-type': 'application/octet-stream' } }, 'f')).rejects.toThrow('Not allowed')
  })
  it('a small non-JSON body (or JSON without status) is a file', async () => {
    await downloadBlob({ blob: new Blob(['{not json']), headers: {} }, 'a.txt')
    await downloadBlob({ blob: new Blob(['[1,2]']), headers: {} }, 'b.json')
    expect(clicked.map((c) => c.download)).toEqual(['a.txt', 'b.json'])
  })
})
