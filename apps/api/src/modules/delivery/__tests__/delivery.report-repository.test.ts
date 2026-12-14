import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execution: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  reports: {
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
  },
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
      operation({
        $queryRaw: mocks.query,
        execution: mocks.execution,
        executionReport: mocks.reports,
      }),
    execution: mocks.execution,
    executionReport: mocks.reports,
  },
}))
const repository = await import('../delivery.report-repository.js')
const { listExecutionReportsQuerySchema } =
  await import('../delivery.schemas.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.query.mockResolvedValue([{ id: 'run_1' }])
  mocks.execution.findFirst.mockResolvedValue({
    id: 'agex_1',
    run: { id: 'run_1' },
  })
  mocks.execution.findMany.mockResolvedValue([])
  mocks.reports.findFirst.mockResolvedValue(null)
  mocks.reports.findMany.mockResolvedValue([])
  mocks.reports.aggregate.mockResolvedValue({ _max: { sequence: 3 } })
})

describe('report repository transaction boundary', () => {
  it('locks the tenant run and execution before allocating a sequence', async () => {
    await repository.withReportWrite('tenant_1', 'agex_1', async (store) =>
      store.create({
        id: 'agexrpt_new',
        kind: 'review',
        status: 'final',
        result: 'completed',
        title: 'Review',
        summary: '',
        bodyMarkdown: 'Reviewed',
        sourceRef: 'review:1',
        artifactType: null,
        artifactMetadata: null,
        supersedesReportId: null,
        submittedAt: 1n,
        finalizedAt: 1n,
        createdAt: 1n,
        updatedAt: 1n,
      })
    )
    expect(mocks.query).toHaveBeenCalledTimes(2)
    expect(mocks.query.mock.calls[0]?.[0].sql).toContain('FOR UPDATE OF r')
    expect(mocks.query.mock.calls[0]?.[0].values).toEqual([
      'tenant_1',
      'tenant_1',
      'agex_1',
    ])
    expect(mocks.query.mock.invocationCallOrder[1]).toBeLessThan(
      mocks.reports.aggregate.mock.invocationCallOrder[0]!
    )
    expect(mocks.reports.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant_1',
        executionId: 'agex_1',
        sequence: 4,
      }),
    })
  })

  it('never executes mutation policy when the tenant-scoped lock finds no execution', async () => {
    mocks.query.mockResolvedValue([])
    const operation = vi.fn()
    expect(
      await repository.withReportWrite('tenant_other', 'agex_1', operation)
    ).toBeNull()
    expect(operation).not.toHaveBeenCalled()
  })

  it('projects the highest-sequence final report without mutating execution status', async () => {
    mocks.reports.findFirst.mockResolvedValue({
      bodyMarkdown: 'Newest',
      summary: 'Newest summary',
      result: 'failed',
    })
    await repository.withReportWrite('tenant_1', 'agex_1', (store) =>
      store.refreshProjection(2n)
    )
    expect(mocks.reports.findFirst).toHaveBeenCalledWith({
      where: { tenantId: 'tenant_1', executionId: 'agex_1', status: 'final' },
      orderBy: { sequence: 'desc' },
      select: { bodyMarkdown: true, summary: true, result: true },
    })
    expect(mocks.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_1', tenantId: 'tenant_1' },
      data: {
        reportMarkdown: 'Newest',
        reportSummary: 'Newest summary',
        reportResult: 'failed',
        updatedAt: 2n,
      },
    })
  })

  it('keeps report source and ID lookups scoped to the same tenant and execution', async () => {
    await repository.withReportWrite('tenant_1', 'agex_1', async (store) => {
      await store.source('source_1')
      await store.report('agexrpt_1')
    })
    expect(mocks.reports.findFirst).toHaveBeenNthCalledWith(1, {
      where: {
        tenantId: 'tenant_1',
        executionId: 'agex_1',
        sourceRef: 'source_1',
      },
    })
    expect(mocks.reports.findFirst).toHaveBeenNthCalledWith(2, {
      where: { tenantId: 'tenant_1', executionId: 'agex_1', id: 'agexrpt_1' },
    })
  })
})

