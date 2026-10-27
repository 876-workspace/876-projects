import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../../db/generated/prisma/client.js'

const mocks = vi.hoisted(() => ({
  deliveryEvent: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation({ deliveryEvent: mocks.deliveryEvent }),
    deliveryEvent: mocks.deliveryEvent,
  },
}))

const repository = await import('../delivery.event-repository.js')

const timestamp = 1700000000n

function row(id: string, occurredAt: bigint = timestamp) {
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
    occurredAt,
    createdAt: occurredAt,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.deliveryEvent.create.mockImplementation(async (params) => params.data)
  mocks.deliveryEvent.findFirst.mockResolvedValue(null)
  mocks.deliveryEvent.findMany.mockResolvedValue([])
})

describe('delivery event repository', () => {
  it('reads stage transitions in sequence even when timestamps match', async () => {
    mocks.deliveryEvent.findMany.mockResolvedValueOnce([
      {
        executionId: 'agex_1',
        metadata: { stage: 'verifying', sequence: 1 },
        occurredAt: timestamp,
      },
      {
        executionId: 'agex_1',
        metadata: { stage: 'planning', sequence: 0 },
        occurredAt: timestamp,
      },
    ])
    const tx = {
      deliveryEvent: mocks.deliveryEvent,
    } as unknown as Prisma.TransactionClient
    const events = await repository.listExecutionStageEvents(tx, 'tenant_1', [
      'agex_1',
    ])
    expect(events.map((event) => event.metadata)).toEqual([
      { stage: 'planning', sequence: 0 },
      { stage: 'verifying', sequence: 1 },
    ])
    expect(mocks.deliveryEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant_1',
          executionId: { in: ['agex_1'] },
          eventType: 'execution.stage-changed',
        },
      })
    )
  })

  it('creates an event row', async () => {
    const created = await repository.createDeliveryEvent({
      ...row('delevt_1'),
    })
    expect(created.id).toBe('delevt_1')
    expect(mocks.deliveryEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id: 'delevt_1' }),
      })
    )
  })

  it('pages newest-first with a tuple cursor', async () => {
    mocks.deliveryEvent.findFirst.mockResolvedValueOnce({
      occurredAt: 1700000100n,
      id: 'delevt_9',
    })
    mocks.deliveryEvent.findMany.mockResolvedValueOnce([
      row('delevt_8', 1700000050n),
    ])
    const rows = await repository.listEventsByRun('tenant_1', 'imprun_1', {
      limit: 25,
      startingAfter: 'delevt_9',
    })
    expect(rows.map((r) => r.id)).toEqual(['delevt_8'])
    expect(mocks.deliveryEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant_1',
          runId: 'imprun_1',
        }),
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: 26,
      })
    )
  })

  it('over-fetches by one for hasMore detection', async () => {
    mocks.deliveryEvent.findMany.mockResolvedValueOnce([])
    await repository.listEventsByRun('tenant_1', 'imprun_1', { limit: 10 })
    expect(mocks.deliveryEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 11 })
    )
  })
})
