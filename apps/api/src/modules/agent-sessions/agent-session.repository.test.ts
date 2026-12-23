import { describe, expect, it, vi } from 'vitest'
const { updateMany, bindingUpdateMany, findMany, groupBy } = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findMany: vi.fn(),
  groupBy: vi.fn(),
  bindingUpdateMany: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    execution: { updateMany, findMany, groupBy },
    executionRuntimeBinding: { updateMany: bindingUpdateMany },
  },
}))
import {
  touch,
  listOpenOnMachine,
  listOpenTenantIds,
  listRun,
  reconcile,
  reconcileOrphans,
  list,
  SESSION_LIST_LIMIT,
  withAncestors,
  accessRequests,
  buildServerRecoveryReport,
  STALLED_CHILD_SECONDS,
} from './agent-session.repository.js'
import { exceptHandoffSessions } from '../delivery/handoff-runtime.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
describe('agent session activity repository', () => {
  it('reads only open session executions bound to one machine in one tenant, narrowed and capped', async () => {
    findMany.mockResolvedValue([])
    await listOpenOnMachine('tenant', 'machine')
    const args = findMany.mock.calls[0]![0]
    expect(args.where).toMatchObject({
      tenantId: 'tenant',
      finishedAt: null,
      sessionOutcome: null,
      runtimeBinding: { is: { tenantId: 'tenant', machineId: 'machine' } },
    })
    expect(args.take).toBe(500)
    expect(args.include).toBeUndefined()
    expect(args.select.runtimeBinding.select).toMatchObject({
      pid: true,
      pidStartTime: true,
    })
  })
  it('groups unfinished executions by tenant in one bounded query', async () => {
    groupBy.mockResolvedValue([{ tenantId: 'one' }, { tenantId: 'two' }])
    expect(await listOpenTenantIds(2)).toEqual(['one', 'two'])
    expect(groupBy).toHaveBeenCalledExactlyOnceWith({
      by: ['tenantId'],
      where: { finishedAt: null },
      orderBy: { tenantId: 'asc' },
      take: 2,
    })
  })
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
        OR: [
          { lastServerActivityAt: null },
          { lastServerActivityAt: { lte: expect.any(BigInt) } },
        ],
      },
      data: { lastServerActivityAt: expect.any(BigInt) },
    })
  })
  it('expires only open tenant-owned executions at the cutoff and never ends work because its issue closed (PROJ-107)', async () => {
    const update = vi.fn().mockResolvedValue({ count: 1 })
    const expireRequests = vi.fn().mockResolvedValue({ count: 1 })
    const tx = {
      execution: {
        updateMany: update,
        findMany: vi.fn().mockResolvedValue([{ id: 'stale' }]),
      },
      delegationAccessRequest: {
        updateMany: expireRequests,
      },
    } as unknown as Prisma.TransactionClient
    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['stale'])
    expect(expireRequests).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['stale'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 10_000n,
      },
    })
    expect(tx.execution.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50, select: { id: true } })
    )
    const [expired] = update.mock.calls.map(([input]) => input)
    // Two updates only: stale sessions and stalled sub-agents of live
    // parents. No update targets a closed issue.
    expect(update).toHaveBeenCalledTimes(2)
    expect(
      JSON.stringify(update.mock.calls, (_k, v) =>
        typeof v === 'bigint' ? v.toString() : v
      )
    ).not.toContain('completedAt')
    expect(expired.where).toEqual({
      tenantId: 'tenant',
      run: { executions: { some: { sessionTitle: { not: null } } } },
      finishedAt: null,
      sessionOutcome: null,
      status: 'running',
      runtimeBinding: null,
      // A sub-agent is never stale while its parent is open; it ends on its own stop.
      AND: [
        exceptHandoffSessions,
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
    // Server-written reasons, so the UI never infers auto-end from summary text.
    expect(expired.data.terminationReason).toMatch(/^auto-ended: /)
    expect(expired.data).not.toHaveProperty('lastServerActivityAt')
    expect(expired.where).not.toHaveProperty('id')
  })
  it('ends a sub-agent of a live parent only after three silent hours (PROJ-218)', async () => {
    const update = vi.fn().mockResolvedValue({ count: 1 })
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'stalled-child' }])
      .mockResolvedValueOnce([{ id: 'stalled-child' }])
    const tx = {
      execution: { updateMany: update, findMany },
      delegationAccessRequest: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    } as unknown as Prisma.TransactionClient
    const ended = await reconcile(tx, 'tenant', 20_000n)
    expect(ended).toEqual(['stalled-child'])
    const probe = findMany.mock.calls[0]![0] as {
      where: { OR: unknown[] }
    }
    const stalledChild = update.mock.calls[1]![0] as {
      where: Record<string, unknown>
      data: Record<string, unknown>
    }
    expect(probe.where.OR).toContainEqual(stalledChild.where)
    expect(stalledChild.where).toEqual({
      tenantId: 'tenant',
      run: { executions: { some: { sessionTitle: { not: null } } } },
      finishedAt: null,
      sessionOutcome: null,
      status: 'running',
      runtimeBinding: null,
      // Only children whose parent is still live; the hour rule covers the rest.
      parent: { is: { finishedAt: null, sessionOutcome: null } },
      AND: [exceptHandoffSessions],
      OR: [
        { lastServerActivityAt: { lte: 20_000n - STALLED_CHILD_SECONDS } },
        {
          lastServerActivityAt: null,
          startedAt: { lte: 20_000n - STALLED_CHILD_SECONDS },
        },
        {
          lastServerActivityAt: null,
          startedAt: null,
          createdAt: { lte: 20_000n - STALLED_CHILD_SECONDS },
        },
      ],
    })
    expect(STALLED_CHILD_SECONDS).toBe(3n * 60n * 60n)
    expect(stalledChild.data).toMatchObject({
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: 20_000n,
    })
    expect(stalledChild.data.terminationReason).toMatch(
      /^auto-ended: Sub-agent sent nothing/
    )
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
    const expireRequests = vi.fn().mockResolvedValue({ count: 1 })
    const tx = {
      execution: { updateMany: execUpdateMany, findMany },
      executionRuntimeBinding: { updateMany: bindingUpdateMany },
      executionReport: { upsert: reportUpsert },
      delegationAccessRequest: { updateMany: expireRequests },
    } as unknown as Prisma.TransactionClient

    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['exec_lost'])
    expect(expireRequests).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['exec_lost'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 10_000n,
      },
    })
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
    const expireRequests = vi.fn().mockResolvedValue({ count: 1 })
    const tx = {
      execution: { updateMany: execUpdateMany, findMany },
      executionRuntimeBinding: { updateMany: bindingUpdateMany },
      executionReport: { upsert: reportUpsert },
      delegationAccessRequest: { updateMany: expireRequests },
    } as unknown as Prisma.TransactionClient

    const ended = await reconcile(tx, 'tenant', 10_000n)
    expect(ended).toEqual(['exec_exited'])
    expect(expireRequests).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['exec_exited'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 10_000n,
      },
    })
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
    const lost = buildServerRecoveryReport({
      kind: 'lost',
      executionId: 'agex_1',
    }).bodyMarkdown
    expect(lost).toContain("Inspect the worker's working tree.")
    expect(lost).toContain('restart with eight76 restart --execution agex_1')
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
    const lostBranch = whereArg.OR[1] as {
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
      exceptHandoffSessions,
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
        OR: [
          { heartbeatAt: null },
          { heartbeatAt: { lte: expect.any(BigInt) } },
        ],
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
      .mockResolvedValueOnce({ count: 0 }) // stalled sub-agent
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
      .mockResolvedValueOnce({ count: 0 }) // stalled sub-agent: none
    const partialExpire = vi.fn().mockResolvedValue({ count: 1 })
    const partialTx = {
      execution: {
        updateMany: partialUpdate,
        findMany: partialFindMany,
      },
      delegationAccessRequest: {
        updateMany: partialExpire,
      },
    } as unknown as Prisma.TransactionClient
    expect(await reconcile(partialTx, 'tenant', 10_000n)).toEqual([
      'ended_here',
    ])
    expect(partialExpire).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['ended_here'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 10_000n,
      },
    })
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

  it('flags pending access requests whose delegated token is expired or revoked', async () => {
    const requestFindMany = vi.fn().mockResolvedValue([
      {
        id: 'dlar_live',
        executionId: 'child_live',
        parentExecutionId: 'root',
        tokenId: 'tok_live',
        issueId: 'iss_1',
        capability: 'issue.read',
        reason: 'live token',
        status: 'pending',
      },
      {
        id: 'dlar_expired',
        executionId: 'child_live',
        parentExecutionId: 'root',
        tokenId: 'tok_expired',
        issueId: 'iss_2',
        capability: 'issue.read',
        reason: 'expired token',
        status: 'pending',
      },
      {
        id: 'dlar_approved',
        executionId: 'child_live',
        parentExecutionId: 'root',
        tokenId: 'tok_expired',
        issueId: 'iss_3',
        capability: 'issue.read',
        reason: 'already approved',
        status: 'approved',
      },
    ])
    const tokenFindMany = vi.fn().mockResolvedValue([{ id: 'tok_live' }])
    const tx = {
      delegationAccessRequest: { findMany: requestFindMany },
      delegationToken: { findMany: tokenFindMany },
      execution: { findMany: vi.fn() },
    } as unknown as Prisma.TransactionClient

    const rows = await accessRequests(
      tx,
      'tenant',
      ['root', 'child_live'],
      5000n
    )
    expect(tokenFindMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        id: { in: ['tok_live', 'tok_expired'] },
        revokedAt: null,
        expiresAt: { gt: 5000n },
      },
      select: { id: true },
    })
    expect(rows).toEqual([
      expect.objectContaining({
        id: 'dlar_live',
        tokenExpired: false,
        executionTerminal: false,
      }),
      expect.objectContaining({
        id: 'dlar_expired',
        tokenExpired: true,
        executionTerminal: false,
      }),
      expect.objectContaining({
        id: 'dlar_approved',
        tokenExpired: false,
        executionTerminal: false,
      }),
    ])
    expect(rows[0]).not.toHaveProperty('tokenId')
  })
})

