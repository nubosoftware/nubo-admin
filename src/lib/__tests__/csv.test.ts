import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadCsv, toCsv } from '@/lib/csv'

describe('downloadCsv', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  it('saves a BOM-prefixed CSV blob and revokes its URL only a second after the click', async () => {
    vi.useFakeTimers()
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), 'blob:c1'))
    URL.revokeObjectURL = vi.fn()
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    downloadCsv('users.csv', 'A,B')
    expect(names).toEqual(['users.csv'])
    expect(blob!.type).toBe('text/csv;charset=utf-8')
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:c1')
  })
})

describe('toCsv', () => {
  it('builds header and rows with CRLF', () => {
    expect(toCsv(['A', 'B'], [['1', 2]])).toBe('A,B\r\n1,2')
  })
  it('quotes commas, quotes and newlines; empty for null', () => {
    expect(toCsv(['Last'], [['Doe, J'], ['say "hi"'], ['a\nb'], [null], [undefined]])).toBe(
      'Last\r\n"Doe, J"\r\n"say ""hi"""\r\n"a\nb"\r\n\r\n',
    )
  })
  it('neutralises formula-looking text cells', () => {
    expect(toCsv(['A'], [['=1+1'], ['+x'], ['-x'], ['@x'], [-5], ['ok']])).toBe("A\r\n'=1+1\r\n'+x\r\n'-x\r\n'@x\r\n-5\r\nok")
  })
})
