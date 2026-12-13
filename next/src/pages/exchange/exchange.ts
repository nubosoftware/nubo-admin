/**
 * The server returns `serverUrl` as `https://host[:port]` and `port` always "443": the real port is in the URL
 * (ruling §4.8-1). A bare host (older rows) keeps the returned port. IPv6 hosts keep their brackets.
 */
export function parseExchangeUrl(serverUrl: string, fallbackPort?: string): { host: string; port: string } {
  if (/^https?:\/\//i.test(serverUrl)) {
    try {
      const u = new URL(serverUrl)
      return { host: u.hostname, port: u.port || (u.protocol === 'http:' ? '80' : '443') }
    } catch {
      /* fall through: show it as typed */
    }
  }
  return { host: serverUrl, port: fallbackPort || '443' }
}

/**
 * The server builds `https://<serverUrl>[:port]`, so Server must be a bare host: no scheme, path or `:port`.
 * A colon is only allowed inside a bracketed IPv6 literal (`[2001:db8::1]`).
 */
export function isHostOnly(v: string): boolean {
  const s = v.trim()
  if (s.includes('/')) return false
  if (/^\[[^\]/]+\]$/.test(s)) return true
  return !/[[\]:]/.test(s)
}
