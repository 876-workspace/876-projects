import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  bindings: [] as unknown[],
  sync: vi.fn(),
  markFailed: vi.fn(),
  flags: vi.fn(),
  people: vi.fn(),
  snapshot: vi.fn(),
}))
vi.mock('../teams.repository.js', () => ({
  prisma: { teamGroupBinding: { findMany: vi.fn(async () => mocks.bindings) } },
}))
vi.mock('../teams.service.js', () => ({
  syncGroupBindingFromSystem: mocks.sync,
  markGroupBindingSyncFailedFromSystem: mocks.markFailed,
}))
vi.mock('../../../platform/team-identity.js', () => ({
  resolveTeamFlags: mocks.flags,
  loadCoreTeamPeople: mocks.people,
  coreTeamGet: vi.fn(),
}))
vi.mock('../../../platform/core-groups.js', () => ({
  readCoreGroupSnapshot: mocks.snapshot,
}))

const { reconcileTeamGroupBindings } =
  await import('../group-reconciliation.js')
const binding = (id: string, groupId: string) => ({
  id,
  tenantId: 'tenant1',
  teamId: `team-${id}`,
  orgGroupId: groupId,
  team: { status: 'active', tenant: { organizationId: 'org1' } },
})

describe('scheduled Team Group reconciliation', () => {
  beforeEach(() => {
    mocks.bindings = []
    mocks.sync.mockReset().mockResolvedValue({ skipped: false, sync: {} })
    mocks.markFailed.mockReset().mockResolvedValue(true)
    mocks.flags
      .mockReset()
      .mockResolvedValue(new Set(['projects_team_group_sync']))
    mocks.people.mockReset().mockResolvedValue([])
    mocks.snapshot.mockReset().mockResolvedValue({
      id: 'group1',
      organizationId: 'org1',
      membershipIds: ['membership1'],
    })
  })

  it('reads a Core Group snapshot once and fans it out to every bound Team', async () => {
    mocks.bindings = [
      binding('binding1', 'group1'),
      binding('binding2', 'group1'),
    ]
    await expect(reconcileTeamGroupBindings()).resolves.toEqual({
      scanned: 2,
      succeeded: 2,
      failed: 0,
      skipped: 0,
    })
    expect(mocks.snapshot).toHaveBeenCalledTimes(1)
    expect(mocks.sync).toHaveBeenCalledTimes(2)
    expect(mocks.markFailed).not.toHaveBeenCalled()
  })

  it('records a failed Core snapshot and does not apply an empty membership set', async () => {
    mocks.bindings = [
      binding('binding1', 'group1'),
      binding('binding2', 'group1'),
    ]
    mocks.snapshot.mockRejectedValue(new Error('Core unavailable'))
    await expect(reconcileTeamGroupBindings()).resolves.toEqual({
      scanned: 2,
      succeeded: 0,
      failed: 2,
      skipped: 0,
    })
    expect(mocks.sync).not.toHaveBeenCalled()
    expect(mocks.markFailed).toHaveBeenCalledTimes(2)
  })

  it('skips organizations where Group sync is disabled', async () => {
    mocks.bindings = [binding('binding1', 'group1')]
    mocks.flags.mockResolvedValue(new Set())
    await expect(reconcileTeamGroupBindings()).resolves.toEqual({
      scanned: 1,
      succeeded: 0,
      failed: 0,
      skipped: 1,
    })
    expect(mocks.people).not.toHaveBeenCalled()
    expect(mocks.snapshot).not.toHaveBeenCalled()
  })
})
