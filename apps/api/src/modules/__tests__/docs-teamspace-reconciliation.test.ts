import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  groups: [] as unknown[],
  teams: [] as unknown[],
  memberships: [] as unknown[],
  groupUpdates: vi.fn(),
  teamUpdates: vi.fn(),
  apply: vi.fn(),
  flags: vi.fn(),
  people: vi.fn(),
  snapshot: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    docsTeamspaceGroupBinding: {
      findMany: vi.fn(async () => mocks.groups),
      update: mocks.groupUpdates,
      updateMany: mocks.groupUpdates,
    },
    docsTeamspaceTeamBinding: {
      findMany: vi.fn(async () => mocks.teams),
      update: mocks.teamUpdates,
      updateMany: mocks.teamUpdates,
    },
    teamMembership: { findMany: vi.fn(async () => mocks.memberships) },
  },
}))
vi.mock('../docs/docs.teamspace-membership-sync.js', () => ({
  applyDocsTeamspaceMembershipSnapshot: mocks.apply,
}))
vi.mock('../../platform/team-identity.js', () => ({
  resolveTeamFlags: mocks.flags,
  loadCoreTeamPeople: mocks.people,
  coreTeamGet: vi.fn(),
}))
vi.mock('../../platform/core-groups.js', () => ({
  readCoreGroupSnapshot: mocks.snapshot,
}))

const { reconcileDocsTeamspaceBindings } =
  await import('../docs/docs.teamspace-reconciliation.js')
const groupBinding = (id: string, groupId: string) => ({
  id,
  tenantId: 'tenant1',
  teamspaceId: `space-${id}`,
  orgGroupId: groupId,
  teamspace: { allowGuests: false, tenant: { organizationId: 'org1' } },
})
const teamBinding = (id: string, teamId: string) => ({
  id,
  tenantId: 'tenant1',
  teamspaceId: `space-${id}`,
  teamId,
  teamspace: { allowGuests: false, tenant: { organizationId: 'org1' } },
})

describe('scheduled Teamspace binding reconciliation', () => {
  beforeEach(() => {
    mocks.groups = []
    mocks.teams = []
    mocks.memberships = []
    mocks.groupUpdates.mockReset().mockResolvedValue({ count: 1 })
    mocks.teamUpdates.mockReset().mockResolvedValue({ count: 1 })
    mocks.apply.mockReset().mockResolvedValue({ added: 1, removed: 0 })
    mocks.flags.mockReset().mockResolvedValue(new Set(['projects_teamspaces']))
    mocks.people.mockReset().mockResolvedValue([])
    mocks.snapshot.mockReset().mockResolvedValue({ membershipIds: ['mem1'] })
  })

  it('fans out one Core Group snapshot and reconciles Projects Team membership', async () => {
    mocks.groups = [groupBinding('g1', 'group1'), groupBinding('g2', 'group1')]
    mocks.teams = [teamBinding('t1', 'team1'), teamBinding('t2', 'team1')]
    mocks.memberships = [{ teamId: 'team1', membershipId: 'mem2' }]
    await expect(reconcileDocsTeamspaceBindings()).resolves.toEqual({
      groupBindingsScanned: 2,
      teamBindingsScanned: 2,
      groupBindingsSynced: 2,
      teamBindingsSynced: 2,
      failed: 0,
      skipped: 0,
    })
    expect(mocks.snapshot).toHaveBeenCalledTimes(1)
    expect(mocks.apply).toHaveBeenCalledTimes(4)
    expect(mocks.groupUpdates).toHaveBeenCalledTimes(2)
    expect(mocks.teamUpdates).toHaveBeenCalledTimes(2)
  })

  it('marks a failed Core snapshot without applying an empty source set', async () => {
    mocks.groups = [groupBinding('g1', 'group1')]
    mocks.snapshot.mockRejectedValue(new Error('Core unavailable'))
    await expect(reconcileDocsTeamspaceBindings()).resolves.toMatchObject({
      groupBindingsSynced: 0,
      failed: 1,
    })
    expect(mocks.apply).not.toHaveBeenCalled()
    expect(mocks.groupUpdates).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'g1', status: 'active' },
        data: expect.objectContaining({ lastSyncStatus: 'failed' }),
      })
    )
  })

  it('skips all bindings when Teamspaces are disabled for the organization', async () => {
    mocks.groups = [groupBinding('g1', 'group1')]
    mocks.teams = [teamBinding('t1', 'team1')]
    mocks.flags.mockResolvedValue(new Set())
    await expect(reconcileDocsTeamspaceBindings()).resolves.toMatchObject({
      groupBindingsSynced: 0,
      teamBindingsSynced: 0,
      skipped: 2,
    })
    expect(mocks.people).not.toHaveBeenCalled()
    expect(mocks.apply).not.toHaveBeenCalled()
  })
})