describe('report library query', () => {
  it('filters by the assigned issue, falling back to the Run issue only when unassigned', () => {
    const where = repository.reportListWhere(
      'tenant_1',
      listExecutionReportsQuerySchema.parse({ issueId: 'child' })
    )
    expect(where.execution).toMatchObject({
      OR: [
        { assignedIssueId: 'child' },
        { assignedIssueId: null, run: { issueId: 'child' } },
      ],
    })
  })
  it('filters report and attribution dimensions on the server with bigint dates', () => {
    const where = repository.reportListWhere(
      'tenant_1',
      listExecutionReportsQuerySchema.parse({
        projectId: 'project_1',
        runId: 'run_1',
        modelKey: ['retired-model', 'current-model'],
        role: 'reviewer',
        kind: 'review',
        result: 'failed',
        submittedFrom: 100,
        submittedTo: 200,
      })
    )
    expect(where).toMatchObject({
      tenantId: 'tenant_1',
      kind: { in: ['review'] },
      result: { in: ['failed'] },
      submittedAt: { gte: 100n, lte: 200n },
      execution: {
        tenantId: 'tenant_1',
        role: { in: ['reviewer'] },
        AND: [
          {
            OR: [
              {
                launchProvenance: {
                  is: {
                    resolvedModel: { in: ['retired-model', 'current-model'] },
                  },
                },
              },
              {
                modelKey: { in: ['retired-model', 'current-model'] },
                OR: [
                  { launchProvenance: null },
                  { launchProvenance: { is: { resolvedModel: null } } },
                  { launchProvenance: { is: { resolvedModel: '' } } },
                ],
              },
            ],
          },
        ],
        run: { tenantId: 'tenant_1', id: 'run_1', projectId: 'project_1' },
      },
    })
  })

  it('selects body-free summaries and a bounded extra row for pagination', async () => {
    await repository.listExecutionReportSummaries(
      'tenant_1',
      listExecutionReportsQuerySchema.parse({
        limit: 5,
        starting_after: 'agexrpt_cursor',
      })
    )
    const args = mocks.reports.findMany.mock.calls[0]?.[0]
    expect(args.take).toBe(6)
    expect(args.cursor).toEqual({ id: 'agexrpt_cursor' })
    expect(args.select).not.toHaveProperty('bodyMarkdown')
    expect(args.select.execution.select.launchProvenance).toEqual({
      select: { resolvedModel: true },
    })
    expect(args.orderBy).toEqual([{ submittedAt: 'desc' }, { id: 'desc' }])
    expect(args.where.tenantId).toBe('tenant_1')
  })

  it('rejects reversed date ranges and unbounded page sizes', () => {
    expect(
      listExecutionReportsQuerySchema.safeParse({
        submittedFrom: 200,
        submittedTo: 100,
      }).success
    ).toBe(false)
    expect(
      listExecutionReportsQuerySchema.safeParse({ limit: 101 }).success
    ).toBe(false)
  })

  it('queries tenant-wide completed execution candidates with person and model attribution fields', async () => {
    await repository.listRecentFinishedExecutions('tenant_1', { limit: 40 })
    const args = mocks.execution.findMany.mock.calls[0]?.[0]
    expect(args.take).toBe(40)
    expect(args.where).toEqual({
      tenantId: 'tenant_1',
      OR: [
        { status: 'completed' },
        {
          status: { in: ['failed', 'interrupted', 'quota-exhausted'] },
          reports: {
            some: {
              status: 'final',
              result: 'completed',
            },
          },
        },
      ],
    })
    expect(args.select).toMatchObject({
      harnessKey: true,
      modelKey: true,
      canonicalModelKey: true,
      rawModelIdentifier: true,
      assignedIssue: {
        select: { identifier: true, summary: true, assigneeUserId: true },
      },
      run: {
        select: {
          createdByUserId: true,
          issue: {
            select: { identifier: true, summary: true, assigneeUserId: true },
          },
          project: { select: { key: true } },
        },
      },
    })
  })
})
