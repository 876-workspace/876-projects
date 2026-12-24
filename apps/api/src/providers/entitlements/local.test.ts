import { beforeEach, describe, expect, it, vi } from 'vitest'
const { organization, modules } = vi.hoisted(() => ({
  organization: vi.fn(),
  modules: vi.fn(),
}))
vi.mock('../identity/local.repository.js', () => ({
  localIdentityRepository: { organization, modules },
}))
import { entitlementsLocal } from './local.js'

beforeEach(() => {
  vi.clearAllMocks()
  organization.mockResolvedValue({ id: 'org_local', active: true })
  modules.mockResolvedValue([{ key: 'projects' }, { key: 'issues' }])
})

describe('local product entitlements', () => {

  it('does not manufacture enabled modules for an inactive organization', async () => {
    organization.mockResolvedValue({ active: false })
    expect(await entitlementsLocal.resolveModules('org_local')).toEqual([])
    expect(
      await entitlementsLocal.resolveTeamEntitlements('org_local')
    ).toBeNull()
    expect(modules).not.toHaveBeenCalled()
  })
})
