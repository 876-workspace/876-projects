import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  listActiveWork: vi.fn(),
  listActivePhaseRollups: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../delivery.active-repository.js', () => ({
  listActiveWork: mocks.listActiveWork,
  listActivePhaseRollups: mocks.listActivePhaseRollups,
}))

const service = await import('../delivery.active-scope-service.js')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1' },
    error: null,
  })
  mocks.listActiveWork.mockResolvedValue([])
})

describe('active delivery scope service', () => {
  it('keeps an active Phase visible between Issue Runs', async () => {
    mocks.listActivePhaseRollups.mockResolvedValue([
      {
        id: 'phase_1',
        key: 'phase-workspace',
        name: 'Phase Workspace V1',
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
          title: 'Phase contracts',
          completedAt: 1,
        },
        nextIssue: {
          id: 'issue_500',
          identifier: 'PROJ-500',
          title: 'Mobile Phase workspace',
          status: 'todo',
          priority: 'high',
        },
        cycle: null,
        latestActivityAt: 1,
      },
    ])

    const result = await service.listActiveDeliveryScopes('org_1')

    expect(result.error).toBeNull()
    expect(result.data?.items).toMatchObject([
      {
        scope: { kind: 'phase', id: 'phase_1' },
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
      milestoneIds: ['phase_1'],
      perMilestoneLimit: 6,
      limit: 6,
      liveOnly: false,
    })
    expect(mocks.listActiveWork).toHaveBeenNthCalledWith(2, 'tenant_1', {
      projectId: undefined,
      excludeMilestoneIds: ['phase_1'],
      limit: 100,
      liveOnly: false,
    })
  })
})
