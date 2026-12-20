// Review fixes of the M5 prep (13821): route shadowing (#4), parallel imports with a timeout (#6), profile.fields
// validation (#12), permission tuples (#13), duplicate routes in one plugin (#13), throwing menu getters and pages (#14).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView, type RouteRecordRaw } from 'vue-router'
import { Puzzle } from 'lucide-vue-next'
import i18n from '@/i18n'
import { routes as coreRoutes } from '@/router/routes'
import { useSessionStore } from '@/stores/session'
import { defineAdminPlugin } from '../define'
import { gatePluginComponent, loadPlugins, pluginMenuEntries, type PluginHost } from '../loader'
import { RouteShadowCheck, routePatterns, samplePaths } from '../routeCheck'
import type { AdminPluginDescriptor } from '../types'
import { session } from './fixtures'

enableAutoUnmount(afterEach)
const Page = { render: () => h('p', 'page') }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

/** Loads descriptors (by id, in name order) into a real router seeded with the core routes. */
async function loadInto(descriptors: AdminPluginDescriptor[], host: Partial<PluginHost> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: coreRoutes })
  const modules = Object.fromEntries(
    descriptors.map((d) => [`../plugins/${d.id}/main.ts`, async () => ({ default: defineAdminPlugin(d) })]),
  )
  const registered = vi.fn()
  const result = await loadPlugins(modules, {
    coreRoutes,
    addRoute: (r) => router.addRoute(r),
    removeRoute: (n) => router.removeRoute(n),
    registerExtension: registered,
    ...host,
  })
  return { result, router, registered, rec: (id: string) => result.records.find((r) => r.id === id)! }
}

