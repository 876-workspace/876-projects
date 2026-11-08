import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionIdentityUnavailable } from './identity-unavailable.js'

const { coreTeamGet } = vi.hoisted(() => ({ coreTeamGet: vi.fn() }))
vi.mock('./team-identity.js', () => ({
  coreTeamGet,
  loadCoreTeamPeople: vi.fn(),
}))

import { readCoreGroupSnapshot } from './core-groups.js'

const group = {
  object: 'org_group',
  id: 'grp_1',
  organization_id: 'org_1',
  status: 'active',
  deleted_at: null,
}
const member = (id: string, membershipId: string) => ({
  id,
  group_id: 'grp_1',
  membership_id: membershipId,
})

describe('Core Group snapshots', () => {
  beforeEach(() => coreTeamGet.mockReset())

  it('reads and validates all pages before returning membership IDs', async () => {
    coreTeamGet
      .mockResolvedValueOnce(group)
      .mockResolvedValueOnce({
        object: 'list',
        data: [member('gm_1', 'mem_1')],
        has_more: true,
      })
      .mockResolvedValueOnce({
        object: 'list',
        data: [member('gm_2', 'mem_2')],
        has_more: false,
      })

    await expect(readCoreGroupSnapshot('org_1', 'grp_1')).resolves.toEqual({
      id: 'grp_1',
      organizationId: 'org_1',
      membershipIds: ['mem_1', 'mem_2'],
    })
    expect(coreTeamGet.mock.calls[1][0]).toContain('/groups/grp_1/members?')
    expect(coreTeamGet.mock.calls[2][0]).toContain('starting_after=gm_1')
  })

  it('rejects an incomplete page instead of treating it as an empty Group', async () => {
    coreTeamGet
      .mockResolvedValueOnce(group)
      .mockResolvedValueOnce({ object: 'list', data: [], has_more: true })

    await expect(
      readCoreGroupSnapshot('org_1', 'grp_1')
    ).rejects.toBeInstanceOf(SessionIdentityUnavailable)
  })

  it('rejects Groups from another organization and inconsistent member rows', async () => {
    coreTeamGet.mockResolvedValueOnce({ ...group, organization_id: 'org_2' })
    await expect(
      readCoreGroupSnapshot('org_1', 'grp_1')
    ).rejects.toBeInstanceOf(SessionIdentityUnavailable)

    coreTeamGet
      .mockReset()
      .mockResolvedValueOnce(group)
      .mockResolvedValueOnce({
        object: 'list',
        data: [{ ...member('gm_1', 'mem_1'), group_id: 'grp_other' }],
        has_more: false,
      })
    await expect(
      readCoreGroupSnapshot('org_1', 'grp_1')
    ).rejects.toBeInstanceOf(SessionIdentityUnavailable)
  })
})
