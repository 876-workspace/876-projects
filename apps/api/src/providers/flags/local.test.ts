import { beforeEach, expect, it, vi } from 'vitest'
const { repository } = vi.hoisted(() => ({ repository: { organization: vi.fn(), flags: vi.fn() } }))
vi.mock('../identity/local.repository.js', () => ({ localIdentityRepository: repository }))
import { flagsLocal } from './local.js'
beforeEach(() => {
  vi.clearAllMocks()
  repository.organization.mockResolvedValue({ active: true })
  repository.flags.mockResolvedValue([])
})
it('reads enabled flags for the requested organization without caching grants', async () => {
  repository.flags.mockResolvedValue([{ key: 'teams' }])
  expect(await flagsLocal.resolveTeamFlags('org_local')).toEqual(new Set(['teams']))
  expect(repository.flags).toHaveBeenCalledWith('org_local')
  repository.flags.mockResolvedValue([])
  expect(await flagsLocal.evaluateTeamFlags('org_local')).toEqual(new Set())
})
it('returns no flags for inactive or missing organizations', async () => {
  repository.organization.mockResolvedValue(null)
  expect(await flagsLocal.evaluateTeamFlags('org_missing')).toEqual(new Set())
  expect(repository.flags).not.toHaveBeenCalled()
})
