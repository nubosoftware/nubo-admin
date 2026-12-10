import { describe, expect, it } from 'vitest'
import { AxiosError } from 'axios'
import { isHttpError } from '@/lib/httpError'

describe('isHttpError', () => {
  it('is true only for axios errors with a response', () => {
    const withResponse = new AxiosError('x', '403', undefined, undefined, { status: 403 } as never)
    expect(isHttpError(withResponse)).toBe(true)
    expect(isHttpError(new AxiosError('net', 'ERR_NETWORK'))).toBe(false)
    expect(isHttpError(new Error('x'))).toBe(false)
    expect(isHttpError(undefined)).toBe(false)
  })
})
