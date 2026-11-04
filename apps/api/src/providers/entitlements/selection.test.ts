import { afterEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../index.js'
const { resolveModuleEntitlements } = await vi.importActual<
  typeof import('../../platform/module-entitlements.js')
>('../../platform/module-entitlements.js')
import { resolveTeamEntitlements } from '../../modules/teams/team-entitlements.js'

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

  it('routes domain module and Team decisions through the selected provider', async () => {
    const resolveModules = vi.fn(async () => ['issues'])
    const resolveTeams = vi.fn(async () => ({ maxTeams: 3 }))
    setProvidersForTest({
      entitlements: { resolveModules, resolveTeamEntitlements: resolveTeams },
    })
    expect(await resolveModuleEntitlements('org_local')).toEqual(['issues'])
    expect(await resolveTeamEntitlements('org_local')).toEqual({ maxTeams: 3 })
    expect(resolveModules).toHaveBeenCalledWith('org_local')
    expect(resolveTeams).toHaveBeenCalledWith('org_local')
  })
})
