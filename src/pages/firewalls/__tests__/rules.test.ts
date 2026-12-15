import { describe, expect, it } from 'vitest'
import { normalizePort, validateDestination, validatePort } from '../rules'

describe('firewall rule helpers', () => {
  it('destination: ip, cidr, ranges', () => {
    for (const ok of ['10.0.0.1', '10.0.0.0/24', '1.2.3.4/0', '1.1.1.1-1.1.1.9', '1.1.1.0/24-1.1.2.0/24']) expect(validateDestination(ok)).toBeNull()
    for (const bad of ['', '300.1.1.1', '1.2.3', '1.2.3.4/33', 'a.b.c.d', '1.1.1.1-']) expect(validateDestination(bad)).not.toBeNull()
  })
  it('normalizePort: text before "(", All -> 0', () => {
    expect(normalizePort('80 (HTTP)')).toBe('80')
    expect(normalizePort(' All ')).toBe('0')
    expect(normalizePort('443')).toBe('443')
  })
  it('port is All or 1-65535', () => {
    for (const ok of ['All', '1', '65535', '443 (HTTPS)']) expect(validatePort(ok)).toBeNull()
    for (const bad of ['', '0', '65536', '99999', 'x', '1.5', '-1']) expect(validatePort(bad)).not.toBeNull()
  })
})
