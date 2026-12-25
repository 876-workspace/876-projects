import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ExecutionReportRow,
  ReportWriteStore,
} from '../delivery.report-repository.js'

const mocks = vi.hoisted(() => ({
  reports: {
    withReportWrite: vi.fn(),
    retrieveExecutionReport: vi.fn(),
    listReportsByExecution: vi.fn(),
    listReportsByRun: vi.fn(),
    retrieveReportInRun: vi.fn(),
  },
  delivery: {
    getModuleState: vi.fn(),
    retrieveExecution: vi.fn(),
    retrieveRun: vi.fn(),
  },
  tenant: vi.fn(),
  scan: vi.fn(),
  docsEnabled: vi.fn(),
  published: vi.fn(),
  admission: {
    requireExecutionAdmission: vi.fn(),
    deriveExecutionAdmission: vi.fn(),
  },
}))
const notice = vi.hoisted(() => vi.fn())
vi.mock('../delivery.notice-service.js', () => ({
  produceChildReportNotice: notice,
}))
vi.mock('../delivery.report-repository.js', () => mocks.reports)
vi.mock('../delivery.repository.js', () => mocks.delivery)
vi.mock('../delivery.admission.service.js', () => mocks.admission)
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../reviews/index.js', () => ({ runMachineScan: mocks.scan }))
vi.mock('../delivery.attribution.js', () => ({ getAttribution: vi.fn() }))
vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: mocks.docsEnabled,
}))
vi.mock('../../docs/docs.reconcile.js', () => ({
  docsPublishedByExecution: mocks.published,
}))
vi.mock('../../projects/index.js', () => ({ resolveProject: vi.fn() }))
const advance = vi.hoisted(() => vi.fn())
vi.mock('../../issues/index.js', () => ({
  retrieve: vi.fn(),
  advanceForDeliverySafely: advance,
}))
const service = await import('../delivery.report-service.js')
const { createExecutionReportBodySchema, finalizeExecutionReportBodySchema } =
  await import('../delivery.schemas.js')

const timestamp = 1700000000n
function report(
  overrides: Partial<ExecutionReportRow> = {}
): ExecutionReportRow {
  return {
    id: 'agexrpt_1',
    tenantId: 'tenant_1',
    executionId: 'agex_1',
    sequence: 1,
    kind: 'implementation',
    status: 'partial',
    result: null,
    title: 'Implementation Report',
    summary: '',
    bodyMarkdown: 'Progress',
    sourceRef: null,
    artifactType: null,
    artifactMetadata: null,
    supersedesReportId: null,
    submittedAt: timestamp,
    finalizedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  }
}
let rows: ExecutionReportRow[]
let store: ReportWriteStore

beforeEach(() => {
  vi.clearAllMocks()
  rows = []
  mocks.scan.mockResolvedValue({ data: null, error: null })
  mocks.docsEnabled.mockResolvedValue(false)
  mocks.published.mockResolvedValue({ pages: [], noImpact: [] })
  // Admission itself is covered in delivery.admission.service.test.ts; these
  // report tests assume an admitted subject unless denying explicitly.
  mocks.admission.requireExecutionAdmission.mockResolvedValue(null)
  mocks.tenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.delivery.getModuleState.mockResolvedValue(null)
  mocks.delivery.retrieveExecution.mockResolvedValue({
    id: 'agex_1',
    runId: 'run_1',
  })
  mocks.delivery.retrieveRun.mockResolvedValue({ id: 'run_1' })
  store = {
    execution: {
      id: 'agex_1',
      tenantId: 'tenant_1',
      runId: 'run_1',
      stepId: null,
      briefId: null,
      role: 'implementer',
      reportMarkdown: null,
      reportSummary: null,
      reportResult: null,
      finishedAt: null,
      updatedAt: timestamp,
    },
    run: {
      id: 'run_1',
      tenantId: 'tenant_1',
      projectId: 'project_1',
      status: 'implementing',
    },
    report: vi.fn(
      async (id) =>
        rows.find((row) => row.id === id && row.executionId === 'agex_1') ??
        null
    ),
    source: vi.fn(
      async (ref) => rows.find((row) => row.sourceRef === ref) ?? null
    ),
    currentFinal: vi.fn(
      async () => rows.findLast((row) => row.status === 'final') ?? null
    ),
    hasReports: vi.fn(async () => rows.length > 0),
    create: vi.fn(async (data) => {
      const row = report({ ...data, sequence: rows.length + 1 })
      rows.push(row)
      return row
    }),
    update: vi.fn(async (id, data) => {
      const row = rows.find((row) => row.id === id)
      if (!row) throw new Error('Test report missing')
      Object.assign(row, data)
      return row
    }),
    refreshProjection: vi.fn(async () => {}),
    recordEvent: vi.fn(async () => {}),
  }
  mocks.reports.withReportWrite.mockImplementation(
    async (
      _tenant: string,
      _execution: string,
      operation: (store: ReportWriteStore) => Promise<unknown>
    ) => operation(store)
  )
  mocks.reports.retrieveExecutionReport.mockImplementation(
    async (tenantId: string, id: string) =>
      rows.find((row) => row.id === id && row.tenantId === tenantId) ?? null
  )
})

