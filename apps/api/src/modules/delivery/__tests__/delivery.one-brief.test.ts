import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  requireDeliveryEnabled: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(),
  retrieveBrief: vi.fn(),
  updateBrief: vi.fn(),
  countBriefExecutions: vi.fn(),
  listBriefRevisions: vi.fn(),
  retrieveBriefRevision: vi.fn(),
  retrieveBriefRevisionByNumber: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  createExecutionNotice: vi.fn(),
  listBriefNotes: vi.fn(),
  createBriefNote: vi.fn(),
  listActiveProjectBriefs: vi.fn(),
  listStepsByRun: vi.fn(),
  listBriefsByRun: vi.fn(),
  listDecisionsByRun: vi.fn(),
  listDependenciesByRun: vi.fn(),
  listCriteriaByIssue: vi.fn(),
  listChecksByRun: vi.fn(),
  listBriefAttemptSummaries: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveLatestReport: vi.fn(),
  listReferencesToTarget: vi.fn(),
  listDecisionsByScope: vi.fn(),
  retrieveDecision: vi.fn(),
  issueRetrieve: vi.fn(),
  commentsList: vi.fn(),
  latestFinalReportForBrief: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../delivery.service.js', () => ({
  requireDeliveryEnabled: mocks.requireDeliveryEnabled,
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  validateExecution: mocks.validateExecution,
  assertRunMutable: () => null,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveBrief: mocks.retrieveBrief,
  updateBrief: mocks.updateBrief,
  countBriefExecutions: mocks.countBriefExecutions,
  listBriefRevisions: mocks.listBriefRevisions,
  retrieveBriefRevision: mocks.retrieveBriefRevision,
  retrieveBriefRevisionByNumber: mocks.retrieveBriefRevisionByNumber,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  createExecutionNotice: mocks.createExecutionNotice,
  listBriefNotes: mocks.listBriefNotes,
  createBriefNote: mocks.createBriefNote,
  listActiveProjectBriefs: mocks.listActiveProjectBriefs,
  listStepsByRun: mocks.listStepsByRun,
  listBriefsByRun: mocks.listBriefsByRun,
  listDecisionsByRun: mocks.listDecisionsByRun,
  listDependenciesByRun: mocks.listDependenciesByRun,
  listCriteriaByIssue: mocks.listCriteriaByIssue,
  listChecksByRun: mocks.listChecksByRun,
  listBriefAttemptSummaries: mocks.listBriefAttemptSummaries,
  retrieveExecution: mocks.retrieveExecution,
  retrieveLatestReport: mocks.retrieveLatestReport,
  listReferencesToTarget: mocks.listReferencesToTarget,
  listDecisionsByScope: mocks.listDecisionsByScope,
  retrieveDecision: mocks.retrieveDecision,
}))
vi.mock('../delivery.brief-snapshot.js', () => ({
  takeBriefSnapshot: async () => null,
  gatherBriefDecisions: async () => [],
  workIntentForBriefKind: () => 'implementation',
}))
vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: vi.fn(),
  resolveEventActor: () => ({}),
}))
vi.mock('../delivery.decision-references.js', () => ({
  syncDecisionMentions: vi.fn(),
  markDecisionDocsStale: vi.fn(),
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: async () => [],
  agentPreferences: async () => [],
}))
vi.mock('../../issues/index.js', () => ({
  retrieve: mocks.issueRetrieve,
}))
vi.mock('../../comments/index.js', () => ({
  list: mocks.commentsList,
}))
vi.mock('../delivery.report-repository.js', () => ({
  latestFinalReportForBrief: mocks.latestFinalReportForBrief,
}))
vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: async () => false,
  listRunChanges: async () => [],
}))
vi.mock('../../docs/index.js', () => ({
  briefDocsRequirements: async () => ({ requirements: [] }),
  formatBriefDocs: () => '',
  scopeLiteralPrefix: (p: string) => p,
  knownForPaths: async () => ({ entities: [], truncated: false }),
  formatKnown: () => '',
}))
vi.mock('../../releases/index.js', () => ({
  findAdoptionUpgradeNotes: async () => [],
}))
vi.mock('../../guidance/guidance.service.js', () => ({
  modelGuidanceForExecution: async () => null,
}))

