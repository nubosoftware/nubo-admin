import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { getExtensions, resetExtensions } from '@/extensions/registry'
import { routes as coreRoutes } from '@/router/routes'
import { loadPlugins } from '../loader'
import { defineAdminPlugin } from '../define'
import { load, modules } from './fixtures'

const ALL = ['good', 'import-throws', 'menu-throws', 'v1-esm', 'v1-cjs', 'route-collide', 'wrong-folder', 'not-defined']

describe('plugin loader', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    resetExtensions()
  })
  afterEach(() => vi.restoreAllMocks())

  it('no plugins: empty result', async () => {
    const r = await loadPlugins({}, { coreRoutes, addRoute: () => {} })
    expect(r).toEqual({ records: [], loaded: [], messages: { coreLocales: [], namespaces: {} }, disabledMenu: [], chatRoutes: [] })
  })

  it('a good plugin: loaded, routes added with namespaced titles, pluginId, group and gate meta', async () => {
    const { result, added } = await load(['good'])
    const rec = result.records[0]!
    expect(rec).toMatchObject({ id: 'good', status: 'loaded', routes: ['GoodHome', 'GoodItem'], refusedRoutes: [], menuItems: ['GoodMenu', 'GoodAdmin'], dynamicMenu: false, warnings: [] })
    expect(rec.error).toBeUndefined()
    expect(added.map((r) => r.name)).toEqual(['GoodHome', 'GoodItem'])
    expect(added[0]!.meta).toMatchObject({ pluginId: 'good', titleKey: 'plugins.good.title', group: 'plugins', permission: ['/apps', 'r'] })
    // A titleKey the plugin does not define stays as is (core message or plain text); an existing group is kept.
    expect(added[1]!.meta).toMatchObject({ pluginId: 'good', titleKey: 'Plain title', group: 'workspace', siteAdmin: true })
    expect(result.loaded.map((p) => p.id)).toEqual(['good'])
    expect(result.disabledMenu).toEqual(['Telephony'])
    expect(result.messages.namespaces.good!.en).toMatchObject({ title: 'Good plugin' })
    expect(result.messages.coreLocales).toEqual([{ en: { Dashboard: 'Home base' } }])
  })

  it('meta.chat routes are collected with the route gate', async () => {
    const { result } = await load(['good'])
    expect(result.chatRoutes).toEqual([
      { pluginId: 'good', name: 'GoodHome', description: 'The good plugin page', params: [], permission: ['/apps', 'r'] },
      { pluginId: 'good', name: 'GoodItem', description: 'One good item', params: [{ name: 'id', description: 'The item id' }], siteAdmin: true },
    ])
  })

  it('profile.fields go through the extension registry with the plugin id as source', async () => {
    const register = vi.fn()
    await load(['good'], { registerExtension: register })
    expect(register).toHaveBeenCalledWith('profile.fields', [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }], 'good')
  })

  it('the default registry is the core one', async () => {
    await loadPlugins(modules('good'), { coreRoutes, addRoute: () => {} })
    expect(getExtensions('profile.fields').map((f) => f.key)).toEqual(['orguser'])
  })

  it('every failure stays with its plugin; the others load', async () => {
    const { result } = await load(ALL)
    const by = Object.fromEntries(result.records.map((r) => [r.id, r]))
    expect(Object.keys(by).sort()).toEqual([...ALL].sort())
    expect(by.good!.status).toBe('loaded')
    expect(by['menu-throws']!.status).toBe('loaded')
    expect(by['route-collide']!.status).toBe('loaded')
    expect(by['import-throws']).toMatchObject({ status: 'failed', error: 'boom at import', routes: [] })
    expect(by['v1-esm']!.status).toBe('failed')
    expect(by['v1-esm']!.error).toMatch(/API v1 plugin.*needs migration/)
    expect(by['v1-cjs']!.status).toBe('failed')
    expect(by['wrong-folder']).toMatchObject({ status: 'failed', error: 'descriptor id "something-else" does not match the folder name "wrong-folder"' })
    expect(by['not-defined']).toMatchObject({ status: 'failed', error: 'the default export is not made by defineAdminPlugin()' })
    expect(result.loaded.map((p) => p.id)).toEqual(['good', 'menu-throws', 'route-collide'])
    expect(console.error).toHaveBeenCalledWith('Error loading admin plugin import-throws: boom at import')
  })

  it('route collisions refuse that route only (core name, core path case-insensitive, another plugin, relative path)', async () => {
    const { result, added } = await load(['good', 'route-collide'])
    const rec = result.records.find((r) => r.id === 'route-collide')!
    expect(rec.status).toBe('loaded')
    expect(rec.routes).toEqual(['CollideOk'])
    expect(rec.refusedRoutes).toEqual([
      { name: 'MyProfiles', path: '/profiles', reason: 'route path "/profiles" is already used' },
      { name: 'Apps', path: '/collide/apps', reason: 'route name "Apps" is already used' },
      { name: 'GoodHome', path: '/collide/home', reason: 'route name "GoodHome" is already used' },
      { name: 'Relative', path: 'relative', reason: 'path must be a string starting with "/"' },
    ])
    expect(added.map((r) => r.name)).toEqual(['GoodHome', 'GoodItem', 'CollideOk'])
  })

  it('a function menu is marked dynamic, not called at load', async () => {
    const { result } = await load(['menu-throws'])
    expect(result.records[0]).toMatchObject({ status: 'loaded', dynamicMenu: true, menuItems: [] })
  })

  it('main.ts wins over main.js in the same folder; non-entry paths are ignored', async () => {
    const js = vi.fn(async () => ({ default: defineAdminPlugin({ id: 'dual', routes: [] }) }))
    const ts = vi.fn(async () => ({ default: defineAdminPlugin({ id: 'dual' }) }))
    const r = await loadPlugins(
      { '../plugins/dual/main.js': js, '../plugins/dual/main.ts': ts, '../plugins/dual/other.ts': js },
      { coreRoutes, addRoute: () => {} },
    )
    expect(r.records.map((x) => [x.id, x.status])).toEqual([['dual', 'loaded']])
    expect(ts).toHaveBeenCalledOnce()
    expect(js).not.toHaveBeenCalled()
  })

  it('disabledMenu cannot hide Plugins: warned and ignored, the other keys apply', async () => {
    const r = await loadPlugins(
      {
        '../plugins/hider/main.ts': async () => ({
          default: defineAdminPlugin({ id: 'hider', disabledMenu: ['Telephony', 'Plugins'] }),
        }),
      },
      { coreRoutes, addRoute: () => {} },
    )
    expect(r.disabledMenu).toEqual(['Telephony'])
    expect(r.records[0]).toMatchObject({ status: 'loaded', warnings: ['disabledMenu "Plugins" cannot be hidden by a plugin; ignored'] })
    expect(console.warn).toHaveBeenCalledWith('admin plugin hider: disabledMenu "Plugins" cannot be hidden by a plugin; ignored')
  })

  it('invalid descriptor fields fail the plugin; invalid static menu items are warnings', async () => {
    const r = await loadPlugins(
      {
        '../plugins/badloc/main.ts': async () => ({ default: defineAdminPlugin({ id: 'badloc', locales: { en: 'x' as never } }) }),
        '../plugins/badmenu/main.ts': async () => ({
          default: defineAdminPlugin({ id: 'badmenu', menu: [{ key: 'K', titleKey: 'T', to: '/k' } as never] }),
        }),
        '../plugins/nodefault/main.ts': async () => ({ something: 1 }),
      },
      { coreRoutes, addRoute: () => {} },
    )
    const by = Object.fromEntries(r.records.map((x) => [x.id, x]))
    expect(by.badloc).toMatchObject({ status: 'failed', error: 'locales must be { <locale>: { ...messages } }' })
    expect(by.badmenu).toMatchObject({ status: 'loaded', menuItems: [], warnings: ['menu item "K" needs an icon component'] })
    expect(by.nodefault!.error).toMatch(/no default export/)
  })

  it('routes added to a real router resolve, and core routes keep their pages', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: coreRoutes })
    await loadPlugins(modules('good', 'route-collide'), { coreRoutes, addRoute: (r) => router.addRoute(r), registerExtension: () => {} })
    expect(router.resolve('/good').name).toBe('GoodHome')
    expect(router.resolve('/good/item/7').params).toEqual({ id: '7' })
    expect(router.resolve('/collide').name).toBe('CollideOk')
    expect(router.resolve('/Profiles').name).toBe('Profiles')
    expect(router.hasRoute('MyProfiles')).toBe(false)
  })
})