function create(overrides: Record<string, unknown> = {}) {
  return service.createExecutionReport(
    'org_1',
    'agex_1',
    createExecutionReportBodySchema.parse({
      bodyMarkdown: 'Progress',
      ...overrides,
    })
  )
}

describe('Documentation section on implementation reports', () => {
  const published = {
    pages: [
      { unitKey: 'module:api/invoices', kind: 'module', missingFields: [] },
      {
        unitKey: 'endpoint:api/invoices',
        kind: 'endpoint',
        missingFields: ['errors', 'example'],
      },
    ],
    noImpact: [{ path: 'src/format.ts', reason: 'Internal formatting only' }],
  }
  beforeEach(() => {
    mocks.docsEnabled.mockResolvedValue(true)
    mocks.published.mockResolvedValue(published)
  })

  it('appends the section from what the Execution published', async () => {
    const result = await create({ bodyMarkdown: '## Outcome\nDone' })
    expect(mocks.published).toHaveBeenCalledWith(
      'tenant_1',
      'project_1',
      'run_1',
      'agex_1'
    )
    expect(rows[0]!.bodyMarkdown).toBe(
      [
        '## Outcome',
        'Done',
        '',
        '## Documentation',
        '',
        'Added by 876 from what this session published.',
        '',
        '| Page | Kind | State |',
        '| ---- | ---- | ----- |',
        '| module:api/invoices | module | complete |',
        '| endpoint:api/invoices | endpoint | missing fields: errors, example |',
        '',
        'No-impact reasons:',
        '- src/format.ts: Internal formatting only',
        '',
      ].join('\n')
    )
    expect(result.data?.bodyMarkdown).toBe(rows[0]!.bodyMarkdown)
  })

  it('says nothing was published when there is nothing to list', async () => {
    mocks.published.mockResolvedValue({ pages: [], noImpact: [] })
    await create({ bodyMarkdown: '## Outcome\nDone' })
    expect(rows[0]!.bodyMarkdown).toContain(
      'Added by 876 from what this session published.\n\nNothing was published and no no-impact reason was recorded.'
    )
    expect(rows[0]!.bodyMarkdown).not.toContain('| Page |')
  })

  it.each(['## Documentation\nMine', '## Docs published\nMine'])(
    'leaves a body that already has the section unchanged: %s',
    async (bodyMarkdown) => {
      await create({ bodyMarkdown })
      expect(rows[0]!.bodyMarkdown).toBe(bodyMarkdown)
      expect(mocks.published).not.toHaveBeenCalled()
    }
  )

  it('never appends to a research report', async () => {
    store.briefKind = 'research'
    await create({ bodyMarkdown: '## Findings\nNone' })
    expect(rows[0]!.bodyMarkdown).toBe('## Findings\nNone')
  })

  it('appends nothing when the Documentation module is off', async () => {
    mocks.docsEnabled.mockResolvedValue(false)
    await create({ bodyMarkdown: '## Outcome\nDone' })
    expect(rows[0]!.bodyMarkdown).toBe('## Outcome\nDone')
  })

  it('treats a retried submission with the appended body as the same submission', async () => {
    const first = await create({
      bodyMarkdown: '## Outcome\nDone',
      sourceRef: 'run:final',
    })
    const retry = await create({
      bodyMarkdown: '## Outcome\nDone',
      sourceRef: 'run:final',
    })
    expect(retry.error).toBeNull()
    expect(retry.data?.id).toBe(first.data?.id)
    expect(rows).toHaveLength(1)
  })
})

