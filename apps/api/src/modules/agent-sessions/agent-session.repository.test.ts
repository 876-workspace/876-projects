import { describe, expect, it, vi } from 'vitest'
const updateMany = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { execution: { updateMany } } }))
import { touch, reconcile } from './agent-session.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
describe('agent session activity repository', () => {
  it('only touches live session executions owned by the resolved tenant', async () => {
    updateMany.mockResolvedValue({ count: 0 })
    await touch('tenant', 'unknown-or-foreign')
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        id: 'unknown-or-foreign',
        run: { executions: { some: { sessionTitle: { not: null } } } },
        finishedAt: null,
        status: 'running',
      },
      data: { lastServerActivityAt: expect.any(BigInt) },
    })
  })
  it('expires only open tenant-owned executions at the cutoff and ends closed-issue work', async () => {
    const update = vi.fn().mockResolvedValue({ count: 0 })
    const leases = vi.fn()
    const tx = {
      execution: {
        updateMany: update,
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 'stale' }, { id: 'closed' }]),
      },
      runDispatchSupervisor: { findMany: leases },
    } as unknown as Prisma.TransactionClient
    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['stale', 'closed'])
    expect(tx.execution.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50, select: { id: true } })
    )
    const [expired, closed] = update.mock.calls.map(([input]) => input)
    expect(expired.where).toEqual({
      tenantId: 'tenant',
      run: { executions: { some: { sessionTitle: { not: null } } } },
      finishedAt: null,
      sessionOutcome: null,
      status: 'running',
      OR: [
        { lastServerActivityAt: { lte: 6400n } },
        { lastServerActivityAt: null, startedAt: { lte: 6400n } },
        {
          lastServerActivityAt: null,
          startedAt: null,
          createdAt: { lte: 6400n },
        },
      ],
    })
    expect(expired.data).toMatchObject({
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: 10_000n,
    })
    expect(closed.where).toMatchObject({
      tenantId: 'tenant',
      finishedAt: null,
      run: {
        issue: {
          OR: [
            { completedAt: { not: null } },
            { canceledAt: { not: null } },
            { archivedAt: { not: null } },
            { deletedAt: { not: null } },
          ],
        },
      },
    })
    expect(closed.data.reportSummary).toBe('Ended because the issue is closed.')
    // Server-written reasons, so the UI never infers auto-end from summary text.
    expect(expired.data.terminationReason).toMatch(/^auto-ended: /)
    expect(closed.data.terminationReason).toMatch(/^auto-ended: /)
    expect(expired.data).not.toHaveProperty('lastServerActivityAt')
    // A dispatcher lease must not keep a silent session running.
    expect(leases).not.toHaveBeenCalled()
    expect(expired.where).not.toHaveProperty('id')
  })
  it('skips every write when nothing is stale', async () => {
    const update = vi.fn()
    const findMany = vi.fn().mockResolvedValue([])
    const tx = {
      execution: { updateMany: update, findMany },
    } as unknown as Prisma.TransactionClient
    await reconcile(tx, 'tenant', 10_000n)
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(update).not.toHaveBeenCalled()
  })
})
