import { describe, expect, it } from 'vitest'
import { emailSchema, required, requiredMsg, uidSchema } from '@/lib/validation'

const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : r.error!.issues[0].message

describe('validation', () => {
  it('required message', () => {
    expect(requiredMsg).toBe('Field is required')
    expect(msg(required().safeParse(''))).toBe('Field is required')
    expect(required().safeParse('x').success).toBe(true)
  })
  it.each(['a@b.com', 'john.doe@mail-x.co.il', 'a_b@c.d.org'])('email valid %s', (v) => {
    expect(emailSchema.safeParse(v).success).toBe(true)
  })
  it.each(['abc', 'a@b', 'a@b.c', '@b.com', 'a b@c.com', 'a@b..com'])('email invalid %s', (v) => {
    expect(msg(emailSchema.safeParse(v))).toBe('Email must be valid')
  })
  it.each(['abc-12:X', 'A1'])('uid valid %s', (v) => {
    expect(uidSchema.safeParse(v).success).toBe(true)
  })
  it.each(['a b', 'a_b', 'a@b'])('uid invalid %j', (v) => {
    expect(msg(uidSchema.safeParse(v))).toBe('Invalid ID')
  })
  it('empty email / uid: "Field is required" before the format message (GAP-A10)', () => {
    expect(msg(emailSchema.safeParse(''))).toBe('Field is required')
    expect(msg(uidSchema.safeParse(''))).toBe('Field is required')
  })
})
