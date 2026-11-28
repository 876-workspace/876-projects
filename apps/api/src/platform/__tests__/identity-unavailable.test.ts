import { describe, expect, it } from 'vitest'

import { SessionIdentityUnavailable } from '../identity-unavailable.js'

describe('SessionIdentityUnavailable', () => {
  it('matches its own instances', () => {
    expect(new SessionIdentityUnavailable()).toBeInstanceOf(
      SessionIdentityUnavailable
    )
  })

  it('matches the same-named error a hosted provider throws', () => {
    class HostedSessionIdentityUnavailable extends Error {
      constructor() {
        super('The identity service could not be reached.')
        this.name = 'SessionIdentityUnavailable'
      }
    }
    expect(
      new HostedSessionIdentityUnavailable() instanceof
        SessionIdentityUnavailable
    ).toBe(true)
  })

  it('does not match other errors or values', () => {
    expect(new Error('boom') instanceof SessionIdentityUnavailable).toBe(false)
    expect(
      ({ name: 'SessionIdentityUnavailable' } as unknown) instanceof
        SessionIdentityUnavailable
    ).toBe(false)
  })
})