import {
  addBriefNote,
  listBriefNotes,
  listBriefRevisions,
  updateBrief,
} from '../delivery.plan-service.js'
import { getBriefContext } from '../delivery.context-service.js'

const ORG_A = { id: 'ten_a', organizationId: 'org_a' }
const ORG_B = { id: 'ten_b', organizationId: 'org_b' }

function makeBrief(overrides: Record<string, unknown> = {}) {
  return {
    id: 'impbrf_1',
    tenantId: ORG_A.id,
    runId: 'imprun_1',
    phaseId: null,
    stepId: null,
    key: '05-one-brief',
    title: 'Phase 5: One Brief (v2)',
    kind: 'implementation',
    bodyMarkdown: 'New v2 instructions',
    objective: 'Ship one Brief with revisions',
    currentRevision: 2,
    issuedAt: 1000n,
    closedAt: null,
    authorExecutionId: null,
    authorUserId: 'user_1',
    status: 'running',
    scopePaths: ['apps/api/**'],
    forbiddenPaths: ['apps/billing/**'],
    recommendedCapability: null,
    position: 0,
    size: 'medium',
    dataLevel: null,
    parentBriefId: null,
    parentSections: [],
    snapshot: null,
    createdAt: 1000n,
    updatedAt: 2000n,
    _count: { executions: 2 },
    ...overrides,
  }
}

const REV_1 = {
  id: 'impbrfr_1',
  tenantId: ORG_A.id,
  briefId: 'impbrf_1',
  revision: 1,
  title: 'Phase 5: One Brief (v1)',
  objective: 'Ship initial Brief',
  bodyMarkdown: 'Original v1 instructions only',
  scopePaths: ['apps/api/**'],
  forbiddenPaths: [],
  snapshot: null,
  note: null,
  authorUserId: 'user_1',
  authorExecutionId: null,
  createdAt: 1000n,
}

const REV_2 = {
  id: 'impbrfr_2',
  tenantId: ORG_A.id,
  briefId: 'impbrf_1',
  revision: 2,
  title: 'Phase 5: One Brief (v2)',
  objective: 'Ship one Brief with revisions',
  bodyMarkdown: 'New v2 instructions',
  scopePaths: ['apps/api/**', 'sdk/src/**'],
  forbiddenPaths: ['apps/billing/**'],
  snapshot: null,
  note: 'Expanded scope to SDK contracts',
  authorUserId: 'user_1',
  authorExecutionId: null,
  createdAt: 2000n,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireDeliveryEnabled.mockResolvedValue(null)
  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === 'org_a' ? ORG_A : orgId === 'org_b' ? ORG_B : null
  )
  mocks.resolveEnabledTenant.mockImplementation(async (orgId: string) =>
    orgId === 'org_a'
      ? { data: ORG_A, error: null }
      : orgId === 'org_b'
        ? { data: ORG_B, error: null }
        : { data: null, error: { code: 'projects/tenant-not-found', httpStatus: 404, message: 'not found' } }
  )
  mocks.resolveRun.mockResolvedValue({
    data: {
      id: 'imprun_1',
      tenantId: ORG_A.id,
      projectId: 'prj_1',
      issueId: 'iss_1',
      number: 5,
      title: 'Software understanding',
      status: 'implementing',
      strategy: 'delegated',
      baseBranch: 'main',
      workingBranch: 'feature/software-understanding',
      targets: [],
      startedAt: 1000n,
      completedAt: null,
      createdByUserId: 'user_1',
      sourceRef: null,
      planId: 'plan_1',
      planRevisionId: null,
      harnessSessionId: null,
      executionPattern: null,
      baseRevision: null,
      result: null,
      completionSummary: null,
      docsStatus: null,
      trackingPolicySnapshot: null,
      reconciledAt: null,
      reconciledByExecutionId: null,
      reconciliationSourceRef: null,
      documentationEvidence: [],
      createdAt: 1000n,
      updatedAt: 2000n,
    },
    error: null,
  })
  mocks.validateExecution.mockResolvedValue(null)
  mocks.countBriefExecutions.mockResolvedValue(1)
  mocks.listActiveProjectBriefs.mockResolvedValue([])
  mocks.listLiveBriefExecutions.mockResolvedValue([])
  mocks.createExecutionNotice.mockResolvedValue({ id: 'exnt_1' })
  mocks.listStepsByRun.mockResolvedValue([])
  mocks.listDecisionsByRun.mockResolvedValue([])
  mocks.listDependenciesByRun.mockResolvedValue([])
  mocks.listCriteriaByIssue.mockResolvedValue([])
  mocks.listChecksByRun.mockResolvedValue([])
  mocks.listReferencesToTarget.mockResolvedValue([])
  mocks.listDecisionsByScope.mockResolvedValue([])
  mocks.commentsList.mockResolvedValue({ data: { items: [] }, error: null })
  mocks.latestFinalReportForBrief.mockResolvedValue(null)
  mocks.issueRetrieve.mockResolvedValue({
    data: {
      id: 'iss_1',
      identifier: 'PROJ-100',
      title: 'One Brief per phase',
      description: null,
    },
    error: null,
  })
})