describe('execution report domain', () => {
  it('defaults research reports from the brief kind and marks zero sources unsourced', async () => {
    store.briefKind = 'research'
    const result = await create({ status: 'final', result: 'completed' })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      kind: 'research',
      sourcing: 'unsourced',
      verifiedSourceCount: 0,
      unverifiedSourceCount: 0,
    })
  })

  it('validates research sources on submit and counts verified assertions', async () => {
    store.briefKind = 'research'
    const malformed = await create({
      artifactType: 'research-sources',
      artifactMetadata: { sources: [{ url: 'bad', verified: 'yes' }] },
    })
    expect(malformed.error?.code).toBe('projects/invalid-request')
    expect(rows).toHaveLength(0)
    const source = {
      url: 'https://example.com/research',
      title: 'Reference',
      claim: 'A bounded claim',
      verified: true,
    }
    const result = await create({
      artifactType: 'research-sources',
      artifactMetadata: { sources: [source, { ...source, verified: false }] },
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      kind: 'research',
      sourcing: 'sourced',
      verifiedSourceCount: 1,
      unverifiedSourceCount: 1,
      artifactMetadata: { sources: [source, { ...source, verified: false }] },
    })
  })
  it('enforces final result inside the service independently of HTTP validation', async () => {
    const result = await service.createExecutionReport('org_1', 'agex_1', {
      bodyMarkdown: 'Missing result',
      status: 'final',
    })
    expect(result.error?.code).toBe('projects/execution-report-result-required')
    expect(mocks.reports.withReportWrite).not.toHaveBeenCalled()
  })

  it('preserves a legacy report before projecting a new final report', async () => {
    store.execution.reportMarkdown = 'Historical evidence'
    store.execution.reportSummary = 'Historical summary'
    const result = await create({ status: 'final', result: 'completed' })
    expect(result.data?.sequence).toBe(2)
    expect(rows[0]).toMatchObject({
      sequence: 1,
      status: 'final',
      result: null,
      bodyMarkdown: 'Historical evidence',
      summary: 'Historical summary',
      sourceRef: 'legacy-execution-report:agex_1',
      submittedAt: timestamp,
    })
    expect(rows).toHaveLength(2)
  })

  it('emits submitted and finalized events for a final report', async () => {
    const result = await create({ status: 'final', result: 'completed' })
    expect(result.error).toBeNull()
    const types = vi
      .mocked(store.recordEvent)
      .mock.calls.map((call) => call[0].eventType)
    expect(types).toEqual(['report.submitted', 'report.finalized'])
    expect(store.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subjectType: 'report',
        reportId: result.data?.id,
        executionId: 'agex_1',
      })
    )
  })

  it('moves the Issues to In review on a final completed report only', async () => {
    mocks.delivery.retrieveExecution.mockResolvedValue({
      id: 'agex_1',
      runId: 'run_1',
      assignedIssueId: 'iss_2',
    })
    mocks.delivery.retrieveRun.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_1',
    })
    await create({ status: 'final', result: 'failed' })
    expect(advance).not.toHaveBeenCalled()
    await create({ status: 'final', result: 'completed' })
    expect(advance).toHaveBeenCalledWith(
      expect.any(String),
      ['iss_2', 'iss_1'],
      'in-review',
      { type: 'agent', id: 'agex_1' }
    )
  })

  it('emits only a submitted event for a partial report', async () => {
    const result = await create()
    expect(result.error).toBeNull()
    const types = vi
      .mocked(store.recordEvent)
      .mock.calls.map((call) => call[0].eventType)
    expect(types).toEqual(['report.submitted'])
  })

  it('defaults to a partial implementation report without completing the execution', async () => {
    const result = await create()
    expect(result.data).toMatchObject({
      object: 'projects.execution-report',
      sequence: 1,
      kind: 'implementation',
      status: 'partial',
      result: null,
      finalizedAt: null,
    })
    expect(store.refreshProjection).not.toHaveBeenCalled()
    expect(store.execution).not.toHaveProperty('status')
  })

  it.each([
    ['orchestrator', 'orchestration'],
    ['implementer', 'implementation'],
    ['reviewer', 'review'],
    ['researcher', 'research'],
    ['verifier', 'verification'],
  ])('infers %s as %s explicitly', (role, kind) => {
    expect(service.defaultReportKind(role)).toBe(kind)
  })

  it('allows explicit report kind and final failure result', async () => {
    const result = await create({
      kind: 'investigation',
      status: 'final',
      result: 'failed',
    })
    expect(result.data).toMatchObject({
      kind: 'investigation',
      status: 'final',
      result: 'failed',
    })
    expect(result.data?.finalizedAt).toBeTypeOf('number')
    expect(store.refreshProjection).toHaveBeenCalledOnce()
  })

  it('returns an identical source retry even after the run closes', async () => {
    const first = await create({ sourceRef: 'worker:partial:1' })
    store.run.status = 'completed'
    const retry = await create({ sourceRef: 'worker:partial:1' })
    expect(retry).toEqual(first)
    expect(store.create).toHaveBeenCalledOnce()
  })

  it('rejects source reuse with changed content', async () => {
    await create({ sourceRef: 'worker:report' })
    const result = await create({
      sourceRef: 'worker:report',
      bodyMarkdown: 'Different',
    })
    expect(result.error?.code).toBe('projects/execution-report-source-conflict')
    expect(rows).toHaveLength(1)
  })

  it('rejects an execution missing from the tenant-scoped transaction', async () => {
    mocks.reports.withReportWrite.mockResolvedValue(null)
    expect((await create()).error?.code).toBe('projects/execution-not-found')
    expect(mocks.reports.withReportWrite).toHaveBeenCalledWith(
      'tenant_1',
      'agex_1',
      expect.any(Function),
      undefined
    )
  })

  it.each(['completed', 'canceled', 'failed'])(
    'repairs report tracking on a %s run without reopening it',
    async (status) => {
      store.run.status = status
      expect((await create()).error).toBeNull()
      expect(store.create).toHaveBeenCalledOnce()
      expect(store.run.status).toBe(status)
    }
  )

  it('files one report and one notice for the same final report sent again', async () => {
    store.execution.parentExecutionId = 'agex_parent'
    const final = { status: 'final', result: 'completed', summary: 'Done' }
    const first = await create({ ...final, sourceRef: 'report:1' })
    await create(final)
    // How a worker refiled: a new source ref that replaces the first report.
    const again = await create({
      ...final,
      sourceRef: 'report:2',
      supersedesReportId: first.data!.id,
    })
    expect(again.data?.id).toBe(first.data!.id)
    expect(rows).toHaveLength(1)
    expect(notice).toHaveBeenCalledTimes(1)
    expect(notice.mock.calls[0]![0]).toMatchObject({ updated: false })
  })

  it('replaces the earlier final report when the content changed', async () => {
    store.execution.parentExecutionId = 'agex_parent'
    await create({ status: 'final', result: 'completed' })
    await create({
      status: 'final',
      result: 'completed',
      bodyMarkdown: 'Corrected',
    })
    expect(rows.map((row) => row.status)).toEqual(['superseded', 'final'])
    expect(rows[1]!.supersedesReportId).toBe(rows[0]!.id)
    expect(notice).toHaveBeenCalledTimes(2)
    expect(notice.mock.calls[1]![0]).toMatchObject({ updated: true })
  })

  it('supersedes earlier reports without deleting or overwriting their content', async () => {
    rows.push(report({ status: 'final', result: 'failed' }))
    const result = await create({
      status: 'final',
      result: 'completed',
      bodyMarkdown: 'Corrected',
      supersedesReportId: 'agexrpt_1',
    })
    expect(result.data).toMatchObject({
      sequence: 2,
      supersedesReportId: 'agexrpt_1',
      status: 'final',
    })
    expect(rows[0]).toMatchObject({
      status: 'superseded',
      bodyMarkdown: 'Progress',
      result: 'failed',
    })
    expect(rows).toHaveLength(2)
    expect(store.refreshProjection).toHaveBeenCalledOnce()
  })

  it('rejects cross-execution supersession', async () => {
    rows.push(report({ executionId: 'agex_other' }))
    expect(
      (await create({ supersedesReportId: 'agexrpt_1' })).error?.code
    ).toBe('projects/execution-report-supersession-invalid')
    expect(store.create).not.toHaveBeenCalled()
  })

  it('finalizes partial reports and permits only identical finalization retries', async () => {
    rows.push(report())
    const first = await service.finalizeExecutionReport('org_1', 'agexrpt_1', {
      result: 'failed',
      bodyMarkdown: 'Final failure',
    })
    expect(first.data).toMatchObject({
      status: 'final',
      result: 'failed',
      bodyMarkdown: 'Final failure',
    })
    store.run.status = 'completed'
    expect(
      await service.finalizeExecutionReport('org_1', 'agexrpt_1', {
        result: 'failed',
      })
    ).toEqual(first)
    expect(
      (
        await service.finalizeExecutionReport('org_1', 'agexrpt_1', {
          result: 'completed',
        })
      ).error?.code
    ).toBe('projects/execution-report-final')
    expect(store.update).toHaveBeenCalledOnce()
  })

  it('runs the machine scan after finalizing and still returns the report when it throws', async () => {
    rows.push(report())
    mocks.scan.mockRejectedValueOnce(new Error('scan failed'))
    const result = await service.finalizeExecutionReport('org_1', 'agexrpt_1', {
      result: 'completed',
    })
    await vi.waitFor(() =>
      expect(mocks.scan).toHaveBeenCalledWith('org_1', 'agex_1')
    )
    expect(result.data).toMatchObject({ status: 'final' })
  })

  it('does not finalize superseded historical reports', async () => {
    rows.push(report({ status: 'superseded' }))
    expect(
      (
        await service.finalizeExecutionReport('org_1', 'agexrpt_1', {
          result: 'completed',
        })
      ).error?.code
    ).toBe('projects/execution-report-final')
    expect(store.update).not.toHaveBeenCalled()
  })

  it('retrieves reports only from the enabled tenant', async () => {
    rows.push(report({ tenantId: 'other_tenant' }))
    expect(
      (await service.retrieveExecutionReport('org_1', 'agexrpt_1')).error?.code
    ).toBe('projects/execution-report-not-found')
  })

  it('caps run report history and returns a continuation flag', async () => {
    mocks.reports.listReportsByRun.mockResolvedValue([
      report(),
      report({ id: 'second', sequence: 2 }),
    ])
    const result = await service.listReportsByRun('org_1', 'run_1', {
      limit: 1,
    })
    expect(result.data?.items).toHaveLength(1)
    expect(result.data?.hasMore).toBe(true)
    expect(mocks.reports.listReportsByRun).toHaveBeenCalledWith(
      'tenant_1',
      'run_1',
      { limit: 1 }
    )
  })
  it('rejects report cursors outside the tenant and run', async () => {
    mocks.reports.retrieveReportInRun.mockResolvedValue(null)
    const result = await service.listReportsByRun('org_1', 'run_1', {
      startingAfter: 'foreign',
    })
    expect(result.error?.code).toBe('projects/execution-report-not-found')
    expect(mocks.reports.retrieveReportInRun).toHaveBeenCalledWith(
      'tenant_1',
      'run_1',
      'foreign'
    )
    expect(mocks.reports.listReportsByRun).not.toHaveBeenCalled()
  })

  it('caps execution report listing and rejects foreign execution cursors', async () => {
    mocks.reports.listReportsByExecution.mockResolvedValue([report()])
    await service.listReportsByExecution('org_1', 'agex_1', { limit: 500 })
    expect(mocks.reports.listReportsByExecution).toHaveBeenCalledWith(
      'tenant_1',
      'agex_1',
      { limit: 100 }
    )
    rows.push(report({ executionId: 'other_execution' }))
    expect(
      (
        await service.listReportsByExecution('org_1', 'agex_1', {
          startingAfter: 'agexrpt_1',
        })
      ).error?.code
    ).toBe('projects/execution-report-not-found')
  })
})

