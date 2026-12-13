import { describe, expect, it } from 'vitest'
import { adminBody, adminForm, authBody, intInRange, storedAuth } from '@/pages/security/rules'

describe('security rules', () => {
  it('intInRange accepts whole numbers only', () => {
    expect(intInRange('0', 0, 9998)).toBe(true)
    expect(intInRange(' 12 ', 6, 18)).toBe(true)
    for (const bad of ['', '-1', '1.5', '1e3', 'abc', null, undefined]) expect(intInRange(bad, 0, 9998)).toBe(false)
    expect(intInRange('9999', 0, 9998)).toBe(false)
  })

  it('storedAuth normalises a sparse reply without throwing', () => {
    expect(storedAuth({ status: 1 })).toEqual({ passcodeType: '0', minChars: '', expirationDays: '', clientauthtype: 1, secondauthmethod: 3, otptype: 0 })
  })

  it('null/empty numbers fall back; second factor outside 1–3 → 3', () => {
    expect(storedAuth({ status: 1, clientauthtype: null as unknown as number, otptype: '', secondauthmethod: 2 })).toMatchObject({ clientauthtype: 1, otptype: 0, secondauthmethod: 2 })
    expect(storedAuth({ status: 1, secondauthmethod: 7 }).secondauthmethod).toBe(3)
  })

  it('authBody with the block hidden clamps the stored minChars and defaults expiration to "0"', () => {
    const stored = storedAuth({ status: 1, passcodeType: '1', passcodeMinChars: '', passcodeExpirationDays: 'x', clientauthtype: 2 })
    expect(authBody({ ...stored, passcodeType: '0', minChars: '1' }, stored)).toMatchObject({ passcodeType: '1', minChars: 6, expirationDays: '0' })
    const s2 = storedAuth({ status: 1, passcodeMinChars: 12, passcodeExpirationDays: '45', clientauthtype: 2 })
    expect(authBody(s2, s2)).toMatchObject({ minChars: 12, expirationDays: '45' })
  })

  it('adminForm/adminBody round-trip drops unknown keys and unknown character types', () => {
    const f = adminForm({ minLength: '10', requiredCharacterTypes: ['special', 'emoji', 'uppercase'], avoidUserId: 'true', expireSeconds: 900, foo: 1 })
    expect(f.requiredCharacterTypes).toEqual(['uppercase', 'special'])
    const b = adminBody({ ...f, passwordHistoryMonths: '0', maxLoginAttempts: '3' })
    expect(Object.keys(b).sort()).toEqual(['avoidUserId', 'expireSeconds', 'maxLoginAttempts', 'minLength', 'noRepeatedChars', 'noSequentialChars', 'oneLoginPerUser', 'passwordHistoryMonths', 'requiredCharacterTypes'])
    expect(b).toMatchObject({ minLength: 10, avoidUserId: true, expireSeconds: 900, passwordHistoryMonths: 0, maxLoginAttempts: 3 })
  })
})
