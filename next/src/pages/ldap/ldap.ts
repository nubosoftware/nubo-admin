import type { TreeNode } from '@/components/app/TreeSelect.vue'
import type { LdapConnectionType, LdapOU } from '@/api/ldap'

export const LDAP_PORTS: Record<'ldap://' | 'ldaps://', string> = { 'ldap://': '389', 'ldaps://': '636' }

/** `connectionurl` → host / port / type, with `new URL` so IPv6 hosts (`[2001:db8::1]`) parse (ruling §3.8-11). */
export function parseLdapUrl(url: string): { host: string; port: string; type: LdapConnectionType } | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const type = u.protocol === 'ldaps:' ? 'ldaps://' : u.protocol === 'ldap:' ? 'ldap://' : null
  if (!type || !u.hostname) return null
  return { host: u.hostname, port: u.port || LDAP_PORTS[type], type }
}

/** `corp.example.com` → `DC=corp,DC=example,DC=com` (the old create-mode auto-fill). */
export const baseDnFromDomain = (domain: string): string =>
  domain ? domain.split('.').map((p) => `DC=${p}`).join(',') : ''

export const sameDomain = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Tree from the flat `ousList`, as the old page: parent = key minus its first RDN; level 0 = roots; orphans dropped. */
export function buildOuTree(list: LdapOU[]): { nodes: TreeNode[]; checked: string[] } {
  const byKey = new Map<string, TreeNode & { children: TreeNode[] }>()
  for (const ou of list) byKey.set(ou.key, { id: ou.key, label: ou.ouName, children: [] })
  const nodes: TreeNode[] = []
  const checked: string[] = []
  for (const ou of list) {
    const node = byKey.get(ou.key)!
    if (ou.checked) checked.push(ou.key)
    if (ou.level == 0) nodes.push(node)
    else byKey.get(ou.key.split(',').slice(1).join(','))?.children.push(node)
  }
  return { nodes, checked }
}

/** Server message shapes: `{name, message}` → "Error: name - message"; string → "Error: message"; else "Error". */
export function replyError(t: (k: string) => string, reply: { status?: string | number; message?: string | { name?: string; message?: string } } | undefined): string {
  const m = reply?.message
  if (m && typeof m === 'object') {
    if (m.name && m.message) return `${t('Error')}: ${m.name} - ${m.message}`
    if (m.message) return `${t('Error')}: ${m.message}`
    return t('Error')
  }
  return m ? `${t('Error')}: ${m}` : t('Error')
}