describe('legacy backfill mapping', () => {
  const base = {
    id: 'agex_1',
    role: 'implementer',
    reportSummary: 'Done.',
    reportResult: 'completed' as const,
    finishedAt: 1700000001n,
    updatedAt: 1700000002n,
  }

  it('maps a legacy execution to a final first-class report', () => {
    const mapped = service.buildLegacyBackfillReport({
      ...base,
      reportMarkdown: 'Done.',
    })
    expect(mapped).toMatchObject({
      kind: 'implementation',
      status: 'final',
      result: 'completed',
      title: 'Implementation Report',
      summary: 'Done.',
      bodyMarkdown: 'Done.',
      sourceRef: 'legacy-execution-report:agex_1',
      supersedesReportId: null,
      submittedAt: 1700000001n,
      finalizedAt: 1700000001n,
    })
  })

  it('falls back to updatedAt and preserves a null result without inventing completed', () => {
    const mapped = service.buildLegacyBackfillReport({
      ...base,
      reportMarkdown: 'Done.',
      reportResult: null,
      finishedAt: null,
    })
    expect(mapped?.result).toBeNull()
    expect(mapped?.submittedAt).toBe(1700000002n)
  })

  it('returns null when no legacy markdown exists', () => {
    expect(
      service.buildLegacyBackfillReport({ ...base, reportMarkdown: null })
    ).toBeNull()
  })

  it('infers the orchestration kind from the orchestrator role', () => {
    const mapped = service.buildLegacyBackfillReport({
      ...base,
      role: 'orchestrator',
      reportMarkdown: 'Done.',
    })
    expect(mapped?.kind).toBe('orchestration')
    expect(mapped?.title).toBe('Orchestration Report')
  })
})