describe('route shadowing with the matcher (review #4)', () => {
  it('param, regex, static-under-param, case and alias shadowing of core routes are refused; core keeps its pages', async () => {
    const { rec, router } = await loadInto([
      {
        id: 'shadow',
        routes: [
          { path: '/Profile/:uid(\\d+)', name: 'NumProfile', component: Page },
          { path: '/App/com.nubo.x', name: 'OneApp', component: Page },
          { path: '/x', name: 'WithAlias', alias: '/Profile/new', component: Page },
          { path: '/profile/:other', name: 'LowerProfile', component: Page },
          { path: '/Report', name: 'ReportParent', component: Page, children: [{ path: ':code', name: 'ReportChild', component: Page }] },
          { path: '/shadow', name: 'ShadowOk', component: Page },
        ],
      },
    ])
    const r = rec('shadow')
    expect(r.status).toBe('loaded')
    expect(r.routes).toEqual(['ShadowOk'])
    expect(Object.fromEntries(r.refusedRoutes.map((x) => [x.name, x.reason]))).toEqual({
      NumProfile: 'path "/Profile/1" is already served by route "ProfileEdit"',
      OneApp: 'path "/App/com.nubo.x" is already served by route "App"',
      WithAlias: 'path "/Profile/new" is already served by route "ProfileEdit"',
      LowerProfile: 'path "/profile/1" is already served by route "ProfileEdit"',
      ReportChild: undefined,
      ReportParent: 'path "/Report/1" is already served by route "Report"',
    })
    expect(router.resolve('/Profile/123').name).toBe('ProfileEdit')
    expect(router.resolve('/Profile/new').name).toBe('ProfileEdit')
    expect(router.resolve('/App/com.nubo.x').name).toBe('App')
    expect(router.hasRoute('ReportChild')).toBe(false)
    expect(router.resolve('/shadow').name).toBe('ShadowOk')
  })

  it('a later plugin cannot shadow an earlier plugin route; a catch-all that shadows nothing is accepted', async () => {
    const { rec, router } = await loadInto([
      { id: 'a-first', routes: [{ path: '/things/:id', name: 'Things', component: Page }] },
      {
        id: 'b-second',
        routes: [
          { path: '/things/:n(\\d+)', name: 'NumThings', component: Page },
          { path: '/:rest(.*)*', name: 'CatchAll', component: Page },
        ],
      },
    ])
    expect(rec('b-second').refusedRoutes).toEqual([
      { name: 'NumThings', path: '/things/:n(\\d+)', reason: 'path "/things/1" is already served by route "Things"' },
    ])
    expect(rec('b-second').routes).toEqual(['CatchAll'])
    expect(router.resolve('/things/7').name).toBe('Things')
    expect(router.resolve('/Profiles').name).toBe('Profiles')
  })

  it('a path that does not parse refuses that route only, before addRoute; the others register', async () => {
    const added: string[] = []
    const { rec } = await loadInto(
      [
        {
          id: 'badpath',
          routes: [
            { path: '/bad/ok', name: 'Before', component: Page },
            { path: '/bad/:id(', name: 'Broken', component: Page },
            { path: '/bad/after', name: 'After', component: Page },
          ],
        },
      ],
      { addRoute: (r) => void added.push(String(r.name)) },
    )
    const r = rec('badpath')
    expect(r.status).toBe('loaded')
    expect(r.routes).toEqual(['Before', 'After'])
    expect(r.refusedRoutes).toHaveLength(1)
    expect(r.refusedRoutes[0]).toMatchObject({ name: 'Broken', reason: expect.stringMatching(/^invalid path: /) })
    expect(added).toEqual(['Before', 'After'])
  })

  it('duplicate names or paths inside one plugin: the second route is refused', async () => {
    const { rec } = await loadInto([
      {
        id: 'dups',
        routes: [
          { path: '/dup/a', name: 'DupA', component: Page },
          { path: '/dup/b', name: 'DupA', component: Page },
          { path: '/DUP/a/', name: 'DupA2', component: Page },
          { path: '/dup/:p', name: 'DupParam', component: Page },
          { path: '/dup/:q', name: 'DupParam2', component: Page },
        ],
      },
    ])
    expect(rec('dups').routes).toEqual(['DupA', 'DupParam'])
    expect(rec('dups').refusedRoutes.map((x) => [x.name, x.reason])).toEqual([
      ['DupA', 'route name "DupA" is already used'],
      ['DupA2', 'route path "/DUP/a/" is already used'],
      ['DupParam2', 'path "/dup/1" is already served by route "DupParam"'],
    ])
  })

  it('a route the router still refuses at registration is removed again; a plugin that fails later leaves no routes', async () => {
    const removed: string[] = []
    const { rec } = await loadInto([{ id: 'reg', routes: [{ path: '/reg/a', name: 'RegA', component: Page }, { path: '/reg/b', name: 'RegB', component: Page }] }], {
      addRoute: (r) => {
        if (r.name === 'RegB') throw new Error('nope')
      },
      removeRoute: (n) => void removed.push(n),
    })
    expect(rec('reg')).toMatchObject({ status: 'loaded', routes: ['RegA'] })
    expect(rec('reg').refusedRoutes).toEqual([{ name: 'RegB', path: '/reg/b', reason: 'the router refused it: nope' }])
    expect(removed).toEqual(['RegB'])

    const { rec: rec2, router } = await loadInto(
      [{ id: 'late', routes: [{ path: '/late', name: 'Late', component: Page }], extensions: { 'profile.fields': [{ key: 'k', labelKey: 'K', type: 'text' }] } }],
      {
        registerExtension: () => {
          throw new Error('registry down')
        },
      },
    )
    expect(rec2('late')).toMatchObject({ status: 'failed', error: 'registry down', routes: [] })
    expect(router.hasRoute('Late')).toBe(false)
  })

  it('meta.permission must be [path, r|w|rw] and siteAdmin a boolean (review #13)', async () => {
    const { rec } = await loadInto([
      {
        id: 'perm',
        routes: [
          { path: '/perm/a', name: 'EmptyMode', component: Page, meta: { permission: ['/x', ''] as never } },
          { path: '/perm/b', name: 'StringPerm', component: Page, meta: { permission: '/x' as never } },
          { path: '/perm/c', name: 'EmptyPath', component: Page, meta: { permission: ['', 'r'] } },
          { path: '/perm/d', name: 'SiteAdminStr', component: Page, meta: { siteAdmin: 'yes' as never } },
          { path: '/perm/e', name: 'ChildBad', component: Page, children: [{ path: 'c', name: 'ChildBadC', component: Page, meta: { permission: [] as never } }] },
          { path: '/perm/ok', name: 'PermOk', component: Page, meta: { permission: ['/apps', 'rw'], siteAdmin: false } },
        ],
      },
    ])
    expect(rec('perm').routes).toEqual(['PermOk'])
    expect(rec('perm').refusedRoutes.map((x) => x.reason)).toEqual([
      'meta.permission must be [path, "r" | "w" | "rw"]',
      'meta.permission must be [path, "r" | "w" | "rw"]',
      'meta.permission must be [path, "r" | "w" | "rw"]',
      'meta.siteAdmin must be a boolean',
      'meta.permission must be [path, "r" | "w" | "rw"]',
    ])
  })
})

