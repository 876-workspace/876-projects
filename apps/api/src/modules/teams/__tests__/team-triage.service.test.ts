import { describe, expect, it, vi } from 'vitest'

const tx = vi.hoisted(() => ({
  team: { findFirst: vi.fn(), update: vi.fn() },
  teamAuditEvent: { create: vi.fn() },
}))
vi.mock('../teams.repository.js', () => ({
  prisma: {},
  withLockedTeam: async (
    _tenant: string,
    _team: string,
    work: (db: typeof tx) => unknown
  ) => work(tx),
}))
vi.mock('../../work-structure/index.js', () => ({
  ensureTeamTriageState: vi.fn(),
}))
import { ensureTeamTriageState } from '../../work-structure/index.js'
import { update } from '../teams.service.js'

const principal = {
  kind: 'human' as const,
  tenantId: 'tenant',
  membershipId: 'member',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member' as const,
  permissions: ['projects.edit'],
}
const team = {
  id: 'team',
  tenantId: 'tenant',
  name: 'Team',
  key: 'TEAM',
  slug: 'team',
  parentTeamId: null,
  visibilityUnderPrivateParent: null,
  description: null,
  icon: null,
  color: null,
  accessMode: 'open',
  nonMemberAccess: 'contribute',
  allowGuests: false,
  triageEnabled: false,
  triageApiEnabled: false,
  status: 'active',
  timezone: null,
  retiredAt: null,
  createdAt: 1n,
  updatedAt: 1n,
}

describe('Team triage settings', () => {
  it('updates and serializes settings for an owner and rejects a non-owner', async () => {
    tx.team.findFirst.mockResolvedValueOnce({
      ...team,
      memberships: [
        {
          sources: [
            { sourceType: 'direct', sourceId: '', grantedRole: 'owner' },
          ],
        },
      ],
    })
    tx.team.update.mockResolvedValueOnce({
      ...team,
      triageEnabled: true,
      triageApiEnabled: true,
    })
    const result = await update(
      principal,
      'team',
      { triageEnabled: true, triageApiEnabled: true },
      []
    )
    expect(result).toMatchObject({
      triageEnabled: true,
      triageApiEnabled: true,
    })
    expect(ensureTeamTriageState).toHaveBeenCalledWith(
      tx,
      'tenant',
      'team',
      expect.any(BigInt)
    )
    expect(tx.team.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          triageEnabled: true,
          triageApiEnabled: true,
        }),
      })
    )
    tx.team.findFirst.mockResolvedValueOnce({ ...team, memberships: [] })
    await expect(
      update(principal, 'team', { triageEnabled: false }, [])
    ).rejects.toMatchObject({ code: 'projects/team-not-found' })
    expect(tx.team.update).toHaveBeenCalledTimes(1)
  })
})
