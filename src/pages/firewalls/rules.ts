// Pure helpers for the rule dialog (inv §8.3, ruling §8.7-4).
const OCTET = '(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)'
const IP = `${OCTET}(?:\\.${OCTET}){3}`
const SIDE = `${IP}(?:/(?:3[0-2]|[12]?\\d))?`
const DEST_RE = new RegExp(`^${SIDE}(?:-${SIDE})?$`)

export const PORT_PRESETS = ['All', '80 (HTTP)', '443 (HTTPS)', '22 (SSH)', '3389 (RDP)', '5900 (VNC)']
export const PROTOCOLS = ['tcp', 'udp', 'icmp'] as const

/** Error message key, or null when valid. IPv4, IPv4/0-32, or `a.b.c.d-e.f.g.h` (each side may carry a CIDR). */
export const validateDestination = (v: string): string | null => (DEST_RE.test(v.trim()) ? null : 'IP address is not valid')

/** Text before `(`, trimmed; `All` -> "0" (what the server stores). */
export function normalizePort(v: string): string {
  const s = (v.split('(')[0] ?? '').trim()
  return s.toLowerCase() === 'all' ? '0' : s
}

/** `All` or an integer 1-65535 (ruling §8.7-4). */
export function validatePort(v: string): string | null {
  const s = normalizePort(v)
  if (s === '0') return v.trim().toLowerCase().startsWith('all') ? null : 'Port number is not valid'
  return /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 65535 ? null : 'Port number is not valid'
}
