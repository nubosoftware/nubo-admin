import { describe, expect, it } from 'vitest'
import { baseDnFromDomain, buildOuTree, parseLdapUrl, replyError, sameDomain } from '@/pages/ldap/ldap'

describe('ldap helpers', () => {
  it('parseLdapUrl: host, port and type; IPv6 (§3.8-11); default ports; garbage', () => {
    expect(parseLdapUrl('ldap://dc1.corp.local:389')).toEqual({ host: 'dc1.corp.local', port: '389', type: 'ldap://' })
    expect(parseLdapUrl('ldaps://dc1.corp.local:3269')).toEqual({ host: 'dc1.corp.local', port: '3269', type: 'ldaps://' })
    expect(parseLdapUrl('ldaps://[2001:db8::1]:636')).toEqual({ host: '[2001:db8::1]', port: '636', type: 'ldaps://' })
    expect(parseLdapUrl('ldaps://dc1')).toEqual({ host: 'dc1', port: '636', type: 'ldaps://' })
    expect(parseLdapUrl('ldap://dc1')).toEqual({ host: 'dc1', port: '389', type: 'ldap://' })
    expect(parseLdapUrl('nonsense')).toBeNull()
    expect(parseLdapUrl('')).toBeNull()
  })

  it('baseDnFromDomain', () => {
    expect(baseDnFromDomain('corp.example.com')).toBe('DC=corp,DC=example,DC=com')
    expect(baseDnFromDomain('')).toBe('')
  })

  it('sameDomain is case-insensitive and trims', () => {
    expect(sameDomain(' Corp.Local ', 'corp.local')).toBe(true)
    expect(sameDomain('a.local', 'b.local')).toBe(false)
  })

  it('buildOuTree: parent = key minus its first RDN, roots at level 0, checked preselected, orphans dropped', () => {
    const { nodes, checked } = buildOuTree([
      { ouName: 'corp', level: 0, key: 'DC=corp,DC=local' },
      { ouName: 'Sales', level: 1, key: 'OU=Sales,DC=corp,DC=local', checked: true },
      { ouName: 'EU', level: 2, key: 'OU=EU,OU=Sales,DC=corp,DC=local', checked: true },
      { ouName: 'IT', level: 1, key: 'OU=IT,DC=corp,DC=local' },
      { ouName: 'Lost', level: 2, key: 'OU=Lost,OU=Nowhere,DC=corp,DC=local' },
    ])
    expect(nodes).toEqual([
      {
        id: 'DC=corp,DC=local',
        label: 'corp',
        children: [
          { id: 'OU=Sales,DC=corp,DC=local', label: 'Sales', children: [{ id: 'OU=EU,OU=Sales,DC=corp,DC=local', label: 'EU', children: [] }] },
          { id: 'OU=IT,DC=corp,DC=local', label: 'IT', children: [] },
        ],
      },
    ])
    expect(checked).toEqual(['OU=Sales,DC=corp,DC=local', 'OU=EU,OU=Sales,DC=corp,DC=local'])
  })

  it('replyError: {name,message}, string, none', () => {
    const t = (k: string) => k
    expect(replyError(t, { status: 0, message: { name: 'InvalidCredentials', message: 'bad bind' } })).toBe('Error: InvalidCredentials - bad bind')
    expect(replyError(t, { status: 0, message: 'Failed to connect to server' })).toBe('Error: Failed to connect to server')
    expect(replyError(t, { status: 0, message: { message: 'only msg' } })).toBe('Error: only msg')
    expect(replyError(t, { status: 0 })).toBe('Error')
  })
})