describe('Phase 5: One Brief with revisions, notices, and ordered resume context', () => {
  it('enforces tenant isolation across organizations for revisions, notes, and edits', async () => {
    const brief = makeBrief()
    mocks.retrieveBrief.mockImplementation(async (tenantId: string, id: string) =>
      tenantId === ORG_A.id && id === brief.id ? brief : null
    )
    mocks.listBriefRevisions.mockResolvedValue([REV_1, REV_2])
    mocks.listBriefNotes.mockResolvedValue([])

    expect((await listBriefRevisions('org_a', brief.id)).data).toHaveLength(2)
    expect((await listBriefRevisions('org_b', brief.id)).error?.code).toBe(
      'projects/brief-not-found'
    )
    expect((await listBriefNotes('org_b', brief.id)).error?.code).toBe(
      'projects/brief-not-found'
    )
    expect(
      (await addBriefNote('org_b', brief.id, { kind: 'progress', bodyMarkdown: 'x' })).error
        ?.code
    ).toBe('projects/brief-not-found')
    expect(
      (await updateBrief('org_b', brief.id, { title: 'Tampered' })).error?.code
    ).toBe('projects/brief-not-found')
    expect(mocks.updateBrief).not.toHaveBeenCalled()
    expect(mocks.createBriefNote).not.toHaveBeenCalled()
  })

  it('edits an already-run Brief into a new revision and notifies live workers via brief.changed', async () => {
    const initial = makeBrief({
      currentRevision: 1,
      title: REV_1.title,
      objective: REV_1.objective,
      bodyMarkdown: REV_1.bodyMarkdown,
      scopePaths: REV_1.scopePaths,
      forbiddenPaths: REV_1.forbiddenPaths,
    })
    const updated = makeBrief({
      currentRevision: 2,
      title: REV_2.title,
      objective: REV_2.objective,
      bodyMarkdown: REV_2.bodyMarkdown,
      scopePaths: REV_2.scopePaths,
      forbiddenPaths: REV_2.forbiddenPaths,
    })
    mocks.retrieveBrief.mockResolvedValue(initial)
    mocks.countBriefExecutions.mockResolvedValue(1)
    mocks.updateBrief.mockResolvedValue(updated)
    mocks.listLiveBriefExecutions.mockResolvedValue([
      {
        id: 'agex_live_1',
        briefRevisionId: 'impbrfr_1',
        briefRevision: { revision: 1 },
      },
    ])

    const res = await updateBrief('org_a', initial.id, {
      title: REV_2.title,
      bodyMarkdown: REV_2.bodyMarkdown,
      revisionNote: 'Clarified scope after attempt 1',
    })
    expect(res.error).toBeNull()
    expect(res.data?.currentRevision).toBe(2)
    expect(mocks.updateBrief).toHaveBeenCalledWith(
      initial.id,
      expect.objectContaining({
        revision: expect.objectContaining({
          note: 'Clarified scope after attempt 1',
        }),
      })
    )
    expect(mocks.createExecutionNotice).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: ORG_A.id,
        recipientExecutionId: 'agex_live_1',
        kind: 'brief.changed',
        dedupeKey: 'brief-changed:impbrf_1:r2:agex_live_1',
        payload: expect.objectContaining({
          briefId: initial.id,
          fromRevision: 1,
          toRevision: 2,
          note: 'Clarified scope after attempt 1',
        }),
      })
    )
  })

  it('keeps a running worker pinned to its original revision and warns it without replacing text', async () => {
    const headBrief = makeBrief({ currentRevision: 2 })
    mocks.retrieveBrief.mockResolvedValue(headBrief)
    mocks.listBriefsByRun.mockResolvedValue([headBrief])
    mocks.listBriefRevisions.mockResolvedValue([REV_1, REV_2])
    mocks.listBriefNotes.mockResolvedValue([])
    mocks.retrieveExecution.mockResolvedValue({
      id: 'agex_1',
      briefId: 'impbrf_1',
      briefRevisionId: 'impbrfr_1',
      taskId: null,
    })
    mocks.listBriefAttemptSummaries.mockResolvedValue([
      {
        executionId: 'agex_1',
        attempt: 1,
        briefRevisionId: 'impbrfr_1',
        briefRevision: 1,
        status: 'running',
        processStatus: 'running',
        reportStatus: null,
        continuationNote: null,
      },
    ])

    const ctx = await getBriefContext('org_a', 'impbrf_1', {
      executionId: 'agex_1',
    })
    expect(ctx.error).toBeNull()
    expect(ctx.data?.brief.title).toBe('Phase 5: One Brief (v1)')
    expect(ctx.data?.brief.bodyMarkdown).toBe('Original v1 instructions only')
    expect(ctx.data?.resume?.revision).toBe(1)
    expect(ctx.data?.resume?.latestRevision).toBe(2)
    expect(ctx.data?.resume?.isStale).toBe(true)
    expect(ctx.data?.markdown).toContain('Original v1 instructions only')
    expect(ctx.data?.markdown).not.toContain('New v2 instructions')
    expect(ctx.data?.markdown).toContain('Instructions were not silently replaced')
    expect(ctx.data?.warnings?.some((w) => w.includes('pinned to r1'))).toBe(
      true
    )
  })

  it('orders resume context sections within the 3000-char assignment cap: revision, changes, continuation then unresolved blockers, last result and checks, links', async () => {
    const headBrief = makeBrief({ currentRevision: 2 })
    mocks.retrieveBrief.mockResolvedValue(headBrief)
    mocks.listBriefsByRun.mockResolvedValue([headBrief])
    mocks.listBriefRevisions.mockResolvedValue([REV_1, REV_2])
    mocks.retrieveExecution.mockResolvedValue({
      id: 'agex_2',
      briefId: 'impbrf_1',
      briefRevisionId: 'impbrfr_2',
      taskId: null,
    })
    mocks.listBriefAttemptSummaries.mockResolvedValue([
      {
        executionId: 'agex_1',
        attempt: 1,
        briefRevisionId: 'impbrfr_1',
        briefRevision: 1,
        status: 'failed',
        processStatus: 'exited',
        reportStatus: 'partial',
        continuationNote: 'Stopped on migration check',
      },
      {
        executionId: 'agex_2',
        attempt: 2,
        briefRevisionId: 'impbrfr_2',
        briefRevision: 2,
        status: 'running',
        processStatus: 'running',
        reportStatus: null,
        continuationNote: null,
      },
    ])
    mocks.retrieveLatestReport.mockResolvedValue({
      id: 'exrep_1',
      kind: 'recovery',
      status: 'partial',
      result: 'failed',
      summary: 'Worker exited with code 137.',
    })
    mocks.listBriefNotes.mockResolvedValue([
      {
        id: 'pnote_blocker_resolved',
        tenantId: ORG_A.id,
        briefId: 'impbrf_1',
        phaseId: null,
        briefRevisionId: 'impbrfr_1',
        briefRevision: 1,
        kind: 'blocker',
        bodyMarkdown: 'Old resolved blocker should not appear.',
        issueId: null,
        authorExecutionId: 'agex_1',
        authorUserId: null,
        resolvedAt: 1500n,
        sourceRef: null,
        createdAt: 1400n,
      },
      {
        id: 'pnote_blocker_open',
        tenantId: ORG_A.id,
        briefId: 'impbrf_1',
        phaseId: null,
        briefRevisionId: 'impbrfr_2',
        briefRevision: 2,
        kind: 'blocker',
        bodyMarkdown: 'Unresolved API contract question.',
        issueId: null,
        authorExecutionId: 'agex_1',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: 1900n,
      },
      {
        id: 'pnote_cont',
        tenantId: ORG_A.id,
        briefId: 'impbrf_1',
        phaseId: null,
        briefRevisionId: 'impbrfr_1',
        briefRevision: 1,
        kind: 'continuation',
        bodyMarkdown: 'Done: schema. Left: UI screen.',
        issueId: null,
        authorExecutionId: 'agex_1',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: 1800n,
      },
    ])
    mocks.listChecksByRun.mockResolvedValue([
      {
        id: 'ver_1',
        tenantId: ORG_A.id,
        runId: 'imprun_1',
        subjectType: 'run',
        subjectId: 'imprun_1',
        stepId: null,
        briefId: 'impbrf_1',
        executionId: 'agex_1',
        name: 'pnpm check:database',
        kind: 'command',
        level: 'unit',
        command: 'pnpm check:database',
        status: 'passed',
        summary: 'ok',
        testCount: null,
        failureCount: null,
        durationMs: null,
        externalUrl: null,
        verifiedAt: 1800n,
        evidenceProvenance: null,
        createdAt: 1800n,
        updatedAt: 1800n,
      },
    ])

    const ctx = await getBriefContext('org_a', 'impbrf_1', {
      executionId: 'agex_2',
    })
    expect(ctx.error).toBeNull()
    const resume = ctx.data!.resume!
    expect(resume.revision).toBe(2)
    expect(resume.isStale).toBe(false)
    expect(resume.changedSinceLastAttempt?.fromRevision).toBe(1)
    expect(resume.changedSinceLastAttempt?.toRevision).toBe(2)
    expect(resume.changedSinceLastAttempt?.revisionNotes).toEqual([
      { revision: 2, note: 'Expanded scope to SDK contracts' },
    ])
    expect(resume.notes.map((n) => n.id)).toEqual([
      'pnote_cont',
      'pnote_blocker_open',
    ])
    expect(resume.lastResult).toMatchObject({
      executionId: 'agex_1',
      attempt: 1,
      briefRevision: 1,
      reportKind: 'recovery',
    })
    expect(resume.checks.passed).toBe(1)

    const md = ctx.data!.markdown
    const idxBrief = md.indexOf('## Brief 05-one-brief (r2)')
    const idxChanged = md.indexOf('## Changed since last attempt')
    const idxNotes = md.indexOf('## Notes')
    const idxResult = md.indexOf('## Last result and checks')
    const idxLinks = md.indexOf('## Links')
    expect(idxBrief).toBe(0)
    expect(idxBrief).toBeLessThan(idxChanged)
    expect(idxChanged).toBeLessThan(idxNotes)
    expect(idxNotes).toBeLessThan(idxResult)
    expect(idxResult).toBeLessThan(idxLinks)
    // All 5 sections fit well inside the 3000-character MCP assignment cap
    expect(idxLinks).toBeLessThan(2800)
    expect(md.slice(idxNotes, idxResult)).toContain('[continuation · r1]')
    expect(md.slice(idxNotes, idxResult)).toContain('[blocker · r2 · unresolved]')
    expect(md.slice(idxNotes, idxResult)).not.toContain('Old resolved blocker')
    expect(md.indexOf('[continuation · r1]')).toBeLessThan(
      md.indexOf('[blocker · r2 · unresolved]')
    )
  })

  it('ships an unrun hand-written migration SQL with tenant-scoped constraints', () => {
    const migrationPath = path.resolve(
      process.cwd(),
      'prisma/migrations/20261124180000_one_brief_revisions_and_notes/migration.sql'
    )
    const sql = fs.readFileSync(migrationPath, 'utf8')
    expect(sql).toContain('DROP COLUMN IF EXISTS "brief_content_hash"')
    expect(sql).toContain('ADD COLUMN "brief_revision_id"')
    expect(sql).toContain('ADD COLUMN "brief_revision"')
    expect(sql).toContain('ADD COLUMN "resolved_at"')
    expect(sql).toContain('ADD COLUMN "source_ref"')
    expect(sql).toContain('FOREIGN KEY ("tenant_id", "brief_revision_id")')
    expect(sql).toContain('CHECK ("brief_revision" IS NULL OR "brief_revision" >= 1)')
  })
})
