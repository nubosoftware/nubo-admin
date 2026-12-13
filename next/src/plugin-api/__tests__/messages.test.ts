import { afterEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import { describeMessageProblem, messageError, safeT, sanitizeLocales } from '../messages'

afterEach(() => vi.restoreAllMocks())

describe('plugin message syntax (review #1)', () => {
  it('messageError: the messages vue-i18n cannot compile', () => {
    for (const ok of ['plain', 'Hello {name}', "mail {'@'} x", 'a | b', '50%', '']) expect(messageError(ok)).toBeNull()
    expect(messageError('Support (help@corp.com)')).toBe('Invalid linked format')
    expect(messageError('Hello {name')).toBe('Unterminated closing brace')
    expect(messageError('x }')).toBe('Unbalanced closing brace')
    expect(messageError('a |')).toBe('Plural must have messages')
  })

  it('every message messageError accepts renders with vue-i18n, every rejected one throws there', () => {
    const cases = ['plain', 'Hello {name}', 'a@b', 'Hello {name', 'a |', "x {'@'}"]
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: Object.fromEntries(cases.map((c, i) => [`k${i}`, c])) } })
    cases.forEach((c, i) => {
      let threw = false
      try {
        i18n.global.t(`k${i}`)
      } catch {
        threw = true
      }
      expect(threw).toBe(messageError(c) !== null)
    })
  })

  it('sanitizeLocales drops the bad leaves (nested and in arrays), keeps the rest, reports each', () => {
    const { locales, problems } = sanitizeLocales(
      { en: { title: 'Fine', mail: 'a@b.c', nested: { ok: 'Hi {n}', bad: '{x' }, list: ['ok', 'b|'], n: 3 }, iw: { title: 'בסדר' } },
      'coreLocales',
    )
    expect(locales).toEqual({ en: { title: 'Fine', nested: { ok: 'Hi {n}' }, list: ['ok'], n: 3 }, iw: { title: 'בסדר' } })
    expect(problems.map((p) => [p.field, p.locale, p.key])).toEqual([
      ['coreLocales', 'en', 'mail'],
      ['coreLocales', 'en', 'nested.bad'],
      ['coreLocales', 'en', 'list.1'],
    ])
    expect(describeMessageProblem(problems[0]!)).toMatch(/^coreLocales\.en "mail": Invalid linked format \(write a literal @/)
  })

  it('safeT falls back to the key when t throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(safeT((k) => `T:${k}`, 'x')).toBe('T:x')
    expect(
      safeT(() => {
        throw new Error('Message compilation error')
      }, 'plugins.p.title'),
    ).toBe('plugins.p.title')
    expect(console.error).toHaveBeenCalled()
  })
})
