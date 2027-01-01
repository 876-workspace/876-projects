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
  retrievePlanPhase: vi.fn(),
  retrieveRun: vi.fn(),
  createBrief: vi.fn(),
  updateBrief: vi.fn(),
  countBriefExecutions: vi.fn(),
  listBriefRevisions: vi.fn(),
  retrieveBriefRevision: vi.fn(),
  retrieveBriefRevisionByNumber: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  listBriefExecutions: vi.fn(),
  isPlanCompleted: vi.fn(),
  hasBriefAttemptInRun: vi.fn(),
  deleteBrief: vi.fn(),
  createExecutionNotice: vi.fn(),
  listBriefNotes: vi.fn(),
  listResumeNotes: vi.fn(),
  resolveBriefBlocker: vi.fn(),
  createBriefNote: vi.fn(),
  listActiveProjectBriefs: vi.fn(),
  listProjectBriefParentEdges: vi.fn(),
  listStepsByRun: vi.fn(),
  listBriefsByRun: vi.fn(),
  listBriefsByPhase: vi.fn(),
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
  syncDecisionMentions: vi.fn(),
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
vi.mock('../delivery.takeover-repository.js', () => ({
  retrievePhase: vi.fn(async () => null),
  listIssueSummaries: vi.fn(async () => []),
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveBrief: mocks.retrieveBrief,
  retrievePlanPhase: mocks.retrievePlanPhase,
  retrieveRun: mocks.retrieveRun,
  createBrief: mocks.createBrief,
  updateBrief: mocks.updateBrief,
  countBriefExecutions: mocks.countBriefExecutions,
  listBriefRevisions: mocks.listBriefRevisions,
  retrieveBriefRevision: mocks.retrieveBriefRevision,
  retrieveBriefRevisionByNumber: mocks.retrieveBriefRevisionByNumber,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  listBriefExecutions: mocks.listBriefExecutions,
  isPlanCompleted: mocks.isPlanCompleted,
  hasBriefAttemptInRun: mocks.hasBriefAttemptInRun,
  deleteBrief: mocks.deleteBrief,
  createExecutionNotice: mocks.createExecutionNotice,
  listBriefNotes: mocks.listBriefNotes,
  listResumeNotes: mocks.listResumeNotes,
  resolveBriefBlocker: mocks.resolveBriefBlocker,
  createBriefNote: mocks.createBriefNote,
  listActiveProjectBriefs: mocks.listActiveProjectBriefs,
  listProjectBriefParentEdges: mocks.listProjectBriefParentEdges,
  listStepsByRun: mocks.listStepsByRun,
  listBriefsByRun: mocks.listBriefsByRun,
  listBriefsByPhase: mocks.listBriefsByPhase,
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
vi.mock('../delivery.phase-context.js', () => ({
  buildBriefPhaseContext: async () => null,
  formatPhaseSection: () => '',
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
  syncDecisionMentions: mocks.syncDecisionMentions,
  markDecisionDocsStale: vi.fn(),
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: async () => ({ data: [], error: null }),
  agentPreferences: async () => ({ data: [], error: null }),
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
  createBrief,
  createPhaseBrief,
  deleteBrief,
  listBriefNotes,
  listBriefRevisions,
  resolveBriefNote,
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
  mocks.listProjectBriefParentEdges.mockResolvedValue([])
  mocks.listLiveBriefExecutions.mockResolvedValue([])
  mocks.listBriefExecutions.mockResolvedValue([])
  mocks.isPlanCompleted.mockResolvedValue(false)
  mocks.hasBriefAttemptInRun.mockResolvedValue(false)
  mocks.deleteBrief.mockResolvedValue('deleted')
  mocks.listBriefsByPhase.mockResolvedValue([])
  mocks.listResumeNotes.mockResolvedValue([])
  mocks.createExecutionNotice.mockResolvedValue({ id: 'exnt_1' })
  mocks.listStepsByRun.mockResolvedValue([])
  mocks.listBriefsByRun.mockResolvedValue([])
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
    mocks.listResumeNotes.mockResolvedValue([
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

  it('lets signed-in options.actorUserId win over body.authorUserId in addBriefNote so a person cannot post as someone else', async () => {
    const brief = makeBrief({ currentRevision: 2 })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.retrieveBriefRevisionByNumber.mockResolvedValue(REV_2)
    mocks.createBriefNote.mockImplementation(async (input: Record<string, unknown>) => ({
      ...input,
      resolvedAt: null,
      createdAt: 2500n,
    }))

    const signedIn = await addBriefNote(
      'org_a',
      brief.id,
      {
        kind: 'progress',
        bodyMarkdown: 'Signed-in note',
        authorUserId: 'user_impersonated',
      },
      { actorUserId: 'user_real' }
    )
    expect(signedIn.error).toBeNull()
    expect(signedIn.data?.authorUserId).toBe('user_real')
    expect(mocks.createBriefNote).toHaveBeenCalledWith(
      expect.objectContaining({ authorUserId: 'user_real' })
    )

    const fallback = await addBriefNote(
      'org_a',
      brief.id,
      {
        kind: 'progress',
        bodyMarkdown: 'Service-imported note',
        authorUserId: 'user_from_import',
      },
      { actorUserId: null }
    )
    expect(fallback.error).toBeNull()
    expect(fallback.data?.authorUserId).toBe('user_from_import')
  })

  it('never clips a long Brief body silently and keeps all 5 resume sections inside the 3000-char MCP assignment cap (Item 1)', async () => {
    const longBody = `START-MARKER ${'Do every step carefully. '.repeat(120)} END-MARKER`
    const longObjective = `Objective detail ${'with extra scope notes '.repeat(25)}`
    const longRev = {
      ...REV_2,
      bodyMarkdown: longBody,
      objective: longObjective,
    }
    const brief = makeBrief({
      currentRevision: 2,
      bodyMarkdown: longBody,
      objective: longObjective,
    })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listBriefsByRun.mockResolvedValue([brief])
    mocks.listBriefRevisions.mockResolvedValue([REV_1, longRev])
    mocks.retrieveExecution.mockResolvedValue({
      id: 'agex_2',
      runId: 'imprun_1',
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
    mocks.listResumeNotes.mockResolvedValue([
      {
        id: 'pnote_cont',
        tenantId: ORG_A.id,
        briefId: 'impbrf_1',
        phaseId: null,
        briefRevisionId: 'impbrfr_1',
        briefRevision: 1,
        kind: 'continuation',
        bodyMarkdown: 'Continuation detail '.repeat(20),
        issueId: null,
        authorExecutionId: 'agex_1',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: 1800n,
      },
      {
        id: 'pnote_blocker',
        tenantId: ORG_A.id,
        briefId: 'impbrf_1',
        phaseId: null,
        briefRevisionId: 'impbrfr_2',
        briefRevision: 2,
        kind: 'blocker',
        bodyMarkdown: 'Open blocker detail '.repeat(15),
        issueId: null,
        authorExecutionId: 'agex_1',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: 1900n,
      },
    ])

    const ctx = await getBriefContext('org_a', 'impbrf_1', {
      executionId: 'agex_2',
    })
    expect(ctx.error).toBeNull()
    const md = ctx.data!.markdown
    const linksEnd = md.indexOf('\n\n', md.indexOf('## Links'))
    const resumeSlice = linksEnd === -1 ? md : md.slice(0, linksEnd)
    expect(resumeSlice.length).toBeLessThanOrEqual(2850)
    expect(resumeSlice).toContain('[Clipped:')
    expect(resumeSlice).toContain('more characters of Brief text')
    expect(resumeSlice).toContain('projects_context view "detail"')
    expect(resumeSlice).toContain('/runs/briefs/impbrf_1')
    expect(resumeSlice).toContain('## Last result and checks')
    expect(resumeSlice).toContain('## Links')
    // Full unclipped text remains available in detail payload.
    expect(ctx.data!.brief.bodyMarkdown).toContain('END-MARKER')
    expect(md).toContain('END-MARKER')
  })

  it('resolves blocker notes on a Brief and rejects non-blockers or unknown notes (Item 3)', async () => {
    mocks.retrieveBrief.mockResolvedValue(makeBrief())
    mocks.resolveBriefBlocker.mockResolvedValueOnce('resolved')
    expect(
      (await resolveBriefNote('org_a', 'impbrf_1', 'pnote_b1')).data
    ).toEqual({ id: 'pnote_b1', resolved: true })

    mocks.resolveBriefBlocker.mockResolvedValueOnce('not-a-blocker')
    expect(
      (await resolveBriefNote('org_a', 'impbrf_1', 'pnote_p1')).error?.code
    ).toBe('projects/invalid-request')

    mocks.resolveBriefBlocker.mockResolvedValueOnce('not-found')
    expect(
      (await resolveBriefNote('org_a', 'impbrf_1', 'pnote_missing')).error?.code
    ).toBe('projects/not-found')
  })

  it('locks structural Brief fields (dataLevel, size, kind, parentBriefId, parentSections) while a worker is live (Item 4)', async () => {
    const brief = makeBrief({
      dataLevel: 'restricted',
      size: 'large',
      kind: 'implementation',
      parentBriefId: null,
      parentSections: [],
    })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listLiveBriefExecutions.mockResolvedValue([
      {
        id: 'agex_live_1',
        briefRevisionId: 'impbrfr_2',
        briefRevision: { revision: 2 },
      },
    ])

    for (const patch of [
      { dataLevel: 'public' as const },
      { size: 'small' as const },
      { kind: 'review' as const },
      { parentBriefId: 'impbrf_parent' },
      { parentSections: ['Goal'] },
    ]) {
      const res = await updateBrief('org_a', brief.id, patch)
      expect(res.error?.code).toBe('projects/brief-structure-locked')
      expect(res.error?.httpStatus).toBe(409)
    }
    expect(mocks.updateBrief).not.toHaveBeenCalled()

    // Once no execution is live, lowering dataLevel succeeds.
    mocks.listLiveBriefExecutions.mockResolvedValue([])
    mocks.updateBrief.mockResolvedValue({ ...brief, dataLevel: 'public' })
    const allowed = await updateBrief('org_a', brief.id, {
      dataLevel: 'public',
    })
    expect(allowed.error).toBeNull()
    expect(mocks.updateBrief).toHaveBeenCalledTimes(1)
  })

  it('opens phase-only Briefs (no Run yet) for context, edits, and notes without projects/brief-run-required (Item 6)', async () => {
    const phaseBrief = makeBrief({
      runId: null,
      phaseId: 'pphase_1',
      currentRevision: 1,
      bodyMarkdown: 'Phase-only instructions before any Run exists.',
    })
    mocks.retrieveBrief.mockResolvedValue(phaseBrief)
    mocks.retrievePlanPhase.mockResolvedValue({
      id: 'pphase_1',
      tenantId: ORG_A.id,
      projectId: 'prj_1',
      planId: 'plan_1',
      number: 1,
      title: 'Phase 1',
    })
    mocks.listBriefsByPhase.mockResolvedValue([phaseBrief])
    mocks.listBriefRevisions.mockResolvedValue([
      { ...REV_1, bodyMarkdown: 'Phase-only instructions before any Run exists.' },
    ])
    mocks.listBriefAttemptSummaries.mockResolvedValue([])
    mocks.listResumeNotes.mockResolvedValue([])

    const ctx = await getBriefContext('org_a', phaseBrief.id)
    expect(ctx.error).toBeNull()
    expect(ctx.data?.run).toBeNull()
    expect(ctx.data?.resume?.links.run).toBeNull()
    expect(ctx.data?.markdown).toContain(
      'Phase-only instructions before any Run exists.'
    )

    // Editing a phase-only Brief succeeds and creates a revision.
    mocks.updateBrief.mockResolvedValue({
      ...phaseBrief,
      currentRevision: 2,
      bodyMarkdown: 'Updated phase-only text',
    })
    const edited = await updateBrief('org_a', phaseBrief.id, {
      bodyMarkdown: 'Updated phase-only text',
    })
    expect(edited.error).toBeNull()
    expect(edited.data?.currentRevision).toBe(2)
  })

  it('rejects wrong-Brief briefRevisionId, unknown briefRevision, mismatched pair, and cross-project authorExecutionId in addBriefNote (Item 7)', async () => {
    const brief = makeBrief({ runId: null, phaseId: 'pphase_1', currentRevision: 2 })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.retrievePlanPhase.mockResolvedValue({
      id: 'pphase_1',
      tenantId: ORG_A.id,
      projectId: 'prj_1',
      planId: 'plan_1',
    })

    // 1. briefRevisionId belonging to another Brief
    mocks.retrieveBriefRevision.mockResolvedValueOnce({
      id: 'impbrfr_other',
      briefId: 'impbrf_other',
      revision: 1,
    })
    expect(
      (
        await addBriefNote('org_a', brief.id, {
          kind: 'progress',
          bodyMarkdown: 'Bad rev id',
          briefRevisionId: 'impbrfr_other',
        })
      ).error?.code
    ).toBe('projects/invalid-request')

    // 2. Mismatched briefRevision + briefRevisionId
    mocks.retrieveBriefRevision.mockResolvedValueOnce(REV_2)
    expect(
      (
        await addBriefNote('org_a', brief.id, {
          kind: 'progress',
          bodyMarkdown: 'Mismatched rev number',
          briefRevisionId: REV_2.id,
          briefRevision: 1,
        })
      ).error?.code
    ).toBe('projects/invalid-request')

    // 3. Nonexistent briefRevision number
    mocks.retrieveBriefRevisionByNumber.mockResolvedValueOnce(null)
    expect(
      (
        await addBriefNote('org_a', brief.id, {
          kind: 'progress',
          bodyMarkdown: 'Unknown rev',
          briefRevision: 99,
        })
      ).error?.code
    ).toBe('projects/invalid-request')

    // 4. Cross-project authorExecutionId on a phase-only Brief
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_other_proj',
      runId: 'imprun_other_proj',
    })
    mocks.retrieveRun.mockResolvedValueOnce({
      id: 'imprun_other_proj',
      projectId: 'prj_other',
    })
    expect(
      (
        await addBriefNote('org_a', brief.id, {
          kind: 'progress',
          bodyMarkdown: 'Cross-project author',
          authorExecutionId: 'agex_other_proj',
        })
      ).error?.code
    ).toBe('projects/execution-not-found')
    expect(mocks.createBriefNote).not.toHaveBeenCalled()
  })

  it('does not artificially clip a 1500-char Brief on Attempt 1 and never silently drops >8 scopePaths (Item 1)', async () => {
    const mediumBody = `MEDIUM-START ${'Follow this exact step. '.repeat(60)} MEDIUM-END`
    const manyScopePaths = Array.from({ length: 10 }, (_, idx) => `src/mod-${idx}/index.ts`)
    const rev = { ...REV_1, bodyMarkdown: mediumBody, scopePaths: manyScopePaths }
    const brief = makeBrief({
      currentRevision: 1,
      bodyMarkdown: mediumBody,
      scopePaths: manyScopePaths,
    })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listBriefsByRun.mockResolvedValue([brief])
    mocks.listBriefRevisions.mockResolvedValue([rev])
    mocks.listBriefAttemptSummaries.mockResolvedValue([])
    mocks.listResumeNotes.mockResolvedValue([])

    const ctx = await getBriefContext('org_a', brief.id)
    expect(ctx.error).toBeNull()
    const md = ctx.data!.markdown
    const linksEnd = md.indexOf('\n\n', md.indexOf('## Links'))
    const resumeSlice = linksEnd === -1 ? md : md.slice(0, linksEnd)
    expect(resumeSlice.length).toBeLessThanOrEqual(2850)
    expect(resumeSlice).toContain('MEDIUM-START')
    expect(resumeSlice).toContain('MEDIUM-END')
    expect(resumeSlice).not.toContain('[Clipped:')
    expect(resumeSlice).toMatch(/\(\+\d+ more; see detail\)/)
  })

  it('rejects Brief labels and file-only descriptions before persisting', async () => {
    const brief = makeBrief()
    const created = await createBrief('org_a', brief.runId, {
      key: '01-storage',
      title: 'P4: Apply storage quotas',
      bodyMarkdown: 'Add quota enforcement on storage writes.',
    })
    expect(created.error?.message).toContain('TITLE_LABEL_CODE')
    expect(mocks.createBrief).not.toHaveBeenCalled()

    mocks.retrieveBrief.mockResolvedValueOnce(brief)
    const updated = await updateBrief('org_a', brief.id, {
      bodyMarkdown: 'See `briefs/01-storage.md`.',
    })
    expect(updated.error?.message).toContain('DESCRIPTION_FILE_POINTER')
    expect(mocks.updateBrief).not.toHaveBeenCalled()
  })

  it('allows cross-Run same-phase parent Briefs, reports duplicate phase keys distinctly, and validates phase-only update executionId (Items 5 & 6)', async () => {
    // 1. Child Brief in Run 2 pointing at Phase 1 root Brief currently placed in Run 1 succeeds.
    mocks.resolveRun.mockResolvedValue({
      data: {
        id: 'imprun_2',
        projectId: 'prj_1',
        issueId: 'iss_1',
        planId: 'plan_1',
        status: 'implementing',
      },
      error: null,
    })
    mocks.retrievePlanPhase.mockResolvedValue({
      id: 'pphase_1',
      tenantId: ORG_A.id,
      projectId: 'prj_1',
      planId: 'plan_1',
    })
    mocks.retrieveBrief.mockResolvedValueOnce(
      makeBrief({ id: 'impbrf_root', runId: 'imprun_1', phaseId: 'pphase_1', parentBriefId: null })
    )
    mocks.createBrief.mockResolvedValueOnce(
      makeBrief({
        id: 'impbrf_child',
        runId: 'imprun_2',
        phaseId: 'pphase_1',
        parentBriefId: 'impbrf_root',
        key: '01a-child',
      })
    )
    const child = await createBrief('org_a', 'imprun_2', {
      key: '01a-child',
      title: 'Child in Run 2',
      bodyMarkdown: 'Split step',
      phaseId: 'pphase_1',
      parentBriefId: 'impbrf_root',
    })
    expect(child.error).toBeNull()
    expect(child.data?.parentBriefId).toBe('impbrf_root')

    // 2. createPhaseBrief reports duplicate child key as projects/invalid-request (not brief-phase-has-brief).
    mocks.listBriefsByPhase.mockResolvedValueOnce([
      makeBrief({ id: 'impbrf_root', runId: null, phaseId: 'pphase_1', parentBriefId: null, key: '01-root' }),
      makeBrief({ id: 'impbrf_c1', runId: null, phaseId: 'pphase_1', parentBriefId: 'impbrf_root', key: '01a-dup' }),
    ])
    const dupKey = await createPhaseBrief('org_a', 'pphase_1', {
      key: '01a-dup',
      title: 'Dup key child',
      bodyMarkdown: 'Body',
      parentBriefId: 'impbrf_root',
    })
    expect(dupKey.error?.code).toBe('projects/invalid-request')

    // 3. updateBrief on a phase-only Brief rejects executionId from another project.
    mocks.retrieveBrief.mockResolvedValueOnce(
      makeBrief({ id: 'impbrf_po', runId: null, phaseId: 'pphase_1' })
    )
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_foreign_proj',
      runId: 'imprun_foreign',
    })
    mocks.retrieveRun.mockResolvedValueOnce({
      id: 'imprun_foreign',
      projectId: 'prj_other',
    })
    const foreignExecEdit = await updateBrief('org_a', 'impbrf_po', {
      bodyMarkdown: 'Edited by another project execution',
      executionId: 'agex_foreign_proj',
    })
    expect(foreignExecEdit.error?.code).toBe('projects/execution-not-found')
  })

  it('does not sync decision mentions when repository.updateBrief fails (Item 13)', async () => {
    const brief = makeBrief({ bodyMarkdown: 'Old text' })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.updateBrief.mockRejectedValueOnce(new Error('DB write failed'))

    await expect(
      updateBrief('org_a', brief.id, {
        bodyMarkdown: 'Mentions D06 after write fails',
      })
    ).rejects.toThrow('DB write failed')
    expect(mocks.syncDecisionMentions).not.toHaveBeenCalled()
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

  it('rejects foreign-project, wrong-Brief, and wrong-Run executionId in getBriefContext without leaking attemptRunId or revision (Round 2 Item 7)', async () => {
    const brief = makeBrief({
      id: 'impbrf_1',
      runId: 'imprun_1',
      phaseId: 'pphase_1',
      currentRevision: 2,
    })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listBriefsByRun.mockResolvedValue([brief])
    mocks.listBriefRevisions.mockResolvedValue([REV_1, REV_2])
    mocks.listBriefAttemptSummaries.mockResolvedValue([])
    mocks.listResumeNotes.mockResolvedValue([])

    // 1. Execution from a different project in the same organization
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_foreign_proj',
      runId: 'imprun_foreign_proj',
      briefId: null,
      briefRevisionId: null,
      taskId: null,
    })
    mocks.retrieveRun.mockResolvedValueOnce({
      id: 'imprun_foreign_proj',
      projectId: 'prj_other',
    })
    const foreignProject = await getBriefContext('org_a', brief.id, {
      executionId: 'agex_foreign_proj',
    })
    expect(foreignProject.error?.code).toBe('projects/execution-not-found')
    expect(foreignProject.data).toBeNull()

    // 2. Execution attached to a different Brief in the same project
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_other_brief',
      runId: 'imprun_1',
      briefId: 'impbrf_other',
      briefRevisionId: 'impbrfr_other',
      taskId: null,
    })
    const otherBrief = await getBriefContext('org_a', brief.id, {
      executionId: 'agex_other_brief',
    })
    expect(otherBrief.error?.code).toBe('projects/execution-not-found')
    expect(otherBrief.data).toBeNull()

    // 3. Execution from another Run on a run-only Brief (no phaseId)
    mocks.retrieveBrief.mockResolvedValueOnce(
      makeBrief({ id: 'impbrf_runonly', runId: 'imprun_1', phaseId: null })
    )
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_other_run',
      runId: 'imprun_other',
      briefId: null,
      briefRevisionId: null,
      taskId: null,
    })
    const otherRun = await getBriefContext('org_a', 'impbrf_runonly', {
      executionId: 'agex_other_run',
    })
    expect(otherRun.error?.code).toBe('projects/execution-not-found')
    expect(otherRun.data).toBeNull()

    // 4. Unattached same-project Execution on a phase Brief succeeds but never overrides attemptRunId
    mocks.retrieveBrief.mockResolvedValueOnce(
      makeBrief({ id: 'impbrf_1', runId: 'imprun_1', phaseId: 'pphase_1' })
    )
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'agex_same_proj_other_run',
      runId: 'imprun_2',
      briefId: null,
      briefRevisionId: 'impbrfr_1',
      taskId: null,
    })
    mocks.retrieveRun.mockResolvedValueOnce({
      id: 'imprun_2',
      projectId: 'prj_1',
    })
    const unattached = await getBriefContext('org_a', 'impbrf_1', {
      executionId: 'agex_same_proj_other_run',
    })
    expect(unattached.error).toBeNull()
    expect(unattached.data?.run?.id).toBe('imprun_1')
    expect(unattached.data?.resume?.revision).toBe(2)
  })

  it('refuses phase-only Brief creation, edits, notes, blocker resolution, and deletion when the Plan is completed (Round 2 Item 9)', async () => {
    const phaseBrief = makeBrief({
      id: 'impbrf_po_done',
      runId: null,
      phaseId: 'pphase_1',
      status: 'ready',
    })
    mocks.retrievePlanPhase.mockResolvedValue({
      id: 'pphase_1',
      tenantId: ORG_A.id,
      projectId: 'prj_1',
      planId: 'plan_completed',
      number: 1,
      title: 'Phase 1',
    })
    mocks.retrieveBrief.mockResolvedValue(phaseBrief)
    mocks.countBriefExecutions.mockResolvedValue(0)
    mocks.isPlanCompleted.mockResolvedValue(true)

    expect(
      (
        await createPhaseBrief('org_a', 'pphase_1', {
          key: '01-done',
          title: 'Too late',
          bodyMarkdown: 'Should fail',
        })
      ).error?.code
    ).toBe('plan/completed')

    expect(
      (await updateBrief('org_a', phaseBrief.id, { title: 'Edited' })).error
        ?.code
    ).toBe('plan/completed')

    expect(
      (
        await addBriefNote('org_a', phaseBrief.id, {
          kind: 'progress',
          bodyMarkdown: 'Late note',
        })
      ).error?.code
    ).toBe('plan/completed')

    expect(
      (await resolveBriefNote('org_a', phaseBrief.id, 'pnote_1')).error?.code
    ).toBe('plan/completed')

    expect((await deleteBrief('org_a', phaseBrief.id)).error?.code).toBe(
      'plan/completed'
    )

    expect(mocks.createBrief).not.toHaveBeenCalled()
    expect(mocks.updateBrief).not.toHaveBeenCalled()
    expect(mocks.createBriefNote).not.toHaveBeenCalled()
    expect(mocks.resolveBriefBlocker).not.toHaveBeenCalled()
    expect(mocks.deleteBrief).not.toHaveBeenCalled()
  })

  it('guarantees the resume block stays <= 2850 chars even when title, objective, paths, stale notice, blockers, changes, notes, checks, links, and body are all long (Round 2 Item 10)', async () => {
    const longTitle = `Extremely verbose Brief title ${'covering every possible subsystem '.repeat(12)}`
    const longObjective = `Very long objective ${'explaining every acceptance requirement in great detail '.repeat(16)}`
    const longScope = Array.from(
      { length: 12 },
      (_, i) => `apps/api/src/modules/very-deep-delivery-subsystem-${i}/handlers/implementation-details-${i}.ts`
    )
    const longForbidden = Array.from(
      { length: 12 },
      (_, i) => `apps/billing/src/protected-ledger-module-${i}/do-not-touch-this-directory-${i}/index.ts`
    )
    const longBody = `BODY-START ${'Detailed implementation instruction sentence with edge cases. '.repeat(90)} BODY-END`
    const rev1 = {
      ...REV_1,
      title: longTitle,
      objective: longObjective,
      bodyMarkdown: longBody,
      scopePaths: longScope,
      forbiddenPaths: longForbidden,
    }
    const rev2 = {
      ...REV_2,
      title: `${longTitle} v2`,
      objective: `${longObjective} updated`,
      bodyMarkdown: `${longBody} v2`,
      scopePaths: [...longScope, 'extra/path/added.ts'],
      forbiddenPaths: [...longForbidden, 'extra/forbidden/path.ts'],
      note: `Detailed revision note ${'explaining why scope and requirements shifted '.repeat(10)}`,
    }
    const brief = makeBrief({
      id: 'impbrf_very_long_brief_identifier_1234567890',
      key: '05-extremely-long-brief-key-for-stress-testing-budget-cap',
      currentRevision: 2,
      title: rev2.title,
      objective: rev2.objective,
      bodyMarkdown: rev2.bodyMarkdown,
      scopePaths: rev2.scopePaths,
      forbiddenPaths: rev2.forbiddenPaths,
    })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listBriefsByRun.mockResolvedValue([brief])
    mocks.listBriefRevisions.mockResolvedValue([rev1, rev2])
    mocks.retrieveExecution.mockResolvedValue({
      id: 'agex_stale_long',
      runId: 'imprun_1',
      briefId: brief.id,
      briefRevisionId: rev1.id,
      taskId: null,
    })
    mocks.listBriefAttemptSummaries.mockResolvedValue([
      {
        executionId: 'agex_prev_long',
        attempt: 1,
        briefRevisionId: rev1.id,
        briefRevision: 1,
        status: 'failed',
        processStatus: 'exited',
        reportStatus: 'partial',
        continuationNote: 'Previous attempt crashed',
      },
      {
        executionId: 'agex_stale_long',
        attempt: 2,
        briefRevisionId: rev1.id,
        briefRevision: 1,
        status: 'running',
        processStatus: 'running',
        reportStatus: null,
        continuationNote: null,
      },
    ])
    mocks.retrieveLatestReport.mockResolvedValue({
      id: 'exrep_long_1',
      kind: 'recovery',
      status: 'partial',
      result: 'failed',
      summary: `Long failure summary ${'describing stack trace and verification mismatch '.repeat(12)}`,
    })
    mocks.listResumeNotes.mockResolvedValue([
      {
        id: 'pnote_cont_long',
        tenantId: ORG_A.id,
        briefId: brief.id,
        phaseId: null,
        briefRevisionId: rev1.id,
        briefRevision: 1,
        kind: 'continuation',
        bodyMarkdown: `Continuation ${'long handoff note describing completed work and exact next steps '.repeat(10)}`,
        issueId: null,
        authorExecutionId: 'agex_prev_long',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: 1800n,
      },
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `pnote_blocker_long_${i}`,
        tenantId: ORG_A.id,
        briefId: brief.id,
        phaseId: null,
        briefRevisionId: rev2.id,
        briefRevision: 2,
        kind: 'blocker',
        bodyMarkdown: `Blocker #${i + 1}: ${'long unresolved contract question requiring sign-off '.repeat(8)}`,
        issueId: null,
        authorExecutionId: 'agex_prev_long',
        authorUserId: null,
        resolvedAt: null,
        sourceRef: null,
        createdAt: BigInt(1900 + i),
      })),
    ])
    mocks.listChecksByRun.mockResolvedValue(
      Array.from({ length: 4 }, (_, i) => ({
        id: `ver_long_${i}`,
        tenantId: ORG_A.id,
        runId: 'imprun_1',
        subjectType: 'run',
        subjectId: 'imprun_1',
        stepId: null,
        briefId: brief.id,
        executionId: 'agex_prev_long',
        name: `very-long-verification-suite-name-covering-api-and-database-contracts-${i}-${'x'.repeat(80)}`,
        kind: 'command',
        level: 'integration',
        command: 'pnpm test',
        status: 'failed',
        summary: 'failed',
        testCount: 10,
        failureCount: 2,
        durationMs: 5000,
        externalUrl: null,
        verifiedAt: BigInt(1850 + i),
        evidenceProvenance: null,
        createdAt: BigInt(1850 + i),
        updatedAt: BigInt(1850 + i),
      }))
    )
    mocks.listDecisionsByRun.mockResolvedValue([
      {
        id: 'dec_open_long',
        tenantId: ORG_A.id,
        runId: 'imprun_1',
        number: 42,
        title: `OPEN: ${'Long blocking open decision title requiring immediate resolution '.repeat(6)}`,
        kind: 'open-question',
        status: 'proposed',
        rationale: 'Blocking',
        alternatives: [],
        decisionScope: 'run',
        scopeId: 'imprun_1',
        createdAt: 1000n,
        updatedAt: 1000n,
      },
    ])

    const ctx = await getBriefContext('org_a', brief.id, {
      executionId: 'agex_stale_long',
    })
    expect(ctx.error).toBeNull()
    const md = ctx.data!.markdown
    const linksStart = md.indexOf('## Links')
    expect(linksStart).toBeGreaterThan(0)
    const linksEnd = md.indexOf('\n\n', linksStart)
    const resumeSlice = linksEnd === -1 ? md : md.slice(0, linksEnd)

    expect(resumeSlice.length).toBeLessThanOrEqual(2800)
    expect(resumeSlice).toContain('## Brief ')
    expect(resumeSlice).toContain('## Changed since last attempt')
    expect(resumeSlice).toContain('## Notes')
    expect(resumeSlice).toContain('## Last result and checks')
    expect(resumeSlice).toContain('## Links')
    expect(resumeSlice).toContain('[Clipped:')
  })

  it('excludes run-wide checks (briefId: null) from briefChecks in getBriefContext (Nit 5)', async () => {
    const brief = makeBrief({ id: 'impbrf_chk', runId: 'imprun_1' })
    mocks.retrieveBrief.mockResolvedValue(brief)
    mocks.listBriefsByRun.mockResolvedValue([brief])
    mocks.listBriefRevisions.mockResolvedValue([REV_1])
    mocks.listBriefAttemptSummaries.mockResolvedValue([])
    mocks.listResumeNotes.mockResolvedValue([])
    mocks.listChecksByRun.mockResolvedValue([
      {
        id: 'ver_own',
        tenantId: ORG_A.id,
        runId: 'imprun_1',
        subjectType: 'run',
        subjectId: 'imprun_1',
        stepId: null,
        briefId: brief.id,
        executionId: null,
        name: 'brief-own-check',
        kind: 'command',
        level: 'unit',
        command: 'pnpm test',
        status: 'passed',
        summary: 'ok',
        testCount: 1,
        failureCount: 0,
        durationMs: 100,
        externalUrl: null,
        verifiedAt: 1000n,
        evidenceProvenance: null,
        createdAt: 1000n,
        updatedAt: 1000n,
      },
      {
        id: 'ver_runwide',
        tenantId: ORG_A.id,
        runId: 'imprun_1',
        subjectType: 'run',
        subjectId: 'imprun_1',
        stepId: null,
        briefId: null,
        executionId: null,
        name: 'run-wide-unrelated-check',
        kind: 'command',
        level: 'unit',
        command: 'pnpm lint',
        status: 'failed',
        summary: 'unrelated failure',
        testCount: 1,
        failureCount: 1,
        durationMs: 100,
        externalUrl: null,
        verifiedAt: 1001n,
        evidenceProvenance: null,
        createdAt: 1001n,
        updatedAt: 1001n,
      },
    ])

    const ctx = await getBriefContext('org_a', brief.id)
    expect(ctx.error).toBeNull()
    expect(ctx.data?.resume?.checks).toEqual({
      total: 1,
      passed: 1,
      failed: 0,
      pending: 0,
      items: [
        expect.objectContaining({
          id: 'ver_own',
          name: 'brief-own-check',
          status: 'passed',
        }),
      ],
    })
  })

  it('maps projects_briefs_phase_root_key P2002 on updateBrief to 409 without misclassifying unrelated empty-target P2002 (S4)', async () => {
    const child = makeBrief({
      id: 'impbrf_child_race',
      phaseId: 'pphase_1',
      parentBriefId: 'impbrf_root',
    })
    mocks.retrieveBrief.mockResolvedValue(child)
    mocks.listLiveBriefExecutions.mockResolvedValue([])
    mocks.listBriefsByPhase.mockResolvedValue([child])

    // 1. P2002 on projects_briefs_phase_root_key maps to 409 brief-phase-has-brief.
    mocks.updateBrief.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), {
        code: 'P2002',
        meta: { constraint: 'projects_briefs_phase_root_key' },
      })
    )
    const phaseRootConflict = await updateBrief('org_a', child.id, {
      parentBriefId: null,
    })
    expect(phaseRootConflict.error?.code).toBe('projects/brief-phase-has-brief')
    expect(phaseRootConflict.error?.httpStatus).toBe(409)

    // 2. Unrelated P2002 with empty target must NOT be misclassified as brief-phase-has-brief.
    mocks.updateBrief.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed on projects_brief_revisions'), {
        code: 'P2002',
        meta: {},
      })
    )
    await expect(
      updateBrief('org_a', child.id, { parentBriefId: null })
    ).rejects.toThrow('Unique constraint failed on projects_brief_revisions')
  })

  it('returns 409 projects/brief-key-conflict when createBrief duplicates (run_id, key) directly or via P2002 race', async () => {
    const existing = makeBrief({
      id: 'impbrf_existing',
      runId: 'imprun_1',
      key: 'brief-dup-key',
    })
    mocks.listBriefsByRun.mockResolvedValueOnce([existing])
    const body = {
      key: 'brief-dup-key',
      title: 'Duplicate brief key in run',
      bodyMarkdown: '## Goal\nTest duplicate key.\n\n## Scope\napps/api/**',
    }

    const directConflict = await createBrief('org_a', 'imprun_1', body)
    expect(directConflict.error?.code).toBe('projects/brief-key-conflict')
    expect(directConflict.error?.httpStatus).toBe(409)
    expect(directConflict.error?.message).toContain('brief-dup-key')
    expect(mocks.createBrief).not.toHaveBeenCalled()

    // Concurrent race hitting Prisma P2002 on projects_briefs_run_id_key_key also maps to 409.
    mocks.listBriefsByRun.mockResolvedValueOnce([])
    mocks.createBrief.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed on the fields: (`run_id`,`key`)'), {
        code: 'P2002',
        meta: { target: ['run_id', 'key'] },
      })
    )
    const raceConflict = await createBrief('org_a', 'imprun_1', body)
    expect(raceConflict.error?.code).toBe('projects/brief-key-conflict')
    expect(raceConflict.error?.httpStatus).toBe(409)

    // Unrelated P2002 must still rethrow instead of being misclassified.
    mocks.listBriefsByRun.mockResolvedValueOnce([])
    mocks.createBrief.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed on unrelated_table'), {
        code: 'P2002',
        meta: { constraint: 'unrelated_table_pkey' },
      })
    )
    await expect(createBrief('org_a', 'imprun_1', body)).rejects.toThrow(
      'Unique constraint failed on unrelated_table'
    )
  })
})
