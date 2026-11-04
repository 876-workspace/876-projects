import { describe, expect, it } from 'vitest'
import { trustedProxyHops } from './http.js'

describe('trusted proxy configuration', () => {
  it('does not trust client-supplied forwarding headers by default', () => {
    expect(trustedProxyHops({})).toBe(0)
    expect(trustedProxyHops({ PROJECTS_TRUST_PROXY: '1' })).toBe(1)
  })
  it.each(['true', '-1', '11', '1.5', 'anything'])(
    'rejects an unsafe hop count %s',
    (value) => {
      expect(() => trustedProxyHops({ PROJECTS_TRUST_PROXY: value })).toThrow(
        'PROJECTS_TRUST_PROXY'
      )
    }
  )
})
