import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  listChecks: vi.fn(),
  listReportsByRun: vi.fn(),
  listTurnsByExecution: vi.fn(),
  listItemsByExecution: vi.fn(),
  itemCursorFor: (row: { startedAt: bigint; id: string }) =>
    `${row.startedAt.toString()}:${row.id}`,
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRun: mocks.retrieveRun,
  listChecks: mocks.listChecks,
  listReportsByRun: mocks.listReportsByRun,
}))
vi.mock('../runtime.repository.js', () => ({
  listTurnsByExecution: mocks.listTurnsByExecution,
  listItemsByExecution: mocks.listItemsByExecution,
  itemCursorFor: mocks.itemCursorFor,
}))

const service = await import('../runtime.timeline.service.js')

const tenantId = 'tenant_1'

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

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.retrieveExecution.mockResolvedValue({
    data: { id: 'agex_1', tenantId, runId: 'imprun_1' },
    error: null,
  })
  mocks.retrieveRun.mockResolvedValue({
    data: {
      id: 'imprun_1',
      title: 'Do the thing',
      status: 'implementing',
      startedAt: 1000,
      completedAt: null,
    },
    error: null,
  })
  mocks.listChecks.mockResolvedValue({ data: [], error: null })
  mocks.listReportsByRun.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  mocks.listTurnsByExecution.mockResolvedValue([
    {
      id: 'exturn_1',
      startedAt: 1005n,
      endedAt: 1050n,
      stopReason: 'completed',
    },
  ])
  mocks.listItemsByExecution.mockResolvedValue([item()])
})

describe('getExecutionTimeline', () => {
  it('merges items with semantic entries in time order', async () => {
    mocks.listChecks.mockResolvedValue({
      data: [
        {
          id: 'verchk_1',
          runId: 'imprun_1',
          executionId: 'agex_1',
          name: 'unit',
          status: 'passed',
          verifiedAt: 1030,
          updatedAt: 1030,
          createdAt: 1025,
        },
      ],
      error: null,
    })
    mocks.listReportsByRun.mockResolvedValue({
      data: {
        items: [
          {
            id: 'agexrpt_1',
            executionId: 'agex_1',
            title: 'Done',
            submittedAt: 1100,
          },
        ],
        hasMore: false,
        totalCount: 1,
      },
      error: null,
    })

    const result = await service.getExecutionTimeline('org_1', 'agex_1')
    expect(result.error).toBeNull()
    expect(result.data?.runId).toBe('imprun_1')
    expect(result.data?.turns).toHaveLength(1)
    const kinds = result.data?.entries.map((entry) => entry.entry)
    expect(kinds).toEqual(['semantic', 'item', 'semantic', 'semantic'])
    const times = result.data?.entries.map((entry) =>
      entry.entry === 'turn'
        ? Number(entry.turn.startedAt)
        : entry.entry === 'item'
          ? Number(entry.item.startedAt)
          : entry.occurredAt
    )
    expect([...(times ?? [])].sort((a, b) => a - b)).toEqual(times)
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.nextCursor).toBeNull()
  })

  it('scopes semantic entries to the requested execution', async () => {
    mocks.listChecks.mockResolvedValue({
      data: [
        {
          id: 'verchk_1',
          runId: 'imprun_1',
          executionId: 'agex_2',
          name: 'unit',
          status: 'passed',
          verifiedAt: 1030,
          updatedAt: 1030,
          createdAt: 1025,
        },
        {
          id: 'verchk_2',
          runId: 'imprun_1',
          executionId: null,
          name: 'run-level',
          status: 'failed',
          verifiedAt: 1040,
          updatedAt: 1040,
          createdAt: 1035,
        },
      ],
      error: null,
    })

    const result = await service.getExecutionTimeline('org_1', 'agex_1')
    const semantic = (result.data?.entries ?? []).filter(
      (entry) => entry.entry === 'semantic'
    )
    // Run start + run-level check; the sibling execution check is out.
    expect(semantic).toHaveLength(2)
    expect(
      semantic.some(
        (entry) =>
          entry.entry === 'semantic' &&
          entry.title === 'Verification failed: run-level'
      )
    ).toBe(true)
  })

  it('pages items with an opaque cursor', async () => {
    mocks.listItemsByExecution.mockResolvedValue([
      item({ id: 'exitem_1', startedAt: 1010n }),
      item({ id: 'exitem_2', startedAt: 1020n }),
    ])
    const result = await service.getExecutionTimeline('org_1', 'agex_1', {
      limit: 1,
    })
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.nextCursor).toBe('1010:exitem_1')
    expect(mocks.listItemsByExecution.mock.calls[0]?.[2]).toMatchObject({
      limit: 2,
    })
  })

  it('returns execution-not-found for unknown executions', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: null,
      error: { code: 'projects/execution-not-found' },
    })
    const result = await service.getExecutionTimeline('org_1', 'missing')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/execution-not-found',
    })
  })
})
