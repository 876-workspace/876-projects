import { beforeEach, describe, expect, it, vi } from 'vitest'

const updateMany = vi.hoisted(() => vi.fn())
vi.mock('../../../db/index.js', () => ({
  prisma: { execution: { updateMany } },
}))

import { touchExecutionActivityIfStale } from '../runtime.repository.js'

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
})
