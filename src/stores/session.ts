import { defineStore } from 'pinia'
import Bowser from 'bowser'

export interface Org {
  maindomain: string
  orgname?: string
  domainName: string
}

export interface LoginResponse {
  loginToken: string
  mainDomain: string
  firstname: string
  lastname: string
  imageurl: string
  orgs: Omit<Org, 'domainName'>[]
  siteAdmin?: boolean | string
  siteAdminDomain?: string
  permissions?: string
  orgname?: string
  edition?: string
  pluginsEnabled?: boolean
  productName?: string
  deviceTypes?: string[]
  activePlugins?: string[]
}

const truthy = (v: unknown): boolean => v === true || v === 'true' || v === '1' || v === 1

function parseJson<T>(key: string, fallback: T): T {
  const s = localStorage.getItem(key)
  if (!s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}

// crypto.randomUUID is secure-context only; getRandomValues works over plain http too
function uuidv4(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const str = (key: string): string => localStorage.getItem(key) ?? ''

export const useSessionStore = defineStore('session', {
  state: () => ({
    isAuthenticated: false,
    adminLoginToken: '',
    mainDomain: '',
    firstname: '',
    lastname: '',
    imageurl: '',
    email: '',
    orgname: '',
    deviceid: '',
    deviceName: '',
    activationkey: '',
    siteAdminDomain: '',
    siteAdmin: false,
    permissions: {} as Record<string, string>,
    orgs: [] as Org[],
    deviceTypes: [] as string[],
    edition: '',
    activePlugins: [] as string[],
    pluginsEnabled: false,
    productName: '',
  }),
  getters: {
    isEnterprise: (s) => s.edition === 'enterprise',
    isMobile: (s) => s.deviceTypes.includes('mobile'),
    isDesktop: (s) => s.deviceTypes.includes('desktop'),
    displayName: (s) => `${s.firstname} ${s.lastname}`.trim(),
    checkPermission:
      (s) =>
      (perm: string, access: 'r' | 'w' | 'rw' | 'i'): boolean => {
        const perms = s.permissions
        if (!perms || !s.isAuthenticated) return false
        const root = perms['@/'] ? perms['@/'] : perms['/']
        if (perm !== '@/' && root && root === 'rw') return true
        const v = perms[perm]
        return !!v && (v.includes(access) || v === 'rw')
      },
  },
  actions: {
    commit() {
      const set = (k: string, v: unknown) => localStorage.setItem(k, String(v))
      set('isAuthenticated', this.isAuthenticated)
      set('adminLoginToken', this.adminLoginToken)
      set('mainDomain', this.mainDomain)
      set('firstname', this.firstname)
      set('lastname', this.lastname)
      set('imageurl', this.imageurl)
      set('email', this.email)
      set('orgname', this.orgname)
      set('orgs', JSON.stringify(this.orgs))
      set('deviceid', this.deviceid)
      set('deviceName', this.deviceName)
      set('activationkey', this.activationkey)
      set('siteAdmin', this.siteAdmin)
      set('siteAdminDomain', this.siteAdminDomain)
      set('edition', this.edition)
      set('pluginsEnabled', this.pluginsEnabled)
      set('productName', this.productName)
      set('deviceTypes', JSON.stringify(this.deviceTypes))
      set('permissions', JSON.stringify(this.permissions))
      set('activePlugins', JSON.stringify(this.activePlugins))
    },
    load() {
      this.isAuthenticated = truthy(localStorage.getItem('isAuthenticated'))
      this.adminLoginToken = str('adminLoginToken')
      this.mainDomain = str('mainDomain')
      this.firstname = str('firstname')
      this.lastname = str('lastname')
      this.imageurl = str('imageurl')
      this.email = str('email')
      this.orgname = str('orgname')
      const orgs = parseJson<unknown>('orgs', [])
      this.orgs = Array.isArray(orgs) ? (orgs as Org[]) : []
      this.deviceid = str('deviceid')
      if (!this.deviceid) {
        this.deviceid = uuidv4()
        localStorage.setItem('deviceid', this.deviceid)
      }
      this.deviceName = str('deviceName')
      if (!this.deviceName) {
        this.deviceName = `${Bowser.parse(navigator.userAgent).browser.name}`
        localStorage.setItem('deviceName', this.deviceName)
      }
      this.activationkey = str('activationkey')
      this.siteAdmin = truthy(localStorage.getItem('siteAdmin'))
      this.siteAdminDomain = str('siteAdminDomain')
      this.edition = str('edition')
      const plugins = parseJson<unknown>('activePlugins', [])
      this.activePlugins = Array.isArray(plugins) ? (plugins as string[]) : []
      const types = parseJson<unknown>('deviceTypes', [])
      this.deviceTypes = Array.isArray(types) ? (types as string[]) : []
      this.pluginsEnabled = truthy(localStorage.getItem('pluginsEnabled'))
      this.productName = str('productName')
      const perms = parseJson<unknown>('permissions', {})
      this.permissions = perms && typeof perms === 'object' && !Array.isArray(perms) ? (perms as Record<string, string>) : {}
    },
    logout() {
      this.isAuthenticated = false
      this.adminLoginToken = ''
      this.mainDomain = ''
      this.firstname = ''
      this.lastname = ''
      this.imageurl = ''
      this.orgname = ''
      this.siteAdmin = false
      this.siteAdminDomain = ''
      this.commit()
    },
    setOrgs(orgs: Omit<Org, 'domainName'>[]) {
      this.orgs = orgs.map((o) => ({
        ...o,
        domainName: o.orgname ? `${o.orgname} - ${o.maindomain}` : o.maindomain,
      }))
    },
    /**
     * Makes `domain` the active org after the server accepted the switch: `mainDomain` and `orgname` (the org's name
     * from `orgs`, else the domain, as at login), so the switcher label and the chat's org name follow (GAP-A3).
     */
    setActiveOrg(domain: string) {
      const org = this.orgs.find((o) => o.maindomain === domain)
      this.mainDomain = domain
      this.orgname = org?.orgname || domain
      this.commit()
    },
    applyLogin(data: LoginResponse, email: string, defaultProductName: string) {
      this.isAuthenticated = true
      this.adminLoginToken = data.loginToken
      this.mainDomain = data.mainDomain
      this.firstname = data.firstname
      this.lastname = data.lastname
      this.imageurl = data.imageurl
      this.email = email
      this.activePlugins = data.activePlugins || []
      this.setOrgs(data.orgs || [])
      this.siteAdmin = truthy(data.siteAdmin)
      this.siteAdminDomain = data.siteAdminDomain ?? ''
      try {
        this.permissions = JSON.parse(data.permissions as string) ?? {}
      } catch {
        this.permissions = {}
      }
      this.orgname = data.orgname ? data.orgname : data.mainDomain
      this.edition = data.edition || 'enterprise'
      this.pluginsEnabled = typeof data.pluginsEnabled === 'boolean' ? data.pluginsEnabled : false
      this.productName = data.productName || defaultProductName
      this.deviceTypes = data.deviceTypes || ['mobile']
      this.commit()
    },
  },
})
