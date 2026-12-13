import { describe, expect, it } from 'vitest'
import { AxiosError } from 'axios'
import { errText, httpStatus, isHttpError, replyError, withMessage } from '@/lib/httpError'

const t = (k: string) => (k === 'Error' ? 'שגיאה' : k)
const httpErr = (data: unknown, status = 500) =>
  new AxiosError('Request failed with status code 500', 'ERR_BAD_RESPONSE', undefined, undefined, { status, data } as never)

describe('isHttpError', () => {
  it('is true only for axios errors with a response', () => {
    const withResponse = new AxiosError('x', '403', undefined, undefined, { status: 403 } as never)
    expect(isHttpError(withResponse)).toBe(true)
    expect(isHttpError(new AxiosError('net', 'ERR_NETWORK'))).toBe(false)
    expect(isHttpError(new Error('x'))).toBe(false)
    expect(isHttpError(undefined)).toBe(false)
  })
})

describe('replyError', () => {
  it('{name,message}, {message}, string, none, non-string', () => {
    expect(replyError({ message: { name: 'InvalidCredentials', message: 'bad bind' } }, t)).toBe('שגיאה: InvalidCredentials - bad bind')
    expect(replyError({ message: { message: 'only msg' } }, t)).toBe('שגיאה: only msg')
    expect(replyError({ message: { name: 'OnlyName' } }, t)).toBe('שגיאה')
    expect(replyError({ message: 'Failed to connect to server' }, t)).toBe('שגיאה: Failed to connect to server')
    expect(replyError({ message: '' }, t)).toBe('שגיאה')
    expect(replyError({ message: 42 }, t)).toBe('שגיאה')
    expect(replyError({}, t)).toBe('שגיאה')
    expect(replyError(undefined, t)).toBe('שגיאה')
  })
})

describe('withMessage', () => {
  it('adds only a non-empty string message', () => {
    expect(withMessage('Error', 'bad value')).toBe('Error - bad value')
    expect(withMessage('Error', '')).toBe('Error')
    expect(withMessage('Error', '  ')).toBe('Error')
    expect(withMessage('Error', undefined)).toBe('Error')
    expect(withMessage('Error', { message: 'x' })).toBe('Error')
  })
})

describe('errText', () => {
  it('HTTP error: the server message string, else the fallback (never axios text, never an object)', () => {
    expect(errText(httpErr({ status: 0, message: 'Tenant not found' }), 'Error')).toBe('Tenant not found')
    expect(errText(httpErr({ status: 0, message: { name: 'X', message: 'y' } }), 'Error')).toBe('Error')
    expect(errText(httpErr('<html>'), 'Error')).toBe('Error')
    expect(errText(httpErr(undefined), 'Error')).toBe('Error')
    expect(errText(new AxiosError('Network Error', 'ERR_NETWORK'), 'Error')).toBe('Error')
  })
  it('a plain Error gives its message; anything else the fallback', () => {
    expect(errText(new Error('from blob'), 'Error')).toBe('from blob')
    expect(errText(new Error(''), 'Error')).toBe('Error')
    expect(errText({ message: { a: 1 } }, 'Error')).toBe('Error')
    expect(errText(undefined, 'Error')).toBe('Error')
  })
  it('reads a plugin {error} body when there is no message (inv §0: plugins answer 4xx/5xx {error})', () => {
    expect(errText(httpErr({ error: 'Session not found' }, 404), 'Error')).toBe('Session not found')
    expect(errText(httpErr({ message: 'm', error: 'e' }), 'Error')).toBe('m')
    expect(errText(httpErr({ error: { code: 1 } }), 'Error')).toBe('Error')
    expect(errText(httpErr({ error: '  ' }), 'Error')).toBe('Error')
  })
})

describe('errText with plugin {error} bodies', () => {
  it('reads `error` when there is no `message`; `message` wins when both are set', () => {
    expect(errText(httpErr({ error: 'Session not found' }, 404), 'Error')).toBe('Session not found')
    expect(errText(httpErr({ status: 0, error: ' Chat not found ' }, 404), 'Error')).toBe('Chat not found')
    expect(errText(httpErr({ message: 'm', error: 'e' }), 'Error')).toBe('m')
    expect(errText(httpErr({ message: '', error: 'e' }), 'Error')).toBe('e')
  })
  it('a non-string or empty `error` gives the fallback', () => {
    expect(errText(httpErr({ error: { code: 1 } }), 'Error')).toBe('Error')
    expect(errText(httpErr({ error: '  ' }), 'Error')).toBe('Error')
  })
})

describe('httpStatus', () => {
  it('the response status of an axios error, else undefined', () => {
    expect(httpStatus(httpErr({}, 404))).toBe(404)
    expect(httpStatus(new AxiosError('net', 'ERR_NETWORK'))).toBeUndefined()
    expect(httpStatus(new Error('x'))).toBeUndefined()
  })
})