describe('RouteShadowCheck', () => {
  it('samplePaths fills params (nested regex parens, optional dropped)', () => {
    expect(samplePaths('/a/b')).toEqual(['/a/b'])
    expect(samplePaths('/a/:id((?:\\d)+)/x')).toContain('/a/1/x')
    expect(samplePaths('/a/:id?')).toEqual(expect.arrayContaining(['/a/1', '/a']))
    expect(routePatterns({ path: '/p', alias: ['/q'], children: [{ path: 'c', component: Page }, { path: '', component: Page }] } as RouteRecordRaw)).toEqual([
      '/p',
      '/q',
      '/p/c',
      '/q/c',
    ])
  })

  it('a route whose own samples are free but that takes an accepted route’s path is refused (shadow)', () => {
    const check = new RouteShadowCheck([{ path: '/Wiki/:a/:b', name: 'Wiki', component: Page }])
    const verdict = check.accept({ path: '/Wiki/:all([^z]*)', name: 'WikiAll', component: Page })
    expect(verdict).toEqual({ problem: 'it would shadow route "Wiki" (path "/Wiki/1/1")' })
    // Refused routes leave the scratch router as it was.
    expect('undo' in check.accept({ path: '/Wiki2/:a', name: 'WikiAll', component: Page })).toBe(true)
  })
})

describe('parallel plugin imports with a timeout (review #6)', () => {
  it('a hanging import fails only its plugin, after the timeout; the others load; imports start together', async () => {
    const started: string[] = []
    const modules = {
      '../plugins/a-hang/main.ts': () => {
        started.push('a-hang')
        return new Promise<never>(() => {})
      },
      '../plugins/b-ok/main.ts': async () => {
        started.push('b-ok')
        return { default: defineAdminPlugin({ id: 'b-ok' }) }
      },
      '../plugins/c-slow/main.ts': () => {
        started.push('c-slow')
        return new Promise((r) => setTimeout(() => r({ default: defineAdminPlugin({ id: 'c-slow' }) }), 20))
      },
    }
    const t0 = Date.now()
    const r = await loadPlugins(modules, { coreRoutes, addRoute: () => {} }, { importTimeoutMs: 80 })
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(started).toEqual(['a-hang', 'b-ok', 'c-slow'])
    expect(r.records.map((x) => [x.id, x.status, x.error])).toEqual([
      ['a-hang', 'failed', 'import timed out after 0.08 s'],
      ['b-ok', 'loaded', undefined],
      ['c-slow', 'loaded', undefined],
    ])
  })

  it('a synchronous throw from the import function is that plugin’s failure', async () => {
    const r = await loadPlugins(
      {
        '../plugins/sync/main.ts': () => {
          throw new Error('sync boom')
        },
      },
      { coreRoutes, addRoute: () => {} },
    )
    expect(r.records[0]).toMatchObject({ status: 'failed', error: 'sync boom' })
  })
})

describe('profile.fields validation at load (review #12)', () => {
  it('valid entries are registered as plain copies; bad ones are warnings', async () => {
    const { rec, registered } = await loadInto([
      {
        id: 'fields',
        extensions: {
          'profile.fields': [
            { key: 'orguser', labelKey: 'orgUser', type: 'text' },
            null as never,
            { labelKey: 'x', type: 'text' } as never,
            { key: 'nolabel', type: 'text' } as never,
            { key: 'num', labelKey: 'N', type: 'number' as never },
            { key: 'ro', labelKey: 'R', type: 'email', readonly: 'yes' as never },
            { key: 'perm', labelKey: 'P', type: 'text', permission: '' },
            { key: 'orgemail', labelKey: 'orgEmail', type: 'email', readonly: false, permission: '/profiles', extra: 1 } as never,
          ],
        },
      },
    ])
    expect(rec('fields').warnings).toEqual([
      'profile.fields[1] is not an object; ignored',
      'profile.fields[2] needs a string "key"; ignored',
      'profile.fields[3] "nolabel" needs a string "labelKey"; ignored',
      'profile.fields[4] "num" type must be "text" or "email"; ignored',
      'profile.fields[5] "ro" readonly must be a boolean; ignored',
      'profile.fields[6] "perm" permission must be a non-empty string; ignored',
    ])
    expect(registered).toHaveBeenCalledWith(
      'profile.fields',
      [
        { key: 'orguser', labelKey: 'orgUser', type: 'text' },
        { key: 'orgemail', labelKey: 'orgEmail', type: 'email', readonly: false, permission: '/profiles' },
      ],
      'fields',
    )
  })
})

