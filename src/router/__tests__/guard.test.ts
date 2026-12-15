import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { createAppRouter } from '@/router'
import { routes } from '@/router/routes'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

function setup(authed: boolean) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useSessionStore().isAuthenticated = authed
  return createAppRouter(createMemoryHistory())
}

beforeEach(() => localStorage.clear())

describe('auth guard', () => {
  it('redirects unauthenticated /Profiles to Login', async () => {
    const r = setup(false)
    await r.push('/Profiles')
    expect(r.currentRoute.value.name).toBe('Login')
  })
  it('allows /About and /Message unauthenticated', async () => {
    const r = setup(false)
    await r.push('/About')
    expect(r.currentRoute.value.name).toBe('About')
    await r.push('/Message')
    expect(r.currentRoute.value.name).toBe('Message')
  })
  it('lets authenticated users through', async () => {
    const r = setup(true)
    await r.push('/Profiles')
    expect(r.currentRoute.value.name).toBe('Profiles')
  })
})

describe('routes', () => {
  it('has every old path and name', () => {
    const want: Record<string, string> = {
      '/': 'Home', '/Login': 'Login', '/Profiles': 'Profiles', '/Profile/:id': 'ProfileEdit', '/Profile/': 'Profile',
      '/Groups': 'Groups', '/Group/:groupName/:adDomain': 'GroupAD', '/Group/:groupName': 'GroupName', '/Group/': 'Group',
      '/LDAP': 'LDAP', '/Entra': 'Entra', '/LDAP/:addomain': 'LDAPDomain', '/Admins': 'Admins', '/Admin/:email': 'Admin',
      '/Apps': 'Apps', '/App/:packageName': 'App', '/EmailSetup': 'EmailSetup', '/Security': 'Security', '/Orgs': 'Orgs',
      '/Org/:domain': 'OrgDomain', '/Org/': 'Org', '/Report/:reportCode': 'Report', '/Reports': 'Reports',
      '/Platforms': 'Platforms', '/Platform/:platID': 'Platform', '/Logs': 'Logs', '/Telephony': 'Telephony',
      '/Message': 'Message', '/Recordings': 'Recordings', '/Firewalls': 'Firewalls', '/Firewall/:firewall_id': 'Firewall',
      '/Plugins': 'Plugins', '/Plugin/:id': 'Plugin', '/SessionMonitor': 'SessionMonitor', '/SessionView/:id': 'SessionView',
      '/AIUsage': 'AIUsage', '/About': 'About',
    }
    expect(Object.fromEntries(routes.map((r) => [r.path, r.name]))).toEqual(want)
  })
})

describe('M1/M2/M3/M4 page routes', () => {
  const pages: Record<string, string[]> = {
    Home: ['/'], Profiles: ['Profiles'], ProfileEdit: ['Profile'], Profile: ['Profile'], Groups: ['Groups'],
    GroupAD: ['Group'], GroupName: ['Group'], Group: ['Group'], Admins: ['Admins'], Admin: ['Admin'],
    Orgs: ['Orgs'], OrgDomain: ['Org'], Org: ['Org'],
    Apps: ['Apps'], App: ['App'], Telephony: ['Telephony'], Recordings: ['Recordings'], Platforms: ['Platforms'],
    Platform: ['Platform'], Firewalls: ['Firewalls'], Firewall: ['Firewall'],
    Entra: ['Entra'], LDAP: ['Ldap'], LDAPDomain: ['LdapDomain'], EmailSetup: ['Exchange'], Security: ['Security'],
    Reports: ['Reports'], Report: ['Report'], Logs: ['Logs'],
    SessionMonitor: ['SessionMonitor'], SessionView: ['SessionView'], AIUsage: ['AiUsage'],
    Plugins: ['Plugins'], Plugin: ['Plugin'],
  }
  it.each(Object.keys(pages))('%s lazy-loads a stub page, not NotMigrated', async (name) => {
    const route = routes.find((r) => r.name === name)!
    const mod = await (route.component as () => Promise<{ default: { __file?: string } }>)()
    expect(mod.default.__file ?? '').not.toContain('NotMigrated')
    expect(mod.default.__file ?? '').toMatch(/pages\/(dashboard|profiles|profile|groups|admins|orgs|apps|telephony|recordings|platforms|firewalls|entra|ldap|exchange|security|reports|logs|sessionMonitor|aiUsage|plugins)\//)
  })
})

describe('breadcrumbs reset', () => {
  it('afterEach clears ui.breadcrumbs on navigation', async () => {
    const r = setup(true)
    const ui = useUiStore()
    await r.push('/About')
    ui.setBreadcrumbs([{ title: 'Nubo', to: '/' }, { title: 'Users' }])
    expect(ui.breadcrumbs).toHaveLength(2)
    await r.push('/Message')
    expect(ui.breadcrumbs).toEqual([])
  })
  it('keeps breadcrumbs on same-route navigation', async () => {
    const r = setup(true)
    const ui = useUiStore()
    await r.push('/About')
    ui.setBreadcrumbs([{ title: 'Nubo', to: '/' }, { title: 'About' }])
    await r.push({ path: '/About', query: { a: '1' } })
    expect(ui.breadcrumbs).toHaveLength(2)
  })
})
