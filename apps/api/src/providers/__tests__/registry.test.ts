import { afterEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../index.js'

const originalIdentityProvider = process.env.IDENTITY_PROVIDER

afterEach(() => {
  if (originalIdentityProvider === undefined)
    delete process.env.IDENTITY_PROVIDER
  else process.env.IDENTITY_PROVIDER = originalIdentityProvider
  setProvidersForTest()
  vi.unstubAllEnvs()
})

describe('provider registry', () => {
  it('defaults to the 876 implementation', () => {
    delete process.env.IDENTITY_PROVIDER
    expect(providers.identity).toBeDefined()
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
  })

  it('rejects unknown provider values on first use', () => {
    process.env.IDENTITY_PROVIDER = 'missing'
    expect(() => providers.identity).toThrow(
      'IDENTITY_PROVIDER must be 876 or local.'
    )
  })

  it('allows a test override', () => {
    const replacement = { ...providers.identity }
    setProvidersForTest({ identity: replacement })
    expect(providers.identity).toBe(replacement)
  })

  it('selects every local provider and the disk alias without contacting services', () => {
    for (const key of [
      'IDENTITY',
      'FLAGS',
      'STORAGE',
      'BILLING',
      'WORK',
      'TIME',
    ])
      vi.stubEnv(`${key}_PROVIDER`, 'local')
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
    expect(providers.flags.evaluateTeamFlags).toBeTypeOf('function')
    expect(providers.storage.createClient().uploads.create).toBeTypeOf(
      'function'
    )
    expect(providers.billing.createClient().invoices.create).toBeTypeOf(
      'function'
    )
    expect(providers.work.workClient().events.create).toBeTypeOf('function')
    expect(providers.time.kind).toBe('local')
    setProvidersForTest()
    vi.stubEnv('STORAGE_PROVIDER', 'disk')
    expect(providers.storage.createClient().files.retrieve).toBeTypeOf(
      'function'
    )
  })
})
