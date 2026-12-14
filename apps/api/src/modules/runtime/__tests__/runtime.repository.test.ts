import { beforeEach, describe, expect, it, vi } from 'vitest'

const { updateMany, findUnique } = vi.hoisted(() => ({ updateMany: vi.fn(), findUnique: vi.fn() }))
vi.mock('../../../db/index.js', () => ({
  prisma: { execution: { updateMany }, runtimeEvent: { findUnique } },
}))

import { findEventBySourceId, touchExecutionActivityIfStale } from '../runtime.repository.js'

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
    findUnique.mockResolvedValueOnce({
      id: 'event_original', safeAttributesJson: null, omittedAttributes: null,
      archivedPayload: { safeAttributesJson: { category: 'editing' }, omittedAttributes: ['secret'] },
    })
    expect(await findEventBySourceId('tenant_1', 'observer_1', 'source_1')).toEqual({
      id: 'event_original', safeAttributesJson: { category: 'editing' }, omittedAttributes: ['secret'],
    })
    expect(findUnique).toHaveBeenCalledWith({
      include: { archivedPayload: { select: { safeAttributesJson: true, omittedAttributes: true } } },
      where: { tenantId_observerInstanceId_sourceEventId: {
        tenantId: 'tenant_1', observerInstanceId: 'observer_1', sourceEventId: 'source_1',
      } },
    })
  })

  it('never advances lastServerActivityAt on an ended execution', async () => {
    // Telemetry for an ended Execution is kept as a record, but it must not
    // revive the Execution's liveness or the Run recovery clock.
    const stored: { status: string; lastServerActivityAt: bigint | null } = {
      status: 'completed',
      lastServerActivityAt: 500n,
    }
    updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: { status?: { in: string[] } }
        data: { lastServerActivityAt: bigint }
      }) => {
        if (where.status && !where.status.in.includes(stored.status))
          return { count: 0 }
        stored.lastServerActivityAt = data.lastServerActivityAt
        return { count: 1 }
      }
    )

    await touchExecutionActivityIfStale('tenant_1', 'agex_1', 1000n)
    expect(stored).toEqual({ status: 'completed', lastServerActivityAt: 500n })
    expect(updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ['queued', 'running'] },
        }),
      })
    )
  })
})
