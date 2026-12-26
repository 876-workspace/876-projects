import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../db/generated/prisma/client.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveRun: vi.fn(),
  listExecutions: vi.fn(),
  listAttemptsByRun: vi.fn(),
  listItemsByExecution: vi.fn(),
  listTurnsByExecution: vi.fn(),
  maxItemStartedAt: vi.fn(),
  listTaskRollupsByRun: vi.fn(),
  upsertTaskRollup: vi.fn(),
  findUsage: vi.fn(),
  itemCursorFor: (row: { startedAt: bigint; id: string }) =>
    `${row.startedAt.toString()}:${row.id}`,
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveRun: mocks.retrieveRun,
  listExecutions: mocks.listExecutions,
}))
vi.mock('../../run-tasks/index.js', () => ({
  listAttemptsByRun: mocks.listAttemptsByRun,
}))
vi.mock('../runtime.repository.js', () => ({
  listItemsByExecution: mocks.listItemsByExecution,
  listTurnsByExecution: mocks.listTurnsByExecution,
  maxItemStartedAt: mocks.maxItemStartedAt,
  listTaskRollupsByRun: mocks.listTaskRollupsByRun,
  upsertTaskRollup: mocks.upsertTaskRollup,
  itemCursorFor: mocks.itemCursorFor,
}))

vi.mock('../../../db/index.js', () => ({
  prisma: { executionUsage: { findMany: mocks.findUsage } },
}))

const service = await import('../runtime.rollup.service.js')

const tenantId = 'tenant_1'

function attempt(overrides = {}) {
  return {
    taskId: 'itask_1',
    executionId: 'agex_1',
    startedAt: 1000,
    completedAt: null,
    createdAt: 1000,
    updatedAt: 1100,
    taskStartedAt: 1000,
    taskCompletedAt: null,
    taskCanceledAt: null,
    taskAssignedExecutionId: 'agex_1',
    ...overrides,
  }
}

function item(overrides = {}) {
  return {
    id: 'exitem_1',
    tenantId,
    executionId: 'agex_1',
    externalSessionId: 'native_1',
    bindingGeneration: 1,
    nativeItemId: 'call_1',
    turnId: 'exturn_1',
    parentItemId: null,
    kind: 'tool_call',
    title: 'bash',
    status: 'completed',
    startedAt: 1010n,
    endedAt: 1020n,
    durationMs: null,
    safeAttributesJson: {},
    contentRef: null,
    provenance: 'native-log',
    modelCall: null,
    ...overrides,
  }
}

describe('taskValues', () => {
  const window = (taskId: string, executionId: string) =>
    attempt({
      taskId,
      executionId,
      taskAssignedExecutionId: executionId,
    }) as never
  const worth = (amount: string | null, currency = 'USD') => ({
    apiValue: amount === null ? null : new Prisma.Decimal(amount),
    apiValueCurrency: amount === null ? null : currency,
  })

  it('adds the executions of a task, once for each execution', () => {
    const values = service.taskValues(
      [window('a', 'x'), window('a', 'x'), window('a', 'y')],
      new Map([
        ['x', worth('0.1')],
        ['y', worth('0.2')],
      ])
    )
    expect(values.get('a')).toEqual({ apiValue: '0.3', currency: 'USD' })
  })

  it('gives no value to tasks that share an execution or hold an unknown one', () => {
    const values = service.taskValues(
      [
        window('a', 'shared'),
        window('b', 'shared'),
        window('c', 'x'),
        window('c', 'unpriced'),
        window('d', 'not-stored'),
      ],
      new Map([
        ['shared', worth('1')],
        ['x', worth('1')],
        ['unpriced', worth(null)],
      ])
    )
    for (const task of ['a', 'b', 'c', 'd'])
      expect(values.get(task)).toEqual({ apiValue: null, currency: null })
  })
})

