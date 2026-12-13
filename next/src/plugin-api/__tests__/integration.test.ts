import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { applyPluginMessages, createAppI18n, loadMessages } from '@/i18n'
import { buildMenu } from '@/nav/menu'
import { buildChatRoutes, resolveChatNavigation } from '@/nav/chatRoutes'
import { routes as coreRoutes } from '@/router/routes'
import { usePageContextStore } from '@/stores/pageContext'
import { usePluginsStore } from '@/stores/plugins'
import { useSessionStore } from '@/stores/session'
import { pluginMenuEntries } from '../loader'
import { load, session } from './fixtures'

enableAutoUnmount(afterEach)
const opts = { disabled: [] as string[], showActiveDirectory: null as boolean | null }
const keysOf = (groups: ReturnType<typeof buildMenu>) => Object.fromEntries(groups.map((g) => [g.id, g.items.map((i) => i.key)]))

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('plugin menu items', () => {
  it('active plugin: items after the core items of their group, titleKey namespaced, default group plugins', async () => {
    const { result } = await load(['good'])
    const s = session({ perms: { '@/': 'rw' }, activePlugins: ['good'] })
    const groups = buildMenu(s, opts, pluginMenuEntries(result.loaded, s, opts.disabled))
    const k = keysOf(groups)
    expect(k.plugins).toEqual(['GoodMenu'])
    expect(k.workspace).toEqual(['Apps', 'Telephony', 'Recordings', 'GoodAdmin'])
    const items = groups.flatMap((g) => g.items)
    expect(items.find((i) => i.key === 'GoodMenu')).toMatchObject({ titleKey: 'plugins.good.title', to: '/good' })
    expect(items.find((i) => i.key === 'GoodAdmin')).toMatchObject({ titleKey: 'plugins.good.nested.admin' })
  })

  it('inactive plugin, missing permission, not a site admin → hidden', async () => {
    const { result } = await load(['good'])
    const inactive = session({ perms: { '@/': 'rw' }, activePlugins: [] })
    expect(pluginMenuEntries(result.loaded, inactive, [])).toEqual([])
    const orgAdmin = session({ perms: { '/': 'rw' }, activePlugins: ['good'] })
    expect(pluginMenuEntries(result.loaded, orgAdmin, []).map((e) => e.item.key)).toEqual(['GoodMenu'])
    const reader = session({ perms: { '/profiles': 'r' }, activePlugins: ['good'] })
    expect(pluginMenuEntries(result.loaded, reader, [])).toEqual([])
    expect(pluginMenuEntries(result.loaded, session({ isAuthenticated: false, activePlugins: ['good'] }), [])).toEqual([])
  })

  it('disabled keys apply to plugin items too (window.customDisabledMenuItems + plugin disabledMenu)', async () => {
    const { result } = await load(['good'])
    const s = session({ perms: { '@/': 'rw' }, activePlugins: ['good'] })
    // As AppShell: site list + the plugins' disabledMenu.
    const disabled = ['GoodAdmin', ...result.disabledMenu]
    const k = keysOf(buildMenu(s, { ...opts, disabled }, pluginMenuEntries(result.loaded, s, disabled)))
    expect(k.workspace).toEqual(['Apps', 'Recordings'])
    expect(k.plugins).toEqual(['GoodMenu'])
  })

  it('a throwing menu(ctx) drops only that plugin\'s items', async () => {
    const { result } = await load(['good', 'menu-throws'])
    const site = session({ perms: { '@/': 'rw' }, activePlugins: ['good', 'menu-throws'] })
    expect(pluginMenuEntries(result.loaded, site, []).map((e) => e.item.key)).toEqual(['GoodMenu', 'GoodAdmin'])
    expect(console.error).toHaveBeenCalledWith('admin plugin menu-throws: menu() failed: menu boom')
    const org = session({ perms: { '/': 'rw' }, activePlugins: ['good', 'menu-throws'] })
    expect(pluginMenuEntries(result.loaded, org, []).map((e) => e.item.key)).toEqual(['GoodMenu', 'MenuThrows'])
  })

  it('an item reusing a core key is dropped', () => {
    const icon = { name: 'TestIcon' }
    const loaded = [{ id: 'p', locales: {}, menu: [{ key: 'Apps', titleKey: 'x', icon, to: '/x' }, { key: 'P', titleKey: 'y', icon, to: '/y' }] }]
    const s = session({ perms: { '@/': 'rw' }, activePlugins: ['p'] })
    expect(pluginMenuEntries(loaded, s, []).map((e) => e.item.key)).toEqual(['P'])
  })
})

