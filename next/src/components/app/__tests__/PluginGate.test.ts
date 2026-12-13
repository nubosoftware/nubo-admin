import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { defineComponent, h as vh } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders } from 'axios'
import i18n from '@/i18n'
import PluginGate from '@/components/app/PluginGate.vue'
import { useSessionStore } from '@/stores/session'

enableAutoUnmount(afterEach)
const g = { global: { plugins: [i18n] } }
const httpErr = (status: number, data: unknown = {}) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } })
const child = vi.fn()
const Child = defineComponent({ setup: () => { child(); return () => vh('p', { 'data-test': 'child' }, 'page') } })
const mountGate = (props: Record<string, unknown>) =>
  mount(PluginGate, { props: { plugin: 'session-monitor', ...props }, slots: { default: () => vh(Child) }, ...g })

describe('PluginGate', () => {
  beforeEach(() => { setActivePinia(createPinia()); child.mockReset() })

  it('plugin not active: the EmptyState with the display name, the slot is never created', () => {
    useSessionStore().activePlugins = ['appbuilder']
    const w = mountGate({ displayName: 'Session monitoring', dataTest: 'sm-gate' })
    expect(w.find('[data-test="sm-gate-inactive"]').text()).toContain('Session monitoring is not enabled on this server')
    expect(w.find('[data-test="child"]').exists()).toBe(false)
    expect(child).not.toHaveBeenCalled()
  })
  it('without a display name the plugin id is shown; default data-test', () => {
    const w = mountGate({})
    expect(w.find('[data-test="plugin-gate-inactive"]').text()).toContain('session-monitor is not enabled on this server')
  })
  it('plugin active: renders the slot', () => {
    useSessionStore().activePlugins = ['session-monitor']
    expect(mountGate({}).find('[data-test="child"]').exists()).toBe(true)
  })
  it('a 404 from the plugin → the same not-enabled state', () => {
    useSessionStore().activePlugins = ['session-monitor']
    const w = mountGate({ error: httpErr(404), displayName: 'Session monitoring' })
    expect(w.find('[data-test="plugin-gate-inactive"]').text()).toContain('Session monitoring is not enabled on this server')
    expect(w.find('[data-test="child"]').exists()).toBe(false)
  })
  it('403 → no permission', () => {
    useSessionStore().activePlugins = ['session-monitor']
    const w = mountGate({ error: httpErr(403) })
    expect(w.find('[data-test="plugin-gate-forbidden"]').text()).toContain("You don't have permission to view this page")
    expect(w.find('[data-test="child"]').exists()).toBe(false)
  })
  it('other errors render the slot (the page shows them)', () => {
    useSessionStore().activePlugins = ['session-monitor']
    expect(mountGate({ error: httpErr(500) }).find('[data-test="child"]').exists()).toBe(true)
    expect(mountGate({ error: httpErr(401) }).find('[data-test="child"]').exists()).toBe(true)
    expect(mountGate({ error: new Error('x') }).find('[data-test="child"]').exists()).toBe(true)
  })
  it('inactive beats the error', () => {
    const w = mountGate({ error: httpErr(403) })
    expect(w.find('[data-test="plugin-gate-inactive"]').exists()).toBe(true)
  })
  it('reacts when the plugin becomes active', async () => {
    const s = useSessionStore()
    const w = mountGate({})
    expect(w.find('[data-test="child"]').exists()).toBe(false)
    s.activePlugins = ['session-monitor']
    await w.vm.$nextTick()
    expect(w.find('[data-test="child"]').exists()).toBe(true)
  })
  it('shows the optional description', () => {
    const w = mountGate({ description: 'Ask the site administrator' })
    expect(w.text()).toContain('Ask the site administrator')
  })

  it("core's text/plain 404 → inactive; the plugin's own JSON {error} 404 renders the slot", () => {
    useSessionStore().activePlugins = ['session-monitor']
    expect(mountGate({ error: httpErr(404, '404 Not Found') }).find('[data-test="plugin-gate-inactive"]').exists()).toBe(true)
    const w = mountGate({ error: httpErr(404, { status: 0, error: 'Session not found' }) })
    expect(w.find('[data-test="plugin-gate-inactive"]').exists()).toBe(false)
    expect(w.find('[data-test="child"]').exists()).toBe(true)
  })
  it('requireSiteAdmin: an admin without @/ rw sees the permission state, the slot is never created', () => {
    const s = useSessionStore()
    s.activePlugins = ['session-monitor']
    s.isAuthenticated = true
    s.permissions = { '/': 'rw' }
    const w = mountGate({ requireSiteAdmin: true })
    expect(w.find('[data-test="plugin-gate-forbidden"]').text()).toContain("You don't have permission to view this page")
    expect(child).not.toHaveBeenCalled()
    // without the prop the gate does not check
    expect(mountGate({}).find('[data-test="child"]').exists()).toBe(true)
  })
  it('requireSiteAdmin: a site admin gets the slot', () => {
    const s = useSessionStore()
    s.activePlugins = ['session-monitor']
    s.isAuthenticated = true
    s.permissions = { '@/': 'rw' }
    expect(mountGate({ requireSiteAdmin: true }).find('[data-test="child"]').exists()).toBe(true)
  })
  it('permission: missing → no permission; held → the slot; inactive still wins', () => {
    const s = useSessionStore()
    s.isAuthenticated = true
    s.permissions = { '/profiles': 'r' }
    expect(mountGate({ permission: ['/apps', 'r'] }).find('[data-test="plugin-gate-inactive"]').exists()).toBe(true)
    s.activePlugins = ['session-monitor']
    expect(mountGate({ permission: ['/apps', 'r'] }).find('[data-test="plugin-gate-forbidden"]').exists()).toBe(true)
    expect(mountGate({ permission: ['/profiles', 'r'] }).find('[data-test="child"]').exists()).toBe(true)
    expect(mountGate({ permission: ['/profiles', 'w'] }).find('[data-test="plugin-gate-forbidden"]').exists()).toBe(true)
  })
})