describe('session sweeps and bounded listing', () => {
  it('excludes observed executions from silence and expired-lease reconciliation', async () => {
    const findMany = vi.fn().mockResolvedValue([])
    const tx = {
      execution: { findMany },
      executionRuntimeBinding: {},
    } as unknown as Prisma.TransactionClient

    expect(await reconcile(tx, 'tenant', 10_000n, new Set(['live']))).toEqual(
      []
    )
    const { OR } = findMany.mock.calls[0]![0].where
    const observed = { id: { in: ['live'] } }
    expect(OR.map((where: { NOT: unknown }) => where.NOT)).toEqual([
      observed,
      observed,
      {
        AND: [observed, { runtimeBinding: { is: { runtimeStatus: 'lost' } } }],
      },
      observed,
    ])
  })

  it('reconcileOrphans ends closed-run and ownerless executions and expires their access requests', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'closed' }])
      .mockResolvedValueOnce([{ id: 'orphan' }])
    const expire = vi.fn().mockResolvedValue({ count: 0 })
    const release = vi.fn().mockResolvedValue({ count: 0 })
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ id: 'closed' }])
        .mockResolvedValueOnce([{ id: 'orphan' }]),
      machine: { findMany: vi.fn().mockResolvedValue([]) },
      execution: {
        findMany,
        updateManyAndReturn: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'closed' }])
          .mockResolvedValueOnce([{ id: 'orphan' }]),
      },
      executionRuntimeBinding: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      delegationAccessRequest: { updateMany: expire },
      workHandoffItem: { updateMany: release },
    } as unknown as Prisma.TransactionClient
    expect(await reconcileOrphans(tx, 'tenant', 10_000n)).toEqual([
      'closed',
      'orphan',
    ])
    expect(expire).toHaveBeenCalledTimes(2)
    expect(expire).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['closed'] },
        status: 'pending',
      },
      data: { status: 'expired', decidedAt: 10_000n },
    })
    expect(release).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['closed'] },
        status: { in: ['working', 'blocked'] },
      },
      data: { status: 'released', updatedAt: 10_000n },
    })
  })

  it('list never loads more than the cap, and only recent history when windowed', async () => {
    const findMany = vi.fn().mockResolvedValue([])
    const tx = {
      execution: { findMany },
    } as unknown as Prisma.TransactionClient
    await list(tx, 'tenant', 123n)
    const args = findMany.mock.calls[0]![0] as {
      take: number
      where: { AND: unknown[] }
    }
    expect(args.take).toBe(SESSION_LIST_LIMIT)
    expect(
      JSON.stringify(args.where.AND, (_k, v) =>
        typeof v === 'bigint' ? v.toString() : v
      )
    ).toContain('"finishedAt":{"gte":"123"}')
    await list(tx, 'tenant')
    expect(
      (findMany.mock.calls[1]![0] as { where: { AND: unknown[] } }).where.AND
    ).toHaveLength(1)
  })
})

