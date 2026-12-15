import { describe, expect, it } from 'vitest'
import viteConfig from '../../../vite.config.ts?raw'
import redirectPage from '../../../public/msal-redirect.html?raw'
import { redirectUri } from '@/auth/msLogin'

// Customer Entra app registrations list `<controlPanelURL>html/admin/msal-redirect.html` (the old app's hard-coded
// URI), so the console's redirect URI must stay there under the default base (SysAid 13821 M6, GAP-A5 / D-R13).
describe('MSAL redirect URI', () => {
  // Vitest serves BASE_URL '/', so the build's default base is read from vite.config.ts and passed in.
  const defaultBase = /base: process\.env\.NUBO_ADMIN_BASE \?\? '([^']+)'/.exec(viteConfig)?.[1]

  it('the default build base is /html/admin/ and the redirect page ships in public/', () => {
    expect(defaultBase).toBe('/html/admin/')
    expect(redirectPage.length).toBeGreaterThan(0)
  })

  it('is <origin>/html/admin/msal-redirect.html under the default base', () => {
    expect(redirectUri(defaultBase)).toBe(`${window.location.origin}/html/admin/msal-redirect.html`)
    expect(redirectUri(defaultBase, 'https://cp.example.test/html/admin/#/Login?x=1')).toBe(
      'https://cp.example.test/html/admin/msal-redirect.html',
    )
  })

  it('follows another base (with or without the trailing slash)', () => {
    expect(redirectUri('/html/admin-next', 'https://cp.example.test/html/admin-next/#/Login')).toBe(
      'https://cp.example.test/html/admin-next/msal-redirect.html',
    )
  })
})
