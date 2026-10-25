import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  listEventsByRun: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))
vi.mock('../delivery.event-repository.js', () => ({
  listEventsByRun: mocks.listEventsByRun,
}))

const eventService = await import('../delivery.event-service.js')

const timestamp = 1700000000n

function row(id: string) {
  return {
    id,
    tenantId: 'tenant_1',
    projectId: 'prj_1',
    issueId: 'iss_1',
    runId: 'imprun_1',
    subjectType: 'execution',
    subjectId: 'agex_1',
    stepId: null,
    briefId: null,
    executionId: 'agex_1',
    reportId: null,
    eventType: 'execution.started',
    actorType: 'system',
    actorUserId: null,
    actorExecutionId: null,
    metadata: null,
    occurredAt: timestamp,
    createdAt: timestamp,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1' },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'imprun_1', tenantId: 'tenant_1' },
    error: null,
  })
  mocks.listEventsByRun.mockResolvedValue([])
})

describe('run activity', () => {
  it('returns serialized events with cursor pagination', async () => {
    mocks.listEventsByRun.mockResolvedValueOnce([
      row('delevt_1'),
      row('delevt_2'),
    ])
    const result = await eventService.listRunActivity('org_1', 'imprun_1', {
      limit: 1,
    })
    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(['delevt_1'])
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.items[0]).toMatchObject({
      object: 'projects.delivery-event',
      occurredAt: 1700000000,
    })
    expect(mocks.listEventsByRun).toHaveBeenCalledWith('tenant_1', 'imprun_1', {
      limit: 1,
    })
  })

  it('rejects unknown runs before listing', async () => {
    mocks.resolveRun.mockResolvedValueOnce({
      data: null,
      error: { code: 'x', message: 'nope' },
    })
    const result = await eventService.listRunActivity('org_1', 'missing', {
      limit: 10,
    })
    expect(result.error).not.toBeNull()
    expect(mocks.listEventsByRun).not.toHaveBeenCalled()
  })
})