describe('plugin messages', () => {
  it('locales under plugins.<id>, coreLocales deep-merged per key, site customLocales win over coreLocales', () => {
    const m = loadMessages({ en: { Profiles: 'Site profiles' } }, {}, {
      coreLocales: [{ en: { Dashboard: 'A', Profiles: 'A', deep: { x: '1', y: '1' } } }, { en: { deep: { y: '2' } }, iw: { Dashboard: 'ב' } }],
      namespaces: { good: { en: { title: 'Good' }, iw: { title: 'טוב' } }, other: { en: { title: 'Other' } } },
    }) as Record<string, Record<string, unknown>>
    expect(m.en!.Dashboard).toBe('A')
    expect(m.en!.Profiles).toBe('Site profiles')
    expect(m.en!.deep).toEqual({ x: '1', y: '2' })
    expect(m.iw!.Dashboard).toBe('ב')
    expect(m.en!.plugins).toEqual({ good: { title: 'Good' }, other: { title: 'Other' } })
    expect((m.iw!.plugins as Record<string, unknown>).good).toEqual({ title: 'טוב' })
    // Core messages are untouched elsewhere.
    expect(m.en!.Apps).toBe('Apps')
  })

  it('applyPluginMessages updates a live i18n instance', async () => {
    const { result } = await load(['good'])
    const i18n = createAppI18n({})
    applyPluginMessages(i18n, result.messages, {})
    expect(i18n.global.t('plugins.good.title')).toBe('Good plugin')
    expect(i18n.global.t('Dashboard')).toBe('Home base')
  })
})

describe('plugin chat routes', () => {
  it('join the catalogue when the plugin is active and the route gate holds', async () => {
    const { result } = await load(['good'])
    const names = (s: ReturnType<typeof session>) => buildChatRoutes(s, opts, coreRoutes, result.chatRoutes).map((r) => r.name)
    expect(names(session({ perms: { '@/': 'rw' }, activePlugins: ['good'] }))).toEqual(expect.arrayContaining(['GoodHome', 'GoodItem']))
    expect(names(session({ perms: { '@/': 'rw' }, activePlugins: [] }))).not.toContain('GoodHome')
    const org = names(session({ perms: { '/': 'rw' }, activePlugins: ['good'] }))
    expect(org).toContain('GoodHome')
    expect(org).not.toContain('GoodItem')
    expect(names(session({ perms: { '/profiles': 'r' }, activePlugins: ['good'] }))).not.toContain('GoodHome')
  })

  it('the chat can navigate to a plugin route with params', async () => {
    const { result } = await load(['good'])
    const routes = buildChatRoutes(session({ perms: { '@/': 'rw' }, activePlugins: ['good'] }), opts, coreRoutes, result.chatRoutes)
    expect(resolveChatNavigation('GoodItem/42', routes)).toEqual({ name: 'GoodItem', params: { id: '42' } })
  })
})

describe('plugin routes in PluginGate', () => {
  async function mountAt(path: string, setup: (s: ReturnType<typeof useSessionStore>) => void, locale = 'en') {
    const pinia = createPinia()
    setActivePinia(pinia)
    const { result, added } = await load(['good'])
    usePluginsStore().install(result)
    const i18n = createAppI18n({})
    applyPluginMessages(i18n, result.messages, {})
    i18n.global.locale.value = locale as 'en'
    const s = useSessionStore()
    s.isAuthenticated = true
    setup(s)
    const router = createRouter({ history: createMemoryHistory(), routes: [...coreRoutes] })
    for (const r of added) router.addRoute(r)
    await router.push(path)
    const w = mount(RouterView, { global: { plugins: [pinia, router, i18n] } })
    await flushPromises()
    return w
  }

  it('plugin not active → the not-enabled state, page not created', async () => {
    const w = await mountAt('/good/item/7', (s) => (s.permissions = { '@/': 'rw' }))
    expect(w.find('[data-test="plugin-good-gate-inactive"]').exists()).toBe(true)
    expect(w.find('[data-test="good-page"]').exists()).toBe(false)
  })

  it('siteAdmin route for an org admin → no permission', async () => {
    const w = await mountAt('/good/item/7', (s) => {
      s.permissions = { '/': 'rw' }
      s.activePlugins = ['good']
    })
    expect(w.find('[data-test="plugin-good-gate-forbidden"]').exists()).toBe(true)
  })

  it('meta.permission missing → no permission (lazy route)', async () => {
    const w = await mountAt('/good', (s) => {
      s.permissions = { '/profiles': 'r' }
      s.activePlugins = ['good']
    })
    expect(w.find('[data-test="plugin-good-gate-forbidden"]').exists()).toBe(true)
  })

  it('allowed: the page renders with route props, its own messages, the coreLocales override and page context', async () => {
    const w = await mountAt('/good/item/7', (s) => {
      s.permissions = { '@/': 'rw' }
      s.activePlugins = ['good']
    })
    expect(w.find('[data-test="good-page"]').text()).toBe('Hello 7 | Home base')
    expect(usePageContextStore().size()).toBe(1)
  })

  it('lazy route with the permission; Hebrew messages', async () => {
    const w = await mountAt(
      '/good',
      (s) => {
        s.permissions = { '/apps': 'r' }
        s.activePlugins = ['good']
      },
      'iw',
    )
    expect(w.find('[data-test="good-page"]').text()).toContain('שלום all')
  })
})
