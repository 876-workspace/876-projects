import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activeDeliveryScopeSchema } from '@876/projects/contracts'
import { legacyDeliveryScope } from '../delivery.scope-compatibility.js'
import { listActiveDeliveryScopesQuerySchema as httpQuerySchema } from '../delivery.schemas.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  listActiveWork: vi.fn(),
  listActiveMilestoneRollups: vi.fn(),
  listProjections: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../delivery.active-repository.js', () => ({
  listActiveWork: mocks.listActiveWork,
  listActiveMilestoneRollups: mocks.listActiveMilestoneRollups,
}))
vi.mock('../../runtime/index.js', () => ({
  listProjections: mocks.listProjections,
}))

const service = await import('../delivery.active-scope-service.js')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1' },
    error: null,
  })
  mocks.listActiveWork.mockResolvedValue([])
  mocks.listProjections.mockResolvedValue({ data: [], error: null })
})

describe('active delivery scope service', () => {
  it('returns the projection clock even for a confirmed empty snapshot', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    try {
      mocks.listActiveMilestoneRollups.mockResolvedValue([])
      const result = await service.listActiveDeliveryScopes('org_1')
      expect(result).toEqual({
        data: {
          generatedAt: 1000,
          items: [],
          hasMore: false,
          totalCount: null,
        },
        error: null,
      })
    } finally {
      clock.mockRestore()
    }
  })
  it('accepts explicit live projection and attention opt-ins without truthy false coercion', () => {
    expect(
      httpQuerySchema.parse({ liveDelivery: 'true', includeAttention: 'false' })
    ).toMatchObject({ liveDelivery: true, includeAttention: false })
    expect(
      httpQuerySchema.safeParse({ includeAttention: 'anything' }).success
    ).toBe(false)
  })
  it('keeps a Milestone visible briefly between Issue Runs, then hides old status-only work', async () => {
    const now = Math.floor(Date.now() / 1000)
    mocks.listActiveMilestoneRollups.mockResolvedValue([
      {
        id: 'milestone_1',
        key: 'milestone-workspace',
        name: 'Milestone Workspace V1',
        status: 'active',
        projectId: 'project_1',
        projectKey: 'PROJ',
        projectName: '876 Projects',
        issueTotal: 14,
        issueCompleted: 7,
        issueActive: 0,
        issueBlocked: 0,
        lastCompletedIssue: {
          id: 'issue_499',
          identifier: 'PROJ-499',
          title: 'Milestone contracts',
          completedAt: now - 15,
        },
        nextIssue: {
          id: 'issue_500',
          identifier: 'PROJ-500',
          title: 'Mobile Milestone workspace',
          status: 'todo',
          priority: 'high',
        },
        cycle: null,
        latestActivityAt: now - 15,
      },
    ])

    const result = await service.listActiveDeliveryScopes('org_1')

    expect(result.error).toBeNull()
    const legacySchema = activeDeliveryScopeSchema
      .omit({
        lifecycle: true,
        milestoneBreadcrumb: true,
        executions: true,
        briefs: true,
        recentEvents: true,
      })
      .extend({
        presence: activeDeliveryScopeSchema.shape.presence.pick({
          state: true,
          liveAgentCount: true,
          liveRunCount: true,
          lastActivityAt: true,
        }),
        progress: activeDeliveryScopeSchema.shape.progress.pick({
          issueTotal: true,
          issueCompleted: true,
          issueActive: true,
          issueBlocked: true,
          percent: true,
        }),
      })
    expect(
      legacySchema.safeParse(legacyDeliveryScope(result.data!.items[0]!))
        .success
    ).toBe(true)
    expect(result.data?.items).toMatchObject([
      {
        scope: { kind: 'milestone', id: 'milestone_1' },
        deliveryState: 'waiting',
        presence: { state: 'offline', liveAgentCount: 0, liveRunCount: 0 },
        progress: { issueTotal: 14, issueCompleted: 7, percent: 50 },
        currentWork: [],
        lastCompletedIssue: { identifier: 'PROJ-499' },
        nextIssue: { identifier: 'PROJ-500' },
      },
    ])
    expect(mocks.listActiveWork).toHaveBeenNthCalledWith(1, 'tenant_1', {
      projectId: undefined,
      milestoneIds: ['milestone_1'],
      perMilestoneLimit: 6,
      limit: 6,
      liveOnly: false,
      liveView: true,
      includeAttention: undefined,
    })
    expect(mocks.listActiveWork).toHaveBeenNthCalledWith(2, 'tenant_1', {
      projectId: undefined,
      excludeMilestoneIds: ['milestone_1'],
      limit: 100,
      liveOnly: false,
      liveView: true,
      includeAttention: undefined,
    })
    const milestone = mocks.listActiveMilestoneRollups.mock.results[0]!
    const rows = await milestone.value
    rows[0].latestActivityAt = 1
    rows[0].lastCompletedIssue.completedAt = 1
    // Editing planning metadata must not revive old delivery evidence.
    rows[0].latestActivityAt = now
    mocks.listActiveMilestoneRollups.mockResolvedValue(rows)
    expect(
      (await service.listActiveDeliveryScopes('org_1')).data?.items
    ).toEqual([])
  })

  it('uses the Milestone completion timestamp even when its final Issue finished earlier', async () => {
    const now = Math.floor(Date.now() / 1000)
    mocks.listActiveMilestoneRollups.mockResolvedValue([
      {
        id: 'milestone_done',
        key: 'done',
        name: 'Delivered milestone',
        status: 'completed',
        completedAt: now - 30,
        projectId: 'project_1',
        projectKey: 'PROJ',
        projectName: '876 Projects',
        issueTotal: 2,
        issueCompleted: 2,
        issueActive: 0,
        issueBlocked: 0,
        lastCompletedIssue: {
          id: 'issue_1',
          identifier: 'PROJ-1',
          title: 'Earlier work',
          completedAt: now - 3600,
        },
        nextIssue: null,
        cycle: null,
        latestActivityAt: now,
      },
    ])
    const result = await service.listActiveDeliveryScopes('org_1')
    expect(result.data?.items[0]?.lifecycle).toMatchObject({
      state: 'completed-recently',
      completedAt: now - 30,
    })
  })
})
