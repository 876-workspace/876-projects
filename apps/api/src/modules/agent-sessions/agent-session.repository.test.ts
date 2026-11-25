import { describe, expect, it, vi } from 'vitest'
const { updateMany, bindingUpdateMany } = vi.hoisted(() => ({
  updateMany: vi.fn(),
  bindingUpdateMany: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    execution: { updateMany },
    executionRuntimeBinding: { updateMany: bindingUpdateMany },
  },
}))
import {
  touch,
  listRun,
  reconcile,
  buildServerRecoveryReport,
} from './agent-session.repository.js'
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
    const update = vi.fn().mockResolvedValue({ count: 1 })
    const tx = {
      execution: {
        updateMany: update,
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 'stale' }, { id: 'closed' }]),
      },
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
      runtimeBinding: null,
      // A sub-agent is never stale while its parent is open; it ends on its own stop.
      AND: [
        {
          OR: [
            { parentExecutionId: null },
            {
              parent: {
                is: {
                  OR: [
                    { finishedAt: { not: null } },
                    { sessionOutcome: { not: null } },
                  ],
                },
              },
            },
          ],
        },
      ],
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

  it('reconciles a 10-minute-old heartbeat to lost and writes a server recovery report', async () => {
    const execUpdateMany = vi.fn().mockResolvedValue({ count: 1 })
    const bindingUpdateMany = vi.fn().mockResolvedValue({ count: 1 })
    const reportUpsert = vi.fn().mockResolvedValue({})
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'exec_lost' }]) // pending check
      .mockResolvedValueOnce([
        {
          id: 'exec_lost',
          reportResult: null,
          reportSummary: null,
          terminationReason: null,
          runtimeBinding: {
            runtimeStatus: 'running',
            heartbeatAt: 9_399n,
          },
          reports: [],
        },
      ]) // lostCandidates
      .mockResolvedValueOnce([]) // terminalCandidates
    const tx = {
      execution: { updateMany: execUpdateMany, findMany },
      executionRuntimeBinding: { updateMany: bindingUpdateMany },
      executionReport: { upsert: reportUpsert },
    } as unknown as Prisma.TransactionClient

    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['exec_lost'])
    expect(bindingUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ executionId: 'exec_lost' }),
        data: expect.objectContaining({ runtimeStatus: 'lost' }),
      })
    )
    expect(reportUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          executionId_sourceRef: {
            executionId: 'exec_lost',
            sourceRef: 'server:recovery:exec_lost',
          },
        },
        create: expect.objectContaining({
          kind: 'recovery',
          status: 'partial',
          result: 'failed',
          title: 'Recovery report (synthetic): process lost',
          summary:
            'No process heartbeat for 10 minutes; 876 marked the worker lost. No diff is available on the server; no checks observed.',
        }),
      })
    )
  })

  it('finalizes an execution whose binding has been terminal for >= 120s', async () => {
    const execUpdateMany = vi.fn().mockResolvedValue({ count: 1 })
    const bindingUpdateMany = vi.fn().mockResolvedValue({ count: 0 })
    const reportUpsert = vi.fn().mockResolvedValue({})
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'exec_exited' }]) // pending check
      .mockResolvedValueOnce([]) // lostCandidates
      .mockResolvedValueOnce([
        {
          id: 'exec_exited',
          reportResult: null,
          reportSummary: null,
          terminationReason: null,
          runtimeBinding: {
            runtimeStatus: 'exited',
            runtimeUpdatedAt: 9_870n,
            exitCode: 1,
            terminationReason: null,
          },
          reports: [],
        },
      ]) // terminalCandidates
    const tx = {
      execution: { updateMany: execUpdateMany, findMany },
      executionRuntimeBinding: { updateMany: bindingUpdateMany },
      executionReport: { upsert: reportUpsert },
    } as unknown as Prisma.TransactionClient

    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['exec_exited'])
    expect(reportUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          executionId_sourceRef: {
            executionId: 'exec_exited',
            sourceRef: 'server:recovery:exec_exited',
          },
        },
        create: expect.objectContaining({
          kind: 'recovery',
          status: 'partial',
          result: 'failed',
          title: 'Recovery report (synthetic): worker ended without a report',
          summary:
            "The worker's process ended (exited with code 1) and no report followed. No diff is available on the server; no checks observed.",
        }),
      })
    )
    expect(buildServerRecoveryReport({ kind: 'lost' }).bodyMarkdown).toContain(
      "Inspect the worker's working tree."
    )
  })

  it('guards lostBinding against local/no-heartbeat bindings and recent server activity', async () => {
    const execUpdateMany = vi.fn().mockResolvedValue({ count: 0 })
    const findMany = vi.fn().mockResolvedValue([])
    const bindingUpdateMany = vi.fn()
    const tx = {
      execution: { updateMany: execUpdateMany, findMany },
      executionRuntimeBinding: { updateMany: bindingUpdateMany },
    } as unknown as Prisma.TransactionClient
    await reconcile(tx, 'tenant', 10_000n)
    const whereArg = findMany.mock.calls[0]?.[0]?.where as {
      OR: unknown[]
    }
    const lostBranch = whereArg.OR[2] as {
      AND: unknown[]
      runtimeBinding: { is: { provider?: unknown; OR: unknown[] } }
    }
    expect(lostBranch.runtimeBinding.is.provider).toEqual({ not: 'local' })
    expect(lostBranch.runtimeBinding.is.OR).toEqual([
      { heartbeatAt: { lte: 9_400n } },
      {
        heartbeatAt: null,
        pid: { not: null },
        runtimeUpdatedAt: { lte: 9_400n },
      },
    ])
    expect(lostBranch.AND).toEqual([
      {
        OR: [
          { lastServerActivityAt: null },
          { lastServerActivityAt: { lte: 9_400n } },
        ],
      },
    ])
  })

  it('refreshes non-projects live runtime binding heartbeat when touch updates a session', async () => {
    updateMany.mockResolvedValueOnce({ count: 1 })
    bindingUpdateMany.mockResolvedValueOnce({ count: 1 })
    await touch('tenant', 'exec-live')
    expect(bindingUpdateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: 'exec-live',
        authority: { not: 'projects' },
        runtimeStatus: { in: ['starting', 'connected', 'running'] },
      },
      data: {
        heartbeatAt: expect.any(BigInt),
        runtimeUpdatedAt: expect.any(BigInt),
      },
    })
  })

  it('expands cross-Run children and ancestors recursively in listRun', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        { id: 'root', runId: 'run-a', parentExecutionId: null },
        { id: 'child-b', runId: 'run-b', parentExecutionId: 'root' },
      ])
      .mockResolvedValueOnce([
        { id: 'grandchild-c', runId: 'run-c', parentExecutionId: 'child-b' },
      ])
      .mockResolvedValueOnce([])
    const tx = {
      execution: { findMany },
    } as unknown as Prisma.TransactionClient

    const rows = await listRun(tx, 'tenant', 'run-a')
    expect(rows.map((r) => r.id)).toEqual(['root', 'child-b', 'grandchild-c'])
    expect(findMany).toHaveBeenNthCalledWith(2, {
      where: {
        tenantId: 'tenant',
        id: { notIn: ['root', 'child-b'] },
        OR: [{ parentExecutionId: { in: ['child-b'] } }],
      },
      include: expect.any(Object),
    })
  })

  it('omits candidates that updateMany did not actually change (race condition, Item 20)', async () => {
    // 1. Stale/closed candidates with count: 0 return []
    const staleUpdate = vi.fn().mockResolvedValue({ count: 0 })
    const staleTx = {
      execution: {
        updateMany: staleUpdate,
        findMany: vi.fn().mockResolvedValue([{ id: 'raced_stale' }]),
      },
    } as unknown as Prisma.TransactionClient
    expect(await reconcile(staleTx, 'tenant', 10_000n)).toEqual([])

    // 2. Lost and terminal candidates with count: 0 are excluded from returned ids
    const bindingExecUpdate = vi
      .fn()
      .mockResolvedValueOnce({ count: 0 }) // stale
      .mockResolvedValueOnce({ count: 0 }) // closed
      .mockResolvedValueOnce({ count: 0 }) // lost candidate raced
      .mockResolvedValueOnce({ count: 0 }) // terminal candidate raced
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'raced_lost' }, { id: 'raced_terminal' }])
      .mockResolvedValueOnce([
        {
          id: 'raced_lost',
          reportResult: null,
          reportSummary: null,
          terminationReason: null,
          runtimeBinding: { runtimeStatus: 'running', heartbeatAt: 9_399n },
          reports: [],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'raced_terminal',
          reportResult: null,
          reportSummary: null,
          terminationReason: null,
          runtimeBinding: {
            runtimeStatus: 'exited',
            runtimeUpdatedAt: 9_870n,
            exitCode: 1,
            terminationReason: null,
          },
          reports: [],
        },
      ])
    const bindingTx = {
      execution: { updateMany: bindingExecUpdate, findMany },
      executionRuntimeBinding: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      executionReport: { upsert: vi.fn().mockResolvedValue({}) },
    } as unknown as Prisma.TransactionClient
    expect(await reconcile(bindingTx, 'tenant', 10_000n)).toEqual([])

    // 3. Partial stale race: 2 candidates in pending, only 1 actually ended by this call.
    const partialFindMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'ended_here' }, { id: 'raced_away' }]) // pending
      .mockResolvedValueOnce([{ id: 'ended_here' }]) // actuallyEnded check
    const partialUpdate = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 }) // stale updated 1 of 2
      .mockResolvedValueOnce({ count: 0 }) // closed updated 0
    const partialTx = {
      execution: {
        updateMany: partialUpdate,
        findMany: partialFindMany,
      },
    } as unknown as Prisma.TransactionClient
    expect(await reconcile(partialTx, 'tenant', 10_000n)).toEqual(['ended_here'])
    expect(partialFindMany).toHaveBeenLastCalledWith({
      where: {
        tenantId: 'tenant',
        id: { in: ['ended_here', 'raced_away'] },
        finishedAt: 10_000n,
        status: 'cancelled',
      },
      select: { id: true },
    })
  })
})
