import { describe, expect, it } from 'vitest'
import { toCsv } from '@/lib/csv'

describe('toCsv', () => {
  it('builds header and rows with CRLF', () => {
    expect(toCsv(['A', 'B'], [['1', 2]])).toBe('A,B\r\n1,2')
  })
  it('quotes commas, quotes and newlines; empty for null', () => {
    expect(toCsv(['Last'], [['Doe, J'], ['say "hi"'], ['a\nb'], [null], [undefined]])).toBe(
      'Last\r\n"Doe, J"\r\n"say ""hi"""\r\n"a\nb"\r\n\r\n',
    )
  })
})