describe('report request validation', () => {
  it('requires a result for final submissions while preserving partial defaults', () => {
    expect(
      createExecutionReportBodySchema.safeParse({
        bodyMarkdown: 'Report',
        status: 'final',
      }).success
    ).toBe(false)
    expect(
      createExecutionReportBodySchema.parse({ bodyMarkdown: 'Report' }).status
    ).toBe('partial')
    expect(
      finalizeExecutionReportBodySchema.safeParse({ result: null }).success
    ).toBe(false)
  })

  it.each([
    { bodyMarkdown: 'x'.repeat(100001) },
    { bodyMarkdown: 'Report', summary: 'x'.repeat(5001) },
    { bodyMarkdown: 'Report', title: 'x'.repeat(301) },
    { bodyMarkdown: 'Report', sourceRef: 'x'.repeat(301) },
  ])('bounds report content and source references', (input) => {
    expect(createExecutionReportBodySchema.safeParse(input).success).toBe(false)
  })
})

describe('report contract findings on submit', () => {
  it('returns a missing-required finding when an implementation report lacks Follow-up actions, while still creating the report', async () => {
    const markdown = `# Implementation report

## Summary
Complete.

## Changed files
- file.ts: added.

## How it works now
The report is created.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | passed (observed) |
`
    const result = await create({
      bodyMarkdown: markdown,
      status: 'partial',
    })
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('partial')
    expect(result.data?.findings).toEqual([
      {
        code: 'missing-required',
        sectionKey: 'not-done',
        text: 'Missing: Follow-up actions.',
      },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.status).toBe('partial')
  })

  it('returns findings: [] for a complete implementation report', async () => {
    const markdown = `# Implementation report

## Outcome
Complete.

## Work performed
Implemented features.

## Changes
- file.ts: added.

## How it works now
The report is created.

## Verification
| Command | Result |
| --- | --- |
| pnpm test | passed (observed) |

## Not done
none.
`
    const result = await create({
      bodyMarkdown: markdown,
      status: 'final',
      result: 'completed',
    })
    expect(result.error).toBeNull()
    expect(result.data?.findings).toEqual([])
  })

  it('returns findings: [] for a recovery report', async () => {
    const result = await create({
      kind: 'recovery',
      bodyMarkdown: 'Worker crashed before completion.',
      status: 'final',
      result: 'failed',
    })
    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('recovery')
    expect(result.data?.findings).toEqual([])
  })
})
