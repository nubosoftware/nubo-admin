import { describe, expect, it } from 'vitest'
import { parseExchangeUrl } from '@/pages/exchange/exchange'

describe('parseExchangeUrl (§4.8-1)', () => {
  it('port from the URL, default 443, bare host keeps the given port, IPv6', () => {
    expect(parseExchangeUrl('https://mail.corp:8443', '443')).toEqual({ host: 'mail.corp', port: '8443' })
    expect(parseExchangeUrl('https://mail.corp', '443')).toEqual({ host: 'mail.corp', port: '443' })
    expect(parseExchangeUrl('mail.corp', '444')).toEqual({ host: 'mail.corp', port: '444' })
    expect(parseExchangeUrl('mail.corp')).toEqual({ host: 'mail.corp', port: '443' })
    expect(parseExchangeUrl('https://[2001:db8::5]:9443')).toEqual({ host: '[2001:db8::5]', port: '9443' })
  })
})
