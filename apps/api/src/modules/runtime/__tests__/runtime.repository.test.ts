import { beforeEach, describe, expect, it, vi } from 'vitest'

const { updateMany, findMany, findArchived } = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findMany: vi.fn(),
  findArchived: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    execution: { updateMany },
    runtimeEvent: { findMany },
    runtimeEventPayloadArchive: { findMany: findArchived },
  },
}))

import { findEventsBySourceIds, touchExecutionActivityIfStale } from '../runtime.repository.js'

describe('runtime repository', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('advances lastServerActivityAt only when null or more than 60s older than the event', async () => {
    let storedActivityAt: bigint | null = null
    updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: {
          id: string
          tenantId: string
          OR: [
            { lastServerActivityAt: null },
            { lastServerActivityAt: { lt: bigint } },
          ]
        }
        data: { lastServerActivityAt: bigint }
      }) => {
        const threshold = where.OR[1].lastServerActivityAt.lt
        if (storedActivityAt === null || storedActivityAt < threshold) {
          storedActivityAt = data.lastServerActivityAt
          return { count: 1 }
        }
        return { count: 0 }
      }
    )

    await touchExecutionActivityIfStale('tenant_1', 'agex_1', 1000n)
    expect(updateMany).toHaveBeenLastCalledWith({
      where: {
        id: 'agex_1',
        tenantId: 'tenant_1',
        status: { in: ['queued', 'running'] },
        OR: [
          { lastServerActivityAt: null },
          { lastServerActivityAt: { lt: 940n } },
        ],
      },
      data: { lastServerActivityAt: 1000n },
    })
    expect(storedActivityAt).toBe(1000n)

    // Exactly 60s later is not more than 60s older, so it stays unchanged.
    await touchExecutionActivityIfStale('tenant_1', 'agex_1', 1060n)
    expect(storedActivityAt).toBe(1000n)

    // 61s later passes the 60s threshold and advances the timestamp.
    await touchExecutionActivityIfStale('tenant_1', 'agex_1', 1061n)
    expect(storedActivityAt).toBe(1061n)
  })

  it('returns the preserved payload on duplicate event lookup with its original tenant replay key', async () => {
    findMany.mockResolvedValueOnce([
      {
        id: 'event_original',
        sourceEventId: 'source_1',
        payloadArchivedAt: 5n,
        safeAttributesJson: null,
        omittedAttributes: null,
      },
    ])
    findArchived.mockResolvedValueOnce([
      {
        sourceEventId: 'source_1',
        safeAttributesJson: { category: 'editing' },
        omittedAttributes: ['secret'],
      },
    ])
    expect(
      await findEventsBySourceIds('tenant_1', 'observer_1', ['source_1'])
    ).toMatchObject([
      {
        id: 'event_original',
        safeAttributesJson: { category: 'editing' },
        omittedAttributes: ['secret'],
      },
    ])
    const where = {
      tenantId: 'tenant_1',
      observerInstanceId: 'observer_1',
      sourceEventId: { in: ['source_1'] },
    }
    expect(findMany).toHaveBeenCalledWith({ where })
    expect(findArchived).toHaveBeenCalledWith({ where })
  })

  it('reads the archive only for a repeated event whose payload moved there', async () => {
    findMany.mockResolvedValueOnce([
      {
        id: 'event_1',
        sourceEventId: 'source_1',
        payloadArchivedAt: null,
        safeAttributesJson: {},
        omittedAttributes: [],
      },
    ])
    await findEventsBySourceIds('tenant_1', 'observer_1', ['source_1'])
    expect(findArchived).not.toHaveBeenCalled()
  })
})
