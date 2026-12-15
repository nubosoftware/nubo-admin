/* eslint-disable vue/one-component-per-file -- test hosts */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, effectScope, h, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { routeKeyOf, usePageContextStore } from '@/stores/pageContext'
import { usePageContext } from '@/composables/usePageContext'

enableAutoUnmount(afterEach)

const extras = { org: { mainDomain: 'nubo0.com', orgName: 'Org' }, admin: { siteAdmin: false, perms: [] }, routes: [] }

describe('pageContext store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  const route = (name: string, fullPath: string, params: Record<string, string> = {}) => ({ name, fullPath, path: fullPath.split('?')[0]!, params })

  it('routeKeyOf = name|fullPath', () => {
    expect(routeKeyOf(route('Profile', '/Profile/a?x=1'))).toBe('Profile|/Profile/a?x=1')
  })
  it('register is O(1) and never runs the getter; snapshot runs only current-route getters', () => {
    const s = usePageContextStore()
    const a = vi.fn(() => ({ view: 'list' }))
    const b = vi.fn(() => ({ view: 'other' }))
    s.register({ routeKey: 'Profiles|/Profiles', section: 'list', get: a })
    s.register({ routeKey: 'Groups|/Groups', section: 'list', get: b })
    expect(a).not.toHaveBeenCalled()
    const snap = s.snapshot(route('Profiles', '/Profiles'), extras)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).not.toHaveBeenCalled()
    expect(snap.page).toEqual({ name: 'Profiles', sections: { list: { view: 'list' } } })
    expect(snap.v).toBe(1)
    expect(snap.org).toEqual(extras.org)
  })
  it('unregister removes; rekey moves an entry to another route key', () => {
    const s = usePageContextStore()
    const id = s.register({ routeKey: 'P|/P/a', section: 's', get: () => ({ view: 'a' }) })
    s.rekey(id, 'P|/P/b')
    expect(s.snapshot(route('P', '/P/a'), extras).page.sections).toEqual({})
    expect(s.snapshot(route('P', '/P/b'), extras).page.sections).toEqual({ s: { view: 'a' } })
    s.unregister(id)
    expect(s.snapshot(route('P', '/P/b'), extras).page.sections).toEqual({})
    expect(s.size()).toBe(0)
  })
  it('a getter that throws gives an error section; one returning undefined is skipped', () => {
    const s = usePageContextStore()
    s.register({ routeKey: 'P|/P', section: 'bad', get: () => { throw new Error('boom') } })
    s.register({ routeKey: 'P|/P', section: 'none', get: () => undefined })
    expect(s.snapshot(route('P', '/P'), extras).page.sections).toEqual({ bad: { error: 'context unavailable' } })
  })
  it('a later registration of the same section name replaces the earlier one in the snapshot', () => {
    const s = usePageContextStore()
    s.register({ routeKey: 'P|/P', section: 'x', get: () => ({ view: '1' }) })
    s.register({ routeKey: 'P|/P', section: 'x', get: () => ({ view: '2' }) })
    expect(s.snapshot(route('P', '/P'), extras).page.sections).toEqual({ x: { view: '2' } })
  })
  it('passes priority and allowPii through to the snapshot builder', () => {
    const s = usePageContextStore()
    s.register({ routeKey: 'P|/P', section: 'dev', get: () => ({ summary: { imei: '1', ipAddress: '2' } }), allowPii: ['imei'] })
    expect(s.snapshot(route('P', '/P'), extras).page.sections).toEqual({ dev: { summary: { imei: '1' } } })
  })
  it('the entries map is not reactive (registering does not trigger watchers)', () => {
    const s = usePageContextStore()
    expect(Object.keys(s.$state)).toEqual([])
  })
})

describe('usePageContext', () => {
  let router: Router
  const getters: Record<string, ReturnType<typeof vi.fn>> = {}

  const Page = (name: string) =>
    defineComponent({
      name,
      setup() {
        const n = ref(0)
        getters[name] = vi.fn(() => ({ view: name, summary: { n: n.value } }))
        usePageContext('main', getters[name] as never, { priority: 5 })
        return () => h('div', name)
      },
    })

  const OrgPage = Page('OrgPage')

  beforeEach(async () => {
    setActivePinia(createPinia())
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'Home', component: Page('HomePage') },
        { path: '/Profile/:id', name: 'Profile', component: Page('ProfilePage') },
        { path: '/Groups', name: 'Groups', component: Page('GroupsPage') },
        { path: '/Org', name: 'Org', component: OrgPage },
        { path: '/Org/:domain', name: 'OrgDomain', component: OrgPage },
      ],
    })
    await router.push('/')
    await router.isReady()
  })
  const mountApp = () => mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } })
  const snap = () => usePageContextStore().snapshot(router.currentRoute.value, extras)

  it('registers under the current route and unregisters on leave', async () => {
    mountApp()
    await flushPromises()
    expect(snap().page).toEqual({ name: 'Home', sections: { main: { view: 'HomePage', summary: { n: 0 } } } })
    await router.push('/Groups')
    await flushPromises()
    expect(snap().page.sections).toEqual({ main: { view: 'GroupsPage', summary: { n: 0 } } })
    expect(usePageContextStore().size()).toBe(1)
  })
  it('re-keys on a param change of the same record (component reused)', async () => {
    await router.push('/Profile/a')
    mountApp()
    await flushPromises()
    expect(snap().route.params).toEqual({ id: 'a' })
    await router.push('/Profile/b')
    await flushPromises()
    expect(usePageContextStore().size()).toBe(1)
    expect(snap().page.sections.main).toEqual({ view: 'ProfilePage', summary: { n: 0 } })
    expect(snap().route.params).toEqual({ id: 'b' })
  })
  it('re-keys on a query change of the same record', async () => {
    mountApp()
    await flushPromises()
    await router.push('/?tab=2')
    await flushPromises()
    expect(snap().page.sections.main).toBeDefined()
  })
  it('re-keys on a replace to a sibling route that reuses the component (Org → OrgDomain)', async () => {
    await router.push('/Org')
    mountApp()
    await flushPromises()
    expect(snap().page.sections.main).toEqual({ view: 'OrgPage', summary: { n: 0 } })
    await router.replace('/Org/acme.com')
    await flushPromises()
    expect(snap().page.name).toBe('OrgDomain')
    expect(snap().page.sections.main).toEqual({ view: 'OrgPage', summary: { n: 0 } })
    expect(usePageContextStore().size()).toBe(1)
  })
  it('getters run only at snapshot time', async () => {
    mountApp()
    await flushPromises()
    await router.push('/Groups')
    await flushPromises()
    expect(getters.HomePage).not.toHaveBeenCalled()
    expect(getters.GroupsPage).not.toHaveBeenCalled()
    snap()
    expect(getters.GroupsPage).toHaveBeenCalledTimes(1)
  })
  it('unregisters when an inner effect scope (tab, dialog) is disposed', async () => {
    const Host = defineComponent({
      setup() {
        const scope = effectScope()
        scope.run(() => usePageContext('dialog', () => ({ view: 'open' })))
        return { scope }
      },
      render: () => h('div'),
    })
    const w = mount(Host, { global: { plugins: [router] } })
    expect(snap().page.sections.dialog).toEqual({ view: 'open' })
    ;(w.vm as unknown as { scope: { stop: () => void } }).scope.stop()
    expect(snap().page.sections.dialog).toBeUndefined()
  })
})