describe('withAncestors', () => {
  type Row = { id: string; parentExecutionId: string | null }
  it('loads the ended orchestrator of a live worker so the worker stays nested', async () => {
    const rows: Row[] = [{ id: 'worker', parentExecutionId: 'calling' }]
    const load = vi.fn(async (ids: string[]): Promise<Row[]> =>
      ids.flatMap((id): Row[] =>
        id === 'calling'
          ? [{ id: 'calling', parentExecutionId: 'orchestrator' }]
          : id === 'orchestrator'
            ? [{ id: 'orchestrator', parentExecutionId: null }]
            : []
      )
    )
    const all = await withAncestors(rows, load)
    expect(all.map((row) => row.id)).toEqual([
      'worker',
      'calling',
      'orchestrator',
    ])
    expect(load).toHaveBeenNthCalledWith(1, ['calling'])
    expect(load).toHaveBeenNthCalledWith(2, ['orchestrator'])
  })

  it('stops when a parent cannot be found and never asks twice', async () => {
    const load = vi.fn(async (_ids: string[]): Promise<Row[]> => [])
    const all = await withAncestors<Row>(
      [
        { id: 'a', parentExecutionId: 'gone' },
        { id: 'b', parentExecutionId: 'gone' },
      ],
      load
    )
    expect(all).toHaveLength(2)
    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith(['gone'])
  })
})
