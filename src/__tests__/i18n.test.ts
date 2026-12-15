import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type I18nModule = typeof import('@/i18n')

async function loadModule(custom?: Record<string, Record<string, unknown>>): Promise<I18nModule> {
  vi.resetModules()
  if (custom) window.customLocales = custom
  else delete window.customLocales
  return await import('@/i18n')
}

describe('i18n', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('dir')
  })

  afterEach(() => {
    delete window.customLocales
  })

  it('translates a bundled English key', async () => {
    const { default: i18n } = await loadModule()
    expect(i18n.global.t('Dashboard')).toBe('Dashboard')
  })

  it('area files do not rename shared labels (old wording kept)', async () => {
    const { default: i18n } = await loadModule()
    expect(i18n.global.t('Office Phone')).toBe('Office Number')
    expect(i18n.global.t('Mobile Phone')).toBe('Mobile Number')
    expect(i18n.global.t('Admin List')).toBe('Administrators')
  })

  it('merges window.customLocales into the messages of that locale', async () => {
    const { default: i18n } = await loadModule({ en: { Foo: 'Bar' } })
    expect(i18n.global.t('Foo')).toBe('Bar')
    expect(i18n.global.t('Dashboard')).toBe('Dashboard')
  })

  it('sets document dir to rtl for Hebrew (iw) and ltr otherwise', async () => {
    const { setLocale } = await loadModule()
    setLocale('iw')
    expect(document.documentElement.dir).toBe('rtl')
    setLocale('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('resolves a key from a per-area pages file and lets customLocales override it', async () => {
    const { loadMessages } = await loadModule()
    expect((loadMessages(undefined, { './locales/pages/zz.en.json': { default: { PagesKey: 'From page' } } }).en as Record<string, string>).PagesKey).toBe('From page')
    const over = loadMessages({ en: { PagesKey: 'Site' } }, { './locales/pages/zz.en.json': { default: { PagesKey: 'From page' } } })
    expect((over.en as Record<string, string>).PagesKey).toBe('Site')
  })

  describe('browser locale (GAP-A4)', () => {
    it.each([
      [['iw'], 'iw'],
      [['he-IL', 'en'], 'iw'],
      [['he'], 'iw'],
      [['en-US', 'iw'], 'en'],
      [['fr-FR', 'iw-IL'], 'iw'],
      [['fr', 'de'], 'en'],
      [[], 'en'],
      [['KO-kr'], 'ko'],
      [['pt-BR', 'pt'], 'pt-BR'],
      [['pt_PT'], 'en'],
      [['pt_br'], 'pt-BR'],
    ] as [string[], string][])('%j -> %s', async (langs, want) => {
      const { pickLocale } = await loadModule()
      expect(pickLocale(langs, ['en', 'iw', 'ko', 'pt-BR'])).toBe(want)
    })

    it('a site customLocales language counts as a message set; dir follows for iw', async () => {
      const { default: i18n, browserLocale, setLocale } = await loadModule({ ko: { Dashboard: '대시보드' } })
      expect(i18n.global.availableLocales).toEqual(expect.arrayContaining(['en', 'iw', 'ko']))
      expect(browserLocale(i18n.global.availableLocales, { languages: ['ko-KR', 'en'], language: 'ko-KR' })).toBe('ko')
      expect(browserLocale(i18n.global.availableLocales, { languages: ['ja'], language: 'ja' })).toBe('en')
      expect(browserLocale(i18n.global.availableLocales, { languages: [], language: 'he-IL' })).toBe('iw')
      setLocale(browserLocale(i18n.global.availableLocales, { languages: ['he-IL'], language: 'he-IL' }))
      expect(i18n.global.locale.value).toBe('iw')
      expect(document.documentElement.dir).toBe('rtl')
    })
  })
})