describe('computeTaskRollup', () => {
  it('sums time, tools, and usage inside the attempt window', () => {
    const items = new Map([
      [
        'agex_1',
        [
          item({ id: 'exitem_1', startedAt: 1010n, endedAt: 1020n }),
          item({
            id: 'exitem_2',
            kind: 'model_call',
            status: 'completed',
            startedAt: 1020n,
            endedAt: 1040n,
            modelCall: {
              itemId: 'exitem_2',
              model: 'spark',
              tokensIn: 10,
              tokensOut: 20,
              tokensCached: null,
              latencyMs: 20000,
              costUsd: 0.01,
              statusCode: null,
              retryOf: null,
            },
          }),
          item({
            id: 'exitem_3',
            kind: 'approval',
            status: 'completed',
            startedAt: 1040n,
            endedAt: 1100n,
          }),
          // Outside the window: ignored.
          item({ id: 'exitem_4', startedAt: 5000n, endedAt: 5010n }),
        ],
      ],
    ])
    const computed = service.computeTaskRollup(
      'itask_1',
      [attempt() as never],
      items as never,
      new Map([['agex_1', []]]),
      2000
    )
    expect(computed.window).toEqual({ start: 1000, end: 2000 })
    expect(computed.elapsedMs).toBe(1000_000)
    expect(computed.toolMs).toBe(10_000)
    expect(computed.modelMs).toBe(20_000)
    expect(computed.humanWaitMs).toBe(60_000)
    expect(computed.toolCount).toBe(1)
    expect(computed.failedTools).toBe(0)
    expect(computed.tokensIn).toBe(10)
    expect(computed.tokensOut).toBe(20)
    // Covered 1010..1100 of the 1000..2000 window.
    expect(computed.quietMs).toBe(910_000)
    expect(computed.executionId).toBe('agex_1')
  })

  it('counts failed tools and edits with touched files', () => {
    const items = new Map([
      [
        'agex_1',
        [
          item({ id: 'exitem_1', status: 'failed' }),
          item({
            id: 'exitem_2',
            kind: 'edit',
            startedAt: 1020n,
            endedAt: 1030n,
            safeAttributesJson: { filePaths: ['a.ts', 'b.ts', 'a.ts'] },
          }),
        ],
      ],
    ])
    const computed = service.computeTaskRollup(
      'itask_1',
      [attempt() as never],
      items as never,
      new Map([['agex_1', []]]),
      2000
    )
    expect(computed.toolCount).toBe(2)
    expect(computed.failedTools).toBe(1)
    expect(computed.editCount).toBe(1)
    expect(computed.filesTouched).toBe(2)
  })

  it('covers open turns so long generations never read as quiet', () => {
    const computed = service.computeTaskRollup(
      'itask_1',
      [attempt() as never],
      new Map([['agex_1', []]]),
      new Map([
        [
          'agex_1',
          [
            {
              id: 'exturn_1',
              tenantId,
              executionId: 'agex_1',
              externalSessionId: 'native_1',
              bindingGeneration: 1,
              nativeTurnId: 'turn_1',
              startedAt: 1000n,
              endedAt: null,
              stopReason: null,
              provenance: 'native-log',
            },
          ],
        ],
      ]),
      2000
    )
    expect(computed.quietMs).toBe(0)
  })

  it('returns an empty derived rollup without windows', () => {
    const computed = service.computeTaskRollup(
      'itask_1',
      [
        attempt({
          startedAt: null,
          createdAt: null,
          taskStartedAt: null,
        }) as never,
      ],
      new Map(),
      new Map(),
      2000
    )
    expect(computed.window).toEqual({ start: null, end: null })
    expect(computed.elapsedMs).toBe(0)
    expect(computed.tokensIn).toBeNull()
  })
})

describe('getTaskRollups', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: tenantId },
      error: null,
    })
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', tenantId },
      error: null,
    })
    mocks.listExecutions.mockResolvedValue({
      data: [{ id: 'agex_1' }],
      error: null,
    })
    mocks.listAttemptsByRun.mockResolvedValue({
      data: [attempt()],
      error: null,
    })
    mocks.findUsage.mockResolvedValue([])
    mocks.listItemsByExecution.mockResolvedValue([])
    mocks.listTurnsByExecution.mockResolvedValue([])
    mocks.upsertTaskRollup.mockImplementation(async (data: unknown) => data)
  })

  it('serves stored rollups when nothing changed, with the value of today', async () => {
    const stored = [{ taskId: 'itask_1', computedAt: 2000n }]
    mocks.listTaskRollupsByRun.mockResolvedValue(stored)
    mocks.findUsage.mockResolvedValue([
      {
        executionId: 'agex_1',
        apiValue: new Prisma.Decimal('0.5'),
        apiValueCurrency: 'USD',
      },
    ])
    mocks.maxItemStartedAt.mockResolvedValue(1500n)
    mocks.listAttemptsByRun.mockResolvedValue({
      data: [attempt({ updatedAt: 1500 })],
      error: null,
    })

    const result = await service.getTaskRollups('org_1', 'imprun_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual([
      { ...stored[0], apiValue: '0.5', currency: 'USD' },
    ])
    expect(mocks.upsertTaskRollup).not.toHaveBeenCalled()
  })

  it('refreshes when new items landed after the last computation', async () => {
    mocks.listTaskRollupsByRun.mockResolvedValue([
      { taskId: 'itask_1', computedAt: 1000n },
    ])
    mocks.maxItemStartedAt.mockResolvedValue(1500n)

    const result = await service.getTaskRollups('org_1', 'imprun_1')
    expect(result.error).toBeNull()
    expect(mocks.upsertTaskRollup).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'imprun_1', taskId: 'itask_1' })
    )
  })

  it('returns run-not-found for unknown runs', async () => {
    mocks.retrieveRun.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found' },
    })
    const result = await service.getTaskRollups('org_1', 'missing')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/run-not-found' })
  })
})