describe('apps.source and app.tabs validation at load', () => {
  const lookup = async () => ({})
  const appliesTo = async () => true
  const component = { render: () => null }
  it('valid items are registered; bad ones are warnings', async () => {
    const { rec, registered } = await loadInto([
      {
        id: 'cat',
        extensions: {
          'apps.source': [{ id: 'good', lookup }, null as never, { id: 'nolookup', lookup: 'x' as never }, { lookup } as never],
          'app.tabs': [
            { value: 'builder', labelKey: 'tab', component, appliesTo },
            { value: 'Bad Value', labelKey: 'tab', component, appliesTo },
            { value: 'nolabel', component, appliesTo } as never,
            { value: 'nocomp', labelKey: 't', component: 3 as never, appliesTo },
            { value: 'noapplies', labelKey: 't', component, appliesTo: 'x' as never },
          ],
        },
      },
    ])
    expect(rec('cat').warnings).toEqual([
      'apps.source[1] is not an object; ignored',
      'apps.source[2] "nolookup" needs a function "lookup"; ignored',
      'apps.source[3] needs a string "id"; ignored',
      'app.tabs[1] "Bad Value" value must match ^[a-z][a-z0-9-]{0,31}$; ignored',
      'app.tabs[2] "nolabel" needs a string "labelKey"; ignored',
      'app.tabs[3] "nocomp" needs a "component"; ignored',
      'app.tabs[4] "noapplies" needs a function "appliesTo"; ignored',
    ])
    expect(registered).toHaveBeenCalledWith('apps.source', [{ id: 'good', lookup }], 'cat')
    expect(registered).toHaveBeenCalledWith('app.tabs', [{ value: 'builder', labelKey: 'tab', component, appliesTo }], 'cat')
  })
  it('a non-array is one warning and the point is ignored', async () => {
    const { rec, registered } = await loadInto([
      { id: 'bad', extensions: { 'apps.source': {} as never, 'app.tabs': 'x' as never } },
    ])
    expect(rec('bad').warnings).toEqual([
      'extensions["apps.source"] must be an array; ignored',
      'extensions["app.tabs"] must be an array; ignored',
    ])
    expect(registered).not.toHaveBeenCalled()
  })
})

describe('menu items and pages (review #14)', () => {
  it('a static menu item with a throwing getter is a warning at load; the others stay', async () => {
    const evil = { key: 'Evil', titleKey: 't', to: '/e', icon: Puzzle }
    Object.defineProperty(evil, 'group', { enumerable: true, get: () => { throw new Error('getter boom') } })
    const { rec, result } = await loadInto([
      {
        id: 'menus',
        menu: [evil as never, { key: 'Fine', titleKey: 'f', to: '/f', icon: Puzzle }, { key: 'BadPerm', titleKey: 'b', to: '/b', icon: Puzzle, permission: ['/x', ''] as never }],
      },
    ])
    expect(rec('menus')).toMatchObject({ status: 'loaded', menuItems: ['Fine'] })
    expect(rec('menus').warnings).toEqual([
      'menu item could not be read: getter boom',
      'menu item "BadPerm": permission must be [path, "r" | "w" | "rw"]',
    ])
    const s = session({ perms: { '@/': 'rw' }, activePlugins: ['menus'] })
    expect(pluginMenuEntries(result.loaded, s, []).map((e) => e.item.key)).toEqual(['Fine'])
  })

  it('a dynamic menu returning a throwing Proxy item drops that item, not the shell', async () => {
    const proxy = new Proxy({}, { get: () => { throw new Error('proxy boom') } })
    const { result } = await loadInto([
      { id: 'dyn', menu: () => [proxy as never, { key: 'DynOk', titleKey: 'd', to: '/d', icon: Puzzle }] },
      { id: 'dyn2', menu: () => [{ key: 'Dyn2', titleKey: 'd', to: '/d2', icon: Puzzle }] },
    ])
    const s = session({ perms: { '@/': 'rw' }, activePlugins: ['dyn', 'dyn2'] })
    expect(pluginMenuEntries(result.loaded, s, []).map((e) => e.item.key)).toEqual(['DynOk', 'Dyn2'])
  })

  it('a plugin page that throws renders the error state, not a blank page', async () => {
    setActivePinia(createPinia())
    useSessionStore().activePlugins = ['crash']
    const Crash = defineComponent({
      setup() {
        throw new Error('page boom')
      },
    })
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: gatePluginComponent('crash', Crash, {}) }] })
    await router.push('/')
    const w = mount(RouterView, { global: { plugins: [router, i18n] } })
    await flushPromises()
    expect(w.find('[data-test="plugin-crash-error"]').text()).toContain('This plugin page failed')
    expect(w.text()).toContain('page boom')
  })
})
