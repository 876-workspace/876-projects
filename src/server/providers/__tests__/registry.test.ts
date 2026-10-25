import { afterEach, describe, expect, it } from 'vitest'
import { providers, setProvidersForTest } from '../index.js'

const originalIdentityProvider = process.env.IDENTITY_PROVIDER

afterEach(() => {
  if (originalIdentityProvider === undefined) delete process.env.IDENTITY_PROVIDER
  else process.env.IDENTITY_PROVIDER = originalIdentityProvider
  setProvidersForTest()
})

describe('provider registry', () => {
  it('defaults to the 876 implementation', () => {
    delete process.env.IDENTITY_PROVIDER
    expect(providers.identity).toBeDefined()
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
  })

  it('rejects unknown provider values on first use', () => {
    process.env.IDENTITY_PROVIDER = 'missing'
    expect(() => providers.identity).toThrow(/IDENTITY_PROVIDER.*missing/)
  })

  it('allows a test override', () => {
    const replacement = { ...providers.identity }
    setProvidersForTest({ identity: replacement })
    expect(providers.identity).toBe(replacement)
  })
})
