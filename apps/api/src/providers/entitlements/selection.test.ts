import { afterEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../index.js'
const { resolveModuleEntitlements } = await vi.importActual<
  typeof import('../../platform/module-entitlements.js')
>('../../platform/module-entitlements.js')

afterEach(() => {
  setProvidersForTest()
  vi.unstubAllEnvs()
})

describe('product entitlement composition', () => {
  it('selects local entitlements with local identity unless explicitly overridden', () => {
    vi.stubEnv('IDENTITY_PROVIDER', 'local')
    expect(providers.entitlements).toHaveProperty('resolveModules')
    expect(providers.entitlements).toHaveProperty('resolveTeamEntitlements')
    vi.stubEnv('ENTITLEMENTS_PROVIDER', 'missing')
    setProvidersForTest()
    expect(() => providers.entitlements).toThrow('ENTITLEMENTS_PROVIDER')
  })
})