describe('plugin loader: message syntax (review #1)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    resetExtensions()
  })
  afterEach(() => vi.restoreAllMocks())

  it('messages that do not compile are dropped with a warning; the plugin loads; titleKey falls back', async () => {
    const r = await loadPlugins(
      {
        '../plugins/msgs/main.ts': async () => ({
          default: defineAdminPlugin({
            id: 'msgs',
            routes: [{ path: '/msgs', name: 'Msgs', component: { render: () => null }, meta: { titleKey: 'title' } }],
            locales: { en: { title: 'Support (help@corp.com)', ok: 'Fine {n}' } },
            coreLocales: { en: { Profiles: 'Users {n', Apps: 'Applications' } },
          }),
        }),
      },
      { coreRoutes, addRoute: () => {}, registerExtension: () => {} },
    )
    const rec = r.records[0]!
    expect(rec.status).toBe('loaded')
    expect(rec.warnings).toEqual([
      expect.stringMatching(/^locales\.en "title": Invalid linked format .*; message dropped$/),
      expect.stringMatching(/^coreLocales\.en "Profiles": Unterminated closing brace .*; message dropped$/),
    ])
    expect(r.messages.namespaces.msgs).toEqual({ en: { ok: 'Fine {n}' } })
    expect(r.messages.coreLocales).toEqual([{ en: { Apps: 'Applications' } }])
    // The dropped title is no longer the plugin's: the route title is the key itself.
    expect(r.loaded[0]!.locales).toEqual({ en: { ok: 'Fine {n}' } })
  })
})
