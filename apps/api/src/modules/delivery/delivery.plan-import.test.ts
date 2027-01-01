import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { planCreateSchema } from '@876/projects/contracts'
import { ZodError } from 'zod'
import {
  importPlanningFolder,
  mirrorPlanPhasesToRunSteps,
} from './delivery.plan-import.js'
import type { PlanDocument } from '../../db/generated/prisma/client.js'

const mocks = vi.hoisted(() => ({
  documents: new Map<string, PlanDocument>(),
  resolveForProject: vi.fn(),
  documentCreate: vi.fn(),
  documentUpdate: vi.fn(),
  resolveTenant: vi.fn(),
  issuesCreate: vi.fn(),
  issuesRetrieve: vi.fn(),
  issuesUpdate: vi.fn(),
  workStructureListGoals: vi.fn(),
  workStructureCreateGoal: vi.fn(),
  plansCreate: vi.fn(),
  plansRetrieve: vi.fn(),
  plansUpdate: vi.fn(),
  plansLinksUpdate: vi.fn(),
  planPhasesCreatePhase: vi.fn(),
  planPhasesListPhases: vi.fn(),
  planPhasesUpdatePhase: vi.fn(),
  planPhasesAddPhaseIssues: vi.fn(),
  deliveryCreateRun: vi.fn(),
  deliveryUpdateRun: vi.fn(),
  planServiceListSteps: vi.fn(),
  planServiceCreateStep: vi.fn(),
  planServiceUpdateStep: vi.fn(),
  planServiceCreateBrief: vi.fn(),
  planServiceCreatePhaseBrief: vi.fn(),
  planServiceUpdateBrief: vi.fn(),
  planServiceListBriefs: vi.fn(),
  planServiceAddBriefNote: vi.fn(),
  planServiceResolveBriefNote: vi.fn(),
  planServiceCreateDependency: vi.fn(),
  planServiceUpdateDecision: vi.fn(),
  phaseServiceCreateScopedDecision: vi.fn(),
  retrieveDecisionApproval: vi.fn(),
  executionServiceCreateExecution: vi.fn(),
  executionServiceUpdateExecution: vi.fn(),
  executionServiceSubmitExecutionReport: vi.fn(),
  reportServiceCreateExecutionReport: vi.fn(),
  repositoryRetrieveProjectInTenant: vi.fn(),
  repositoryFindPlanBySourceRef: vi.fn(),
  repositoryRetrieveProjectRunBySourceRef: vi.fn(),
  repositoryFindRunByPlan: vi.fn(),
  repositoryListRunsByIssue: vi.fn(),
  repositoryFindCompletedRunForPlan: vi.fn(),
  repositoryRetrieveRun: vi.fn(),
  repositoryRunDeliveredWork: vi.fn(),
  repositoryReleasePlan: vi.fn(),
  repositoryCountBriefExecutions: vi.fn(),
  repositoryListDependenciesByRun: vi.fn(),
  repositoryFindPlanDecisionBySourceRef: vi.fn(),
  repositoryRetrieveDecision: vi.fn(),
  repositoryRetrieveDecisionByNumber: vi.fn(),
  repositoryRetrieveRunExecutionBySourceRef: vi.fn(),
  repositoryListImportedReports: vi.fn(),
  repositoryFindBriefNoteBySourceRef: vi.fn(),
  planImportRevisionAt: vi.fn(),
  repositoryListDecisionRevisions: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        plan: {
          findFirst: async () => ({ status: 'active' }),
        },
        run: {
          findFirst: async () => null,
        },
        planDocument: {
          findFirst: async ({ where }: { where: { path: string } }) =>
            mocks.documents.get(where.path) ?? null,
          create: mocks.documentCreate,
          update: mocks.documentUpdate,
        },
      }),
  },
}))

vi.mock('../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))

vi.mock('../issues/issues.service.js', () => ({
  create: mocks.issuesCreate,
  retrieve: mocks.issuesRetrieve,
  update: mocks.issuesUpdate,
}))

vi.mock('../work-structure/index.js', () => ({
  listGoals: mocks.workStructureListGoals,
  createGoal: mocks.workStructureCreateGoal,
}))

vi.mock('../plans/index.js', async () => ({
  findPlanBySourceRef: mocks.repositoryFindPlanBySourceRef,
  upsertPlanDocument: (
    await vi.importActual<
      typeof import('../plans/plan-documents.repository.js')
    >('../plans/plan-documents.repository.js')
  ).upsertPlanDocument,
  getPlanDocument: async (_tenant: string, _plan: string, path: string) =>
    mocks.documents.get(path) ?? null,
  planImportRevisionAt: mocks.planImportRevisionAt,
}))
vi.mock('../plans/plans.service.js', () => ({
  create: mocks.plansCreate,
  retrieve: mocks.plansRetrieve,
  update: mocks.plansUpdate,
  linksUpdate: mocks.plansLinksUpdate,
  checkPlanningCompleteness: async (
    ...args: Parameters<
      typeof import('../plans/plans.service.js').checkPlanningCompleteness
    >
  ) => {
    const actual = await vi.importActual<
      typeof import('../plans/plans.service.js')
    >('../plans/plans.service.js')
    return actual.checkPlanningCompleteness(...args)
  },
}))

vi.mock('../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
}))

vi.mock('../plans/plan-phases.service.js', () => ({
  createPhase: mocks.planPhasesCreatePhase,
  listPhases: mocks.planPhasesListPhases,
  updatePhase: mocks.planPhasesUpdatePhase,
  addPhaseIssues: mocks.planPhasesAddPhaseIssues,
}))

vi.mock('./delivery.service.js', () => ({
  createRun: mocks.deliveryCreateRun,
  updateRun: mocks.deliveryUpdateRun,
}))

vi.mock('./delivery.plan-service.js', () => ({
  listSteps: mocks.planServiceListSteps,
  createStep: mocks.planServiceCreateStep,
  updateStep: mocks.planServiceUpdateStep,
  createBrief: mocks.planServiceCreateBrief,
  createPhaseBrief: mocks.planServiceCreatePhaseBrief,
  updateBrief: mocks.planServiceUpdateBrief,
  listBriefs: mocks.planServiceListBriefs,
  listBriefsForImport: mocks.planServiceListBriefs,
  addBriefNote: mocks.planServiceAddBriefNote,
  resolveBriefNote: mocks.planServiceResolveBriefNote,
  createDependency: mocks.planServiceCreateDependency,
  updateDecision: mocks.planServiceUpdateDecision,
}))

vi.mock('./delivery.policy-repository.js', () => ({
  retrieveDecisionApproval: mocks.retrieveDecisionApproval,
}))

vi.mock('./delivery.status-cascade.js', () => ({
  cascadePhaseIssuesClosedSafely: vi.fn(),
}))

vi.mock('./delivery.phase-service.js', () => ({
  createScopedDecision: mocks.phaseServiceCreateScopedDecision,
}))

vi.mock('./delivery.execution-service.js', () => ({
  createExecution: mocks.executionServiceCreateExecution,
  updateExecution: mocks.executionServiceUpdateExecution,
  submitExecutionReport: mocks.executionServiceSubmitExecutionReport,
}))

vi.mock('./delivery.report-service.js', () => ({
  createExecutionReport: mocks.reportServiceCreateExecutionReport,
}))

vi.mock('./delivery.repository.js', () => ({
  retrieveProjectInTenant: mocks.repositoryRetrieveProjectInTenant,
  retrieveProjectRunBySourceRef: mocks.repositoryRetrieveProjectRunBySourceRef,
  findRunByPlan: mocks.repositoryFindRunByPlan,
  listRunsByIssue: mocks.repositoryListRunsByIssue,
  findCompletedRunForPlan: mocks.repositoryFindCompletedRunForPlan,
  retrieveRun: mocks.repositoryRetrieveRun,
  runDeliveredWork: mocks.repositoryRunDeliveredWork,
  releasePlanFromCompletedRuns: mocks.repositoryReleasePlan,
  countBriefExecutions: mocks.repositoryCountBriefExecutions,
  listDependenciesByRun: mocks.repositoryListDependenciesByRun,
  findBriefNoteBySourceRef: mocks.repositoryFindBriefNoteBySourceRef,
  findBriefNoteByReference: mocks.repositoryFindBriefNoteBySourceRef,
  findPlanDecisionBySourceRef: mocks.repositoryFindPlanDecisionBySourceRef,
  retrieveDecision: mocks.repositoryRetrieveDecision,
  retrieveDecisionByNumber: mocks.repositoryRetrieveDecisionByNumber,
  retrieveRunExecutionBySourceRef:
    mocks.repositoryRetrieveRunExecutionBySourceRef,
  listImportedReports: mocks.repositoryListImportedReports,
  listDecisionRevisions: mocks.repositoryListDecisionRevisions,
  listPhaseReferences: async () => [],
  listPhaseHeads: async () => [],
  writeImportedPhaseReferences: async () => {},
}))

const ok = <T>(data: T) => ({ data, error: null })
const failure = (code: string) => ({
  data: null,
  error: { code, message: code, httpStatus: 422 },
})

describe('delivery.plan-import', () => {
  it('reports tenant-not-found when the organization has no tenant', async () => {
    mocks.resolveTenant.mockResolvedValue(null)
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })

  const orgId = 'org_test'
  const projectId = 'prj_test'
  const tenantId = 'ten_test'
  const RUN_REF = 'plan-import:prj_test:plan:test-folder'

  function setDefaults() {
    vi.resetAllMocks()
    mocks.resolveForProject.mockResolvedValue({ data: [], error: null })
    mocks.repositoryRetrieveDecisionByNumber.mockResolvedValue(null)
    mocks.documents.clear()
    mocks.documentCreate.mockImplementation(async ({ data }) => {
      mocks.documents.set(data.path, data)
      return data
    })
    mocks.documentUpdate.mockImplementation(async ({ where, data }) => {
      const existing = [...mocks.documents.values()].find(
        (row) => row.id === where.id
      )
      Object.assign(existing!, data)
      return existing
    })
    // The real tenants.resolveTenant returns the tenant row, or null.
    mocks.resolveTenant.mockResolvedValue({ id: tenantId })
    mocks.repositoryRetrieveProjectInTenant.mockResolvedValue({ id: projectId })
    mocks.issuesCreate.mockResolvedValue(ok({ id: 'iss_1', goalId: null }))
    mocks.issuesUpdate.mockResolvedValue(ok({ id: 'iss_1' }))
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.workStructureCreateGoal.mockImplementation(
      async (_org: string, body: { key: string; name: string }) =>
        ok({ id: `ms_${body.key}`, key: body.key, name: body.name })
    )
    mocks.plansLinksUpdate.mockResolvedValue(ok({ id: 'plan_1' }))
    mocks.deliveryCreateRun.mockResolvedValue(ok({ run: { id: 'run_1' } }))
    mocks.deliveryUpdateRun.mockResolvedValue(ok({ id: 'run_attached' }))
    mocks.planServiceListSteps.mockResolvedValue(ok([]))
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))
    mocks.planServiceCreateStep.mockImplementation(
      async (
        _o: string,
        _r: string,
        body: { key: string; title: string; sourceRef?: string | null }
      ) =>
        ok({
          id: `impstp_${body.key}`,
          key: body.key,
          title: body.title,
          sourceRef: body.sourceRef ?? null,
        })
    )
    mocks.repositoryListDependenciesByRun.mockResolvedValue([])
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue(null)
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue(null)
    mocks.repositoryFindRunByPlan.mockResolvedValue(null)
    mocks.repositoryListRunsByIssue.mockResolvedValue([])
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue(null)
    mocks.repositoryRetrieveRun.mockResolvedValue(null)
    mocks.repositoryRunDeliveredWork.mockResolvedValue(true)
    mocks.repositoryReleasePlan.mockResolvedValue(undefined)
    mocks.repositoryFindPlanDecisionBySourceRef.mockResolvedValue(null)
    mocks.repositoryRetrieveRunExecutionBySourceRef.mockResolvedValue(null)
    mocks.repositoryListImportedReports.mockResolvedValue([])
    mocks.planImportRevisionAt.mockResolvedValue(null)
    mocks.repositoryListDecisionRevisions.mockResolvedValue([])
    mocks.repositoryCountBriefExecutions.mockResolvedValue(0)
    mocks.plansUpdate.mockResolvedValue(ok({}))
    mocks.planServiceUpdateBrief.mockResolvedValue(ok({}))
    mocks.planServiceUpdateDecision.mockResolvedValue(ok({ id: 'dec_1' }))
    mocks.executionServiceUpdateExecution.mockResolvedValue(
      ok({ id: 'exec_1' })
    )
    mocks.executionServiceSubmitExecutionReport.mockResolvedValue(
      ok({ id: 'exec_1' })
    )
    mocks.planServiceCreateDependency.mockResolvedValue(ok({ id: 'dep_1' }))
  }
  beforeEach(setDefaults)

  it('returns all record writing violations before any planning-folder write', async () => {
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      goal: 'G3: Storage access',
      files: [
        { path: 'plan.md', content: '# P10: Apply storage migrations' },
        {
          path: 'briefs/01-migrate.md',
          content:
            '---\ntitle: Apply storage migrations\n---\n\n`briefs/02-backfill.md`',
        },
        { path: 'briefs/02-backfill.md', content: '# Backfill [urgent]' },
        { path: 'research/audit.md', content: '# Storage audit' },
      ],
    })

    expect(result.error).toMatchObject({
      code: 'projects/plan-import-invalid',
      details: {
        violations: [
          expect.objectContaining({
            path: 'plan.md',
            message: expect.stringContaining('TITLE_LABEL_CODE'),
          }),
          expect.objectContaining({
            path: 'plan.md#goal',
            message: expect.stringContaining('TITLE_LABEL_CODE'),
          }),
          expect.objectContaining({
            path: 'briefs/01-migrate.md',
            message: expect.stringContaining('DESCRIPTION_FILE_POINTER'),
          }),
          expect.objectContaining({
            path: 'briefs/02-backfill.md',
            message: expect.stringContaining('TITLE_LABEL_CODE'),
          }),
        ],
      },
    })
    for (const write of [
      mocks.plansCreate,
      mocks.documentCreate,
      mocks.issuesCreate,
      mocks.workStructureCreateGoal,
      mocks.deliveryCreateRun,
      mocks.planServiceCreateBrief,
      mocks.planServiceCreatePhaseBrief,
    ])
      expect(write).not.toHaveBeenCalled()
  })

  it('accepts numbered phases and open Decision titles and reports outcome claims as warnings', async () => {
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      dryRun: true,
      files: [
        { path: 'plan.md', content: '# Storage enforcement works' },
        {
          path: 'briefs/01-schema.md',
          content: '# Phase 1: Schema\n\nAdd storage quota tables.',
        },
        {
          path: 'decisions/D01-quota.md',
          content:
            '# OPEN: Default storage quota\n\n## Decision\nChoose a workspace default.',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'brief', action: 'created' }),
        expect.objectContaining({ kind: 'decision', action: 'created' }),
      ])
    )
    expect(result.data?.problems).toContainEqual({
      path: 'plan.md',
      message: expect.stringContaining('TITLE_OUTCOME_CLAIM'),
    })
  })

  const longPlan = readFileSync(
    new URL('./__fixtures__/long-plan/plan.md', import.meta.url),
    'utf8'
  )

  it('imports a plan over 50,000 characters with a 520-row Markdown table intact', async () => {
    mockFresh()
    mocks.plansCreate.mockImplementation(async (_org, _project, input) => {
      const parsed = planCreateSchema.parse(input)
      expect(parsed.body).toBe(longPlan.trim())
      return ok({ id: 'plan_1' })
    })
    expect(longPlan.length).toBeGreaterThan(50_000)
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'long-plan',
      files: [{ path: 'plan.md', content: longPlan }],
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      planId: 'plan_1',
      runId: 'run_1',
      issueId: 'iss_1',
    })
    expect(mocks.plansCreate).toHaveBeenCalledOnce()
    expect(mocks.deliveryCreateRun).toHaveBeenCalledOnce()
  })

  it('names the file, body field and actual limit when a long plan is rejected', async () => {
    mockFresh()
    mocks.plansCreate.mockImplementation(async (_org, _project, input) => {
      planCreateSchema.parse(input)
      return ok({ id: 'plan_1' })
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'long-plan',
      files: [{ path: 'plan.md', content: longPlan + 'x'.repeat(100_001) }],
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/plan-import-invalid',
      details: {
        file: 'plan.md',
        operation: 'plan-create',
        issues: [{ field: 'body', code: 'too_big', maximum: 100000 }],
      },
    })
    expect(result.error?.message).toContain('plan.md')
    expect(result.error?.message).toContain('body')
    expect(result.error?.message).toContain('100000')
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
    expect(mocks.deliveryCreateRun).not.toHaveBeenCalled()
    expect(mocks.documentCreate).not.toHaveBeenCalled()
  })

  it.each([
    ['plansCreate', 'plan.md', 'plan-create'],
    ['issuesCreate', 'plan.md', 'issue-create'],
    ['deliveryCreateRun', 'plan.md', 'run-create'],
    ['planPhasesCreatePhase', 'briefs/01-phase-one.md', 'phase-create'],
    ['planServiceCreateBrief', 'briefs/01-phase-one.md', 'brief-create'],
    [
      'phaseServiceCreateScopedDecision',
      'decisions/D01-storage.md',
      'decision-create',
    ],
  ] as const)(
    'identifies a returned invalid-request from %s',
    async (name, file, operation) => {
      mockFresh()
      mocks[name].mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'invalid',
          httpStatus: 400,
          param: 'title',
        },
      })
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
      })
      expect(result.data).toBeNull()
      expect(result.error).toMatchObject({
        code: 'projects/plan-import-invalid',
        details: {
          file,
          operation,
          field: 'title',
          code: 'projects/invalid-request',
        },
      })
    }
  )

  it('identifies document validation without masking unexpected storage failures', async () => {
    mockFresh()
    const files = [
      { path: 'plan.md', content: '# Plan' },
      { path: 'research/table.md', content: longPlan },
    ]
    mocks.documentCreate.mockRejectedValueOnce(
      new ZodError([
        {
          code: 'too_big',
          maximum: 50000,
          origin: 'string',
          path: ['body'],
          message: 'limit',
        },
      ])
    )
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/plan-import-invalid',
      details: {
        file: 'research/table.md',
        operation: 'document-upsert',
        issues: [{ field: 'body', code: 'too_big', maximum: 50000 }],
      },
    })
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
    const failure = new Error('storage unavailable')
    mocks.documentCreate.mockRejectedValueOnce(failure)
    await expect(
      importPlanningFolder(orgId, projectId, { folder: 'test-folder', files })
    ).rejects.toBe(failure)
  })

  it('saves an incomplete folder under warn and returns its missing sections', async () => {
    mockFresh()
    mocks.resolveForProject.mockResolvedValue({
      data: [{ key: 'planning.completenessCheck', value: 'warn' }],
      error: null,
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      missingSections: expect.arrayContaining([
        {
          document: 'plan.md',
          missingSections: expect.arrayContaining(['Current evidence']),
        },
      ]),
    })
    expect(mocks.plansCreate).toHaveBeenCalledOnce()
    expect(mocks.planServiceCreateBrief).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({ key: '01-phase-one' }),
      { isIndex: true }
    )
  })

  it('blocks every write and names every incomplete file before importing a folder', async () => {
    mocks.resolveForProject.mockResolvedValue({
      data: [{ key: 'planning.completenessCheck', value: 'block' }],
      error: null,
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        {
          path: 'plan.md',
          content:
            '# Plan\n## Summary\n## Current evidence\n## Decisions\n## Phases\n## Out of scope\n## Resume guide',
        },
        { path: 'briefs/01-index.md', content: '# Index\n## Goal\n## Scope' },
        { path: 'briefs/01a-child.md', content: '# Child\n## Goal' },
        { path: 'briefs/02-work.md', content: '# Work' },
      ],
    })
    expect(result.error).toMatchObject({
      code: 'projects/planning-incomplete',
      httpStatus: 422,
      details: {
        documents: [
          {
            document: 'briefs/01a-child.md',
            missingSections: expect.arrayContaining(['Scope']),
          },
          {
            document: 'briefs/02-work.md',
            missingSections: expect.arrayContaining([
              'Objective',
              'Target design',
            ]),
          },
        ],
      },
    })
    for (const write of [
      mocks.plansCreate,
      mocks.plansUpdate,
      mocks.issuesCreate,
      mocks.deliveryCreateRun,
      mocks.planServiceCreateBrief,
      mocks.planPhasesCreatePhase,
      mocks.documentCreate,
    ])
      expect(write).not.toHaveBeenCalled()
  })

  it('returns completeness warnings in a dry run without treating an index as a full brief', async () => {
    mocks.resolveForProject.mockResolvedValue({
      data: [{ key: 'planning.completenessCheck', value: 'warn' }],
      error: null,
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      dryRun: true,
      files: [
        { path: 'plan.md', content: '# Plan' },
        { path: 'briefs/01-index.md', content: '# Index\n## Goal\n## Scope' },
        { path: 'briefs/01a-child.md', content: '# Child\n## Goal' },
      ],
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      missingSections: [
        {
          document: 'plan.md',
          missingSections: expect.arrayContaining(['Current evidence']),
        },
        {
          document: 'briefs/01a-child.md',
          missingSections: expect.arrayContaining(['Scope']),
        },
      ],
    })
  })

  const minimalFiles = [
    {
      path: 'plan.md',
      content: '# Delivery Plan\n\nFull plan body content here.',
    },
    {
      path: 'briefs/01-phase-one.md',
      content: '# Phase 01: Phase One\n\nPhase 1 details.',
    },
    {
      path: 'briefs/02-phase-two.md',
      content: '# Phase 02: Phase Two\n\nPhase 2 details.',
    },
    {
      path: 'briefs/01a-child-task.md',
      content:
        '---\nsize: small\nparentKey: 01-phase-one\n---\n# Child Task\n\nChild task details.',
    },
    {
      path: 'decisions/D01-storage.md',
      content:
        '---\nstatus: accepted\n---\n# D01: Storage\n\n## Decision\nUse PostgreSQL.',
    },
    {
      path: 'decisions/D02-storage-v2.md',
      content:
        '---\nstatus: accepted\nsupersedes: 1\n---\n# D02: Storage v2\n\n## Decision\nUse PostgreSQL with replicas.',
    },
    {
      path: 'reports/01a-child-task-report.md',
      content:
        '---\nbrief: 01a-child-task\nstatus: complete\nresult: completed\nworker:\n  harness: agy\n  account: agy2\n  model: gemini-3.8-flash-high\n  effort: high\nattempt: 1\n---\n# Report\n\nDone.',
    },
    {
      path: 'reports/02-phase-two-report.md',
      content:
        '---\nbrief: 02-phase-two\nstatus: complete\n---\n# Report\n\nDone without worker.',
    },
  ]

  function mockFresh() {
    mocks.plansCreate.mockResolvedValue(ok({ id: 'plan_1' }))
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.planPhasesCreatePhase.mockImplementation(
      async (_o: string, _p: string, _pl: string, body: { number: number }) =>
        ok({ id: `phase_${body.number}`, number: body.number })
    )
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))
    mocks.planServiceCreateBrief.mockImplementation(
      async (_o: string, _r: string, body: { key: string }) =>
        ok({ id: `brief_${body.key}`, key: body.key })
    )
    mocks.phaseServiceCreateScopedDecision.mockImplementation(
      async (_o: string, _s: unknown, body: { sourceRef: string }) => {
        const sourceNumber = Number(body.sourceRef.split('/D').at(-1))
        return ok({ id: `dec_${sourceNumber}`, number: 40 + sourceNumber })
      }
    )
    mocks.repositoryRetrieveDecision.mockResolvedValue({
      id: 'dec_1',
      status: 'accepted',
      supersededById: null,
    })
    mocks.executionServiceCreateExecution.mockResolvedValue(
      ok({ id: 'exec_1' })
    )
    mocks.reportServiceCreateExecutionReport.mockResolvedValue(
      ok({ id: 'rep_1' })
    )
  }

  it('imports, preserves and updates documents without rewriting unchanged rows', async () => {
    mockFresh()
    const files = [
      { path: 'plan.md', content: '# Plan' },
      { path: 'runbook.md', content: '# Runbook' },
      { path: 'guidance/a.md', content: '# Guide' },
    ]
    const first = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      files,
    })
    expect(first.data?.documents).toEqual({
      created: 2,
      updated: 0,
      unchanged: 0,
      notUploaded: [],
    })
    const before = mocks.documents.get('runbook.md')!.updatedAt
    const second = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      files,
    })
    expect(second.data?.documents).toEqual({
      created: 0,
      updated: 0,
      unchanged: 2,
      notUploaded: [],
    })
    expect(mocks.documentUpdate).not.toHaveBeenCalled()
    expect(mocks.documents.get('runbook.md')!.updatedAt).toBe(before)
    const third = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      files: [files[0], { ...files[1], content: '# Changed' }],
    })
    expect(third.data?.documents).toEqual({
      created: 0,
      updated: 1,
      unchanged: 0,
      notUploaded: [],
    })
    expect(mocks.documents.has('guidance/a.md')).toBe(true)
  })

  it('skips oversized and non-text files while importing valid documents', async () => {
    mockFresh()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      files: [
        { path: 'plan.md', content: '# Plan' },
        { path: 'big.md', content: 'a'.repeat(600 * 1024) },
        { path: 'references/picture.png', content: 'image' },
        { path: 'notes.txt', content: 'Notes' },
      ],
    })
    expect(result.data?.documents).toEqual({
      created: 1,
      updated: 0,
      unchanged: 0,
      notUploaded: [
        { path: 'big.md', reason: 'Larger than 512 KB.' },
        { path: 'references/picture.png', reason: 'Not a text file.' },
      ],
    })
    expect([...mocks.documents.keys()]).toEqual(['notes.txt'])
  })

  it('previews a new Plan folder without writing any planning records', async () => {
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      dryRun: true,
      files: [...minimalFiles, { path: 'runbook.md', content: '# Runbook' }],
    })
    expect(result.data?.documents).toEqual({
      created: 1,
      updated: 0,
      unchanged: 0,
      notUploaded: [],
    })
    expect(result.error).toBeNull()
    expect(result.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'plan', action: 'created', id: null }),
        expect.objectContaining({ kind: 'brief', action: 'created', id: null }),
        expect.objectContaining({
          kind: 'decision',
          action: 'created',
          id: null,
        }),
      ])
    )
    for (const write of [
      mocks.plansCreate,
      mocks.plansUpdate,
      mocks.plansLinksUpdate,
      mocks.issuesCreate,
      mocks.issuesUpdate,
      mocks.planPhasesCreatePhase,
      mocks.deliveryCreateRun,
      mocks.deliveryUpdateRun,
      mocks.planServiceCreateStep,
      mocks.planServiceCreateBrief,
      mocks.planServiceCreatePhaseBrief,
      mocks.planServiceUpdateBrief,
      mocks.planServiceCreateDependency,
      mocks.phaseServiceCreateScopedDecision,
      mocks.executionServiceCreateExecution,
      mocks.reportServiceCreateExecutionReport,
      mocks.documentCreate,
      mocks.documentUpdate,
    ])
      expect(write).not.toHaveBeenCalled()
    expect(mocks.documents.size).toBe(0)
  })

  it('enforces the document limit in path order', async () => {
    mockFresh()
    const files = Array.from({ length: 201 }, (_, index) => ({
      path: `guidance/${String(index).padStart(3, '0')}.md`,
      content: 'guide',
    }))
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'docs',
      files: [{ path: 'plan.md', content: '# Plan' }, ...files.reverse()],
    })
    expect(result.data?.documents).toEqual({
      created: 200,
      updated: 0,
      unchanged: 0,
      notUploaded: [
        { path: 'guidance/200.md', reason: 'More than 200 documents.' },
      ],
    })
    expect(mocks.documents.has('guidance/200.md')).toBe(false)
  })

  /** Imports into an empty project, then makes every collaborator return what that import wrote. */
  async function importThenMockStored(
    folder = 'test-folder',
    files = minimalFiles
  ) {
    mockFresh()
    const first = await importPlanningFolder(orgId, projectId, {
      folder,
      files,
    })
    expect(first.error).toBeNull()
    const written = {
      briefs: mocks.planServiceCreateBrief.mock.calls.map((c) => c[2]),
      steps: mocks.planServiceCreateStep.mock.calls.map((c) => c[2]),
      links: mocks.plansLinksUpdate.mock.calls.at(-1)?.[3] ?? [],
      decisions: mocks.phaseServiceCreateScopedDecision.mock.calls.map(
        (c) => c[2]
      ),
      phases: mocks.planPhasesCreatePhase.mock.calls.map((c) => c[3]),
      report: mocks.reportServiceCreateExecutionReport.mock.calls[0]?.[2],
      execution: mocks.executionServiceCreateExecution.mock.calls[0]?.[2],
      plan: mocks.plansCreate.mock.calls[0]![2],
    }
    setDefaults()
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: { body: written.plan.body, currentRevisionId: 'rev_1' },
        associations: written.links,
      })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_1',
    })
    mocks.planPhasesListPhases.mockResolvedValue(
      ok(
        written.phases.map((p: { number: number; title: string }) => ({
          id: `phase_${p.number}`,
          number: p.number,
          title: p.title,
        }))
      )
    )
    mocks.planServiceListSteps.mockResolvedValue(
      ok(
        written.steps.map(
          (s: { key: string; title: string; sourceRef?: string | null }) => ({
            id: `impstp_${s.key}`,
            key: s.key,
            title: s.title,
            sourceRef: s.sourceRef ?? null,
          })
        )
      )
    )
    mocks.planServiceListBriefs.mockResolvedValue(
      ok(
        written.briefs.map((b) => ({
          id: `brief_${b.key}`,
          key: b.key,
          title: b.title,
          bodyMarkdown: b.bodyMarkdown,
          size: b.size ?? null,
          stepId: b.stepId ?? null,
          parentBriefId: b.parentBriefId ?? null,
          parentSections: b.parentSections ?? [],
          scopePaths: b.scopePaths ?? [],
          forbiddenPaths: b.forbiddenPaths ?? [],
        }))
      )
    )
    mocks.repositoryFindPlanDecisionBySourceRef.mockImplementation(
      async (_t: string, _p: string, ref: string) => {
        const d = written.decisions.find((x) => x.sourceRef === ref)
        const sourceNumber = Number(ref.split('/D').at(-1))
        return d
          ? {
              id: `dec_${sourceNumber}`,
              number: sourceNumber + 40,
              bodyMarkdown: d.bodyMarkdown,
              updatedAt: 1000n,
            }
          : null
      }
    )
    mocks.repositoryRetrieveDecision.mockResolvedValue({
      id: 'dec_1',
      supersededById: 'dec_2',
    })
    mocks.repositoryRetrieveRunExecutionBySourceRef.mockResolvedValue({
      id: 'exec_1',
      status: 'completed',
      updatedAt: 1000n,
    })
    mocks.repositoryListImportedReports.mockImplementation(
      async (_t: string, filter: object) =>
        'executionId' in filter
          ? [
              {
                id: 'rep_1',
                sourceRef: written.report?.sourceRef,
                status: 'final',
              },
            ]
          : []
    )
    return written
  }

  it('1. a fresh folder creates everything, atomically sourced and scoped to the Project', async () => {
    mockFresh()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      planId: 'plan_1',
      runId: 'run_1',
      issueId: 'iss_1',
    })
    expect(
      result.data?.items
        .filter((item) => item.kind === 'decision')
        .map((item) => item.decisionNumber)
    ).toEqual([41, 42])

    // The Plan is created with its source ref in one step, so a retry cannot duplicate it.
    expect(mocks.plansCreate).toHaveBeenCalledWith(
      orgId,
      projectId,
      {
        title: 'Delivery Plan',
        body: expect.any(String),
        kind: 'project',
        status: 'draft',
      },
      undefined,
      'plan:test-folder'
    )
    expect(mocks.repositoryRetrieveProjectInTenant).toHaveBeenCalledWith(
      tenantId,
      projectId
    )
    expect(mocks.repositoryFindPlanBySourceRef).toHaveBeenCalledWith(
      tenantId,
      projectId,
      'plan:test-folder'
    )
    expect(mocks.repositoryRetrieveProjectRunBySourceRef).toHaveBeenCalledWith(
      tenantId,
      projectId,
      RUN_REF
    )
    expect(mocks.deliveryCreateRun).toHaveBeenCalledWith(
      orgId,
      'iss_1',
      expect.objectContaining({ sourceRef: RUN_REF, planId: 'plan_1' })
    )

    expect(mocks.planServiceCreateBrief).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({
        key: '01a-child-task',
        parentBriefId: 'brief_01-phase-one',
      }),
      { isIndex: false }
    )
    expect(mocks.phaseServiceCreateScopedDecision).toHaveBeenCalledWith(
      orgId,
      { planId: 'plan_1' },
      expect.objectContaining({
        sourceRef: 'decision:prj_test:test-folder/D01',
      }),
      { verifiedPersonId: null }
    )
    expect(mocks.phaseServiceCreateScopedDecision).toHaveBeenCalledWith(
      orgId,
      { planId: 'plan_1' },
      expect.objectContaining({
        sourceRef: 'decision:prj_test:test-folder/D02',
      }),
      { verifiedPersonId: null }
    )
    expect(mocks.repositoryFindPlanDecisionBySourceRef).toHaveBeenCalledWith(
      tenantId,
      'plan_1',
      'decision:prj_test:test-folder/D01'
    )
    expect(mocks.planServiceUpdateDecision).toHaveBeenCalledWith(
      orgId,
      'dec_1',
      { supersededById: 'dec_2' }
    )

    // The imported Execution records that its identity came from the report.
    expect(mocks.executionServiceCreateExecution).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({
        briefId: 'brief_01a-child-task',
        role: 'implementer',
        harnessKey: 'agy',
        rawModelIdentifier: 'gemini-3.8-flash-high',
        reasoningEffort: 'high',
        sourceRef:
          'report:prj_test:test-folder/reports/01a-child-task-report.md#1',
      }),
      {
        identitySources: {
          harness: 'reported',
          model: 'reported',
          reasoningEffort: 'reported',
        },
      }
    )
    // A queued Execution cannot be updated to completed; the report starts and finishes it.
    expect(mocks.executionServiceSubmitExecutionReport).toHaveBeenCalledWith(
      orgId,
      'exec_1',
      { status: 'completed' }
    )
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
    const reportBody =
      mocks.reportServiceCreateExecutionReport.mock.calls[0]![2]
    expect(reportBody.sourceRef).toMatch(
      /^reports\/01a-child-task-report\.md#[0-9a-f]{12}$/
    )
    expect(reportBody).not.toHaveProperty('supersedesReportId')
    expect(reportBody).toMatchObject({ status: 'final', result: 'completed' })

    expect(
      result.data?.items.find(
        (item) => item.path === 'reports/02-phase-two-report.md'
      )
    ).toEqual({
      path: 'reports/02-phase-two-report.md',
      kind: 'report',
      action: 'staged',
      id: null,
      reason: 'No worker recorded; attach it to the right execution in 876.',
    })
  })

  it('does not reuse an imported Decision with a colliding assigned number', async () => {
    mockFresh()
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      status: 'draft',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: {
          body: '# Delivery Plan\n\nPrevious body.',
          currentRevisionId: 'rev_1',
        },
      })
    )
    mocks.repositoryRetrieveDecisionByNumber.mockResolvedValue({
      id: 'dec_original',
      planId: 'plan_1',
      projectId,
      number: 3,
      sourceRef: 'decision:prj_test:test-folder/D01',
      title: 'Prior decision',
      bodyMarkdown: 'Original body',
      updatedAt: 1000n,
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        { path: 'plan.md', content: '# Delivery Plan\n\nPrevious body.' },
        {
          path: 'decisions/D03-visibility.md',
          content:
            '# Visibility\n\n## Decision\nKeep individual views private.',
        },
      ],
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.items).toContainEqual(
      expect.objectContaining({
        path: 'decisions/D03-visibility.md',
        kind: 'decision',
        action: 'created',
      })
    )
  })

  it('reports each created Brief with the id the Brief service returned', async () => {
    mockFresh()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })

    expect(result.error).toBeNull()
    const briefs = result.data!.items.filter((item) => item.kind === 'brief')
    expect(briefs.length).toBeGreaterThan(0)
    for (const item of briefs) {
      expect(item.id).toBe(`brief_${item.path.split('/').pop()!.slice(0, -3)}`)
    }
  })

  it('refuses ambiguous duplicate parentless phase briefs without guessing alphabetically or modifying a stored phase Brief (Item 19)', async () => {
    mockFresh()
    const files = [
      minimalFiles[0]!,
      minimalFiles[1]!,
      {
        path: 'briefs/01-fix-phase-one.md',
        content: '# Fix Phase One\n\nA duplicate parentless brief for phase 1.',
      },
    ]
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files,
    })

    expect(result.error).toBeNull()
    expect(mocks.planPhasesCreatePhase).not.toHaveBeenCalled()
    expect(mocks.planServiceCreateBrief).not.toHaveBeenCalled()
    expect(result.data!.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'briefs/01-fix-phase-one.md',
          message: expect.stringContaining(
            'Phase 01 has more than one top-level brief'
          ),
        }),
        expect.objectContaining({
          path: 'briefs/01-phase-one.md',
          message: expect.stringContaining(
            'Phase 01 has more than one top-level brief'
          ),
        }),
      ])
    )

    // Even when a stored Brief already exists for phase 01 and someone replaces it
    // in the folder with another filename, import refuses and never updates or drops the stored Brief.
    mockFresh()
    mocks.planPhasesListPhases.mockResolvedValue(
      ok([{ id: 'phase_1', number: 1, title: 'Phase One' }])
    )
    mocks.planServiceListBriefs.mockResolvedValue(
      ok([
        {
          id: 'brief_01-phase-one',
          key: '01-phase-one',
          phaseId: 'phase_1',
          parentBriefId: null,
          title: 'Phase One',
          bodyMarkdown: 'Stored Brief body',
          size: null,
          scopePaths: [],
          forbiddenPaths: [],
          parentSections: [],
          stepId: null,
        },
      ])
    )
    const replaced = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        minimalFiles[0]!,
        {
          path: 'briefs/01-alpha-replacement.md',
          content: '# Alpha Replacement\n\nShould not replace stored Brief.',
        },
      ],
    })
    expect(replaced.error).toBeNull()
    expect(mocks.planServiceCreateBrief).not.toHaveBeenCalled()
    expect(mocks.planServiceUpdateBrief).not.toHaveBeenCalled()
    expect(replaced.data!.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'briefs/01-alpha-replacement.md',
          message: expect.stringContaining('already has Brief 01-phase-one'),
        }),
      ])
    )
  })

  it.each([true, false])(
    'skips children of an occupied replacement root (dryRun=%s)',
    async (dryRun) => {
      mockFresh()
      mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
        id: 'plan_1',
        status: 'draft',
        updatedAt: 1000n,
      })
      mocks.plansRetrieve.mockResolvedValue(
        ok({
          page: { body: minimalFiles[0]!.content, currentRevisionId: 'rev_1' },
        })
      )
      mocks.planPhasesListPhases.mockResolvedValue(
        ok([{ id: 'phase_1', number: 1, title: 'Phase One' }])
      )
      mocks.planServiceListBriefs.mockResolvedValue(
        ok([
          {
            id: 'brief_01-phase-one',
            key: '01-phase-one',
            phaseId: 'phase_1',
            parentBriefId: null,
            title: 'Phase One',
            bodyMarkdown: 'Stored Brief body',
            size: null,
            scopePaths: [],
            forbiddenPaths: [],
            parentSections: [],
            stepId: null,
          },
        ])
      )
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        dryRun,
        files: [
          minimalFiles[0]!,
          {
            path: 'briefs/01-alpha-replacement.md',
            content: '# Alpha Replacement',
          },
          {
            path: 'briefs/01a-child.md',
            content: '---\nparent: 01-alpha-replacement\n---\n# Child',
          },
        ],
      })

      expect(result.error).toBeNull()
      expect(result.data!.problems).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: 'briefs/01-alpha-replacement.md',
            message: expect.stringContaining('Restore briefs/01-phase-one.md'),
          }),
          expect.objectContaining({
            path: 'briefs/01a-child.md',
            message: expect.stringContaining(
              'parent 01-alpha-replacement was blocked'
            ),
          }),
        ])
      )
      expect(
        result.data!.items.some((item) => item.path === 'briefs/01a-child.md')
      ).toBe(false)
      expect(mocks.planServiceCreateBrief).not.toHaveBeenCalled()
      expect(mocks.planServiceCreatePhaseBrief).not.toHaveBeenCalled()
      expect(mocks.planServiceUpdateBrief).not.toHaveBeenCalled()
    }
  )

  it('imports companion briefs/NN-slug.notes.md entries (including fenced ## Ended continuation notes and refs) idempotently (Item 9)', async () => {
    mockFresh()
    const createdNotes = new Map<
      string,
      { id: string; kind: string; resolvedAt: number | null }
    >()
    const notesById = new Map<
      string,
      { id: string; kind: string; resolvedAt: number | null }
    >()
    mocks.repositoryFindBriefNoteBySourceRef.mockImplementation(
      async (
        _t: string,
        _scope: unknown,
        sourceRef: string | readonly string[],
        noteId: string | null
      ) => {
        const refs = Array.isArray(sourceRef) ? sourceRef : [sourceRef]
        for (const ref of refs) {
          const hit = createdNotes.get(ref)
          if (hit) return hit
        }
        return noteId ? (notesById.get(noteId) ?? null) : null
      }
    )
    mocks.planServiceAddBriefNote.mockImplementation(
      async (
        _org: string,
        _briefId: string,
        body: { kind: string; sourceRef?: string },
        opts?: { resolved?: boolean }
      ) => {
        const id = `pnote_${createdNotes.size + 1}`
        const rec = {
          id,
          kind: body.kind,
          resolvedAt: opts?.resolved ? 1700000000 : null,
        }
        if (body.sourceRef) createdNotes.set(body.sourceRef, rec)
        notesById.set(id, rec)
        return ok(rec)
      }
    )
    const files = [
      minimalFiles[0]!,
      minimalFiles[1]!,
      {
        path: 'briefs/01-phase-one.notes.md',
        content: [
          '# Notes for 01-phase-one',
          '',
          'Read `01-phase-one.md` first.',
          '',
          '## 2026-11-24 [continuation] (r1)',
          '',
          '~~~~note',
          '## Ended: failed',
          '',
          'Finished schema.',
          '~~~~',
          '',
          '## 2026-11-24 [blocker] (r1)',
          'Need migration review.',
        ].join('\n'),
      },
    ]
    const first = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files,
    })
    expect(first.error).toBeNull()
    const noteItems = first.data!.items.filter((item) => item.kind === 'note')
    expect(noteItems).toHaveLength(2)
    expect(noteItems.every((item) => item.action === 'created')).toBe(true)
    expect(mocks.planServiceAddBriefNote).toHaveBeenCalledTimes(2)
    expect(mocks.planServiceAddBriefNote).toHaveBeenNthCalledWith(
      1,
      orgId,
      'brief_01-phase-one',
      expect.objectContaining({
        kind: 'continuation',
        bodyMarkdown: '## Ended: failed\n\nFinished schema.',
      }),
      undefined
    )

    // Re-importing exported format with ref:<id> and resolved flag does NOT duplicate notes.
    mocks.planServiceResolveBriefNote.mockResolvedValue(
      ok({ id: 'pnote_2', resolved: true })
    )
    const exportedReimport = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        minimalFiles[0]!,
        minimalFiles[1]!,
        {
          path: 'briefs/01-phase-one.notes.md',
          content: [
            '# Notes for 01-phase-one',
            '',
            'Read `01-phase-one.md` first.',
            '',
            '## 2026-11-24 [continuation] (r1) ref:pnote_1',
            '',
            '~~~~note',
            '## Ended: failed',
            '',
            'Finished schema.',
            '~~~~',
            '',
            '## 2026-11-24 [blocker] (r1) resolved ref:pnote_2',
            '',
            '~~~~note',
            'Need migration review.',
            '~~~~',
          ].join('\n'),
        },
      ],
    })
    expect(exportedReimport.error).toBeNull()
    const secondNoteItems = exportedReimport.data!.items.filter(
      (item) => item.kind === 'note'
    )
    expect(secondNoteItems).toHaveLength(2)
    expect(secondNoteItems.map((item) => item.action)).toEqual([
      'unchanged',
      'updated',
    ])
    expect(mocks.planServiceAddBriefNote).toHaveBeenCalledTimes(2)
    expect(mocks.planServiceResolveBriefNote).toHaveBeenCalledWith(
      orgId,
      'brief_01-phase-one',
      'pnote_2'
    )
  })

  it('scopes note sourceRef to target Brief ID (S5), propagates resolveBriefNote failures, and tracks planned root Briefs in dryRun (Nit 4)', async () => {
    mockFresh()
    mocks.repositoryFindBriefNoteBySourceRef.mockResolvedValue({
      id: 'pnote_existing',
      kind: 'blocker',
      resolvedAt: null,
    })
    mocks.planServiceResolveBriefNote.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'plan/completed',
        httpStatus: 422,
        message: 'Plan is completed.',
      },
    })
    const resolveFailed = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        minimalFiles[0]!,
        minimalFiles[1]!,
        {
          path: 'briefs/01-phase-one.notes.md',
          content: [
            '# Notes for 01-phase-one',
            '',
            '## 2026-11-24 [blocker] (r1) resolved ref:pnote_existing',
            'Still unresolved on server.',
          ].join('\n'),
        },
      ],
    })
    expect(resolveFailed.error?.code).toBe('plan/completed')

    // S5: importing a note with ref:<id> into a different Brief scopes sourceRef with the target Brief id.
    mockFresh()
    mocks.repositoryFindBriefNoteBySourceRef.mockResolvedValue(null)
    mocks.planServiceAddBriefNote.mockResolvedValue(
      ok({ id: 'pnote_scoped_new', kind: 'progress', resolvedAt: null })
    )
    const crossPlanImport = await importPlanningFolder(orgId, projectId, {
      folder: 'second-plan',
      files: [
        minimalFiles[0]!,
        minimalFiles[1]!,
        {
          path: 'briefs/01-phase-one.notes.md',
          content: [
            '# Notes for 01-phase-one',
            '',
            '## 2026-11-24 [progress] (r1) ref:pnote_from_other_plan',
            'Copied note.',
          ].join('\n'),
        },
      ],
    })
    expect(crossPlanImport.error).toBeNull()
    expect(mocks.planServiceAddBriefNote).toHaveBeenCalledWith(
      orgId,
      'brief_01-phase-one',
      expect.objectContaining({
        sourceRef: 'note:brief_01-phase-one:pnote_from_other_plan',
      }),
      undefined
    )

    // Nit 4: dryRun flags a second top-level Brief targeting the same phase even when none exists stored yet.
    mockFresh()
    const dryDup = await importPlanningFolder(orgId, projectId, {
      folder: 'dry-dup-phase',
      dryRun: true,
      files: [
        minimalFiles[0]!,
        minimalFiles[1]!,
        {
          path: 'briefs/01-second-root.md',
          content: '# Second Root In Phase 1\n\nShould collide in dry run.',
        },
      ],
    })
    expect(dryDup.error).toBeNull()
    expect(dryDup.data?.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'briefs/01-second-root.md',
          message: expect.stringMatching(
            /already has|more than one top-level brief/i
          ),
        }),
      ])
    )
  })

  it('finishes a queued Execution through its report, never a status update', async () => {
    mockFresh()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })

    expect(result.error).toBeNull()
    expect(mocks.executionServiceSubmitExecutionReport).toHaveBeenCalledTimes(1)
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
  })

  it('2. re-import gives all unchanged and writes nothing', async () => {
    await importThenMockStored()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })

    expect(result.error).toBeNull()
    const actions = (result.data?.items ?? []).map((i) => [i.kind, i.action])
    for (const [kind, action] of actions) {
      expect(action, String(kind)).toMatch(/^(unchanged|staged)$/)
    }
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
    expect(mocks.planServiceUpdateBrief).not.toHaveBeenCalled()
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
    expect(mocks.reportServiceCreateExecutionReport).not.toHaveBeenCalled()
  })

  it('3. a dry run of an imported folder predicts what the real run does: nothing', async () => {
    await importThenMockStored()
    const dry = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
      dryRun: true,
    })
    expect(dry.error).toBeNull()
    expect(dry.data?.items.some((i) => i.action === 'created')).toBe(false)
    expect(
      dry.data?.items.filter(
        (i) => i.kind === 'report' || i.kind === 'execution'
      )
    ).toEqual([
      expect.objectContaining({ kind: 'execution', action: 'unchanged' }),
      expect.objectContaining({ kind: 'report', action: 'unchanged' }),
      expect.objectContaining({ kind: 'report', action: 'staged' }),
    ])
  })

  it('4. a report that moved from partial to final updates the Execution and supersedes the stored report', async () => {
    const partial = minimalFiles.map((file) =>
      file.path === 'reports/01a-child-task-report.md'
        ? {
            ...file,
            content: file.content.replace(
              'status: complete',
              'status: partial'
            ),
          }
        : file
    )
    await importThenMockStored('test-folder', partial)
    mocks.repositoryRetrieveRunExecutionBySourceRef.mockResolvedValue({
      id: 'exec_1',
      status: 'running',
      updatedAt: 1000n,
    })
    mocks.repositoryListImportedReports.mockImplementation(
      async (_t: string, filter: object) =>
        'executionId' in filter
          ? [
              {
                id: 'rep_partial',
                sourceRef: 'reports/01a-child-task-report.md#aaaaaaaaaaaa',
                status: 'partial',
              },
            ]
          : []
    )
    mocks.reportServiceCreateExecutionReport.mockResolvedValue(
      ok({ id: 'rep_final' })
    )

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })

    expect(result.error).toBeNull()
    // A queued Execution cannot be updated to completed; the report starts and finishes it.
    expect(mocks.executionServiceSubmitExecutionReport).toHaveBeenCalledWith(
      orgId,
      'exec_1',
      { status: 'completed' }
    )
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
    expect(mocks.reportServiceCreateExecutionReport).toHaveBeenCalledWith(
      orgId,
      'exec_1',
      expect.objectContaining({
        status: 'final',
        result: 'completed',
        supersedesReportId: 'rep_partial',
        sourceRef: expect.stringMatching(
          /^reports\/01a-child-task-report\.md#(?!aaaaaaaaaaaa)[0-9a-f]{12}$/
        ),
      })
    )
    expect(
      result.data?.items.filter(
        (i) => i.kind === 'execution' || i.kind === 'report'
      )
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'execution', action: 'updated' }),
        expect.objectContaining({
          kind: 'report',
          action: 'updated',
          id: 'rep_final',
        }),
      ])
    )
  })

  it('5. a report superseded in 876 and an Execution finished in 876 are conflicts, not overwritten', async () => {
    const written = await importThenMockStored()
    void written
    mocks.repositoryListImportedReports.mockImplementation(
      async (_t: string, filter: object) =>
        'executionId' in filter
          ? [
              {
                id: 'rep_1',
                sourceRef: 'reports/01a-child-task-report.md#bbbbbbbbbbbb',
                status: 'superseded',
              },
            ]
          : []
    )
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })
    expect(result.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'report',
          action: 'conflict',
          reason: 'Superseded in 876 since the last import.',
        }),
      ])
    )
    expect(mocks.reportServiceCreateExecutionReport).not.toHaveBeenCalled()

    mocks.repositoryRetrieveRunExecutionBySourceRef.mockResolvedValue({
      id: 'exec_1',
      status: 'failed',
      updatedAt: 2000n,
    })
    const second = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
      lastImportedAt: 1500,
    })
    expect(second.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'execution',
          action: 'conflict',
          id: 'exec_1',
        }),
      ])
    )
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
  })

  it('leaves an Execution killed in 876 alone when its report still says partial', async () => {
    await importThenMockStored()
    mocks.repositoryRetrieveRunExecutionBySourceRef.mockResolvedValue({
      id: 'exec_1',
      status: 'killed',
      updatedAt: 1000n,
    })
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles.map((file) => ({
        ...file,
        content: file.content.replace(
          'status: complete\nresult: completed',
          'status: partial\nresult: partial'
        ),
      })),
    })
    expect(result.data?.items).toContainEqual(
      expect.objectContaining({
        kind: 'execution',
        action: 'conflict',
        id: 'exec_1',
      })
    )
    expect(mocks.executionServiceUpdateExecution).not.toHaveBeenCalled()
  })

  it('6. a second Project importing the same folder name never sees the first Project records', async () => {
    mockFresh()
    await importPlanningFolder(orgId, 'prj_a', {
      folder: 'agent-delegation',
      files: minimalFiles,
    })
    const refsA = mocks.repositoryRetrieveProjectRunBySourceRef.mock.calls.map(
      (c) => c.slice(1)
    )
    const decisionRefsA = mocks.phaseServiceCreateScopedDecision.mock.calls.map(
      (c) => c[2].sourceRef
    )
    const execRefsA = mocks.executionServiceCreateExecution.mock.calls.map(
      (c) => c[2].sourceRef
    )

    mocks.repositoryRetrieveProjectInTenant.mockResolvedValue({ id: 'prj_b' })
    await importPlanningFolder(orgId, 'prj_b', {
      folder: 'agent-delegation',
      files: minimalFiles,
    })
    const callsB = mocks.repositoryRetrieveProjectRunBySourceRef.mock.calls
    expect(refsA).toEqual([
      ['prj_a', 'plan-import:prj_a:plan:agent-delegation'],
    ])
    expect(callsB[1]!.slice(1)).toEqual([
      'prj_b',
      'plan-import:prj_b:plan:agent-delegation',
    ])
    expect(mocks.repositoryFindPlanBySourceRef.mock.calls[1]![1]).toBe('prj_b')
    expect(
      mocks.phaseServiceCreateScopedDecision.mock.calls
        .slice(decisionRefsA.length)
        .map((c) => c[2].sourceRef)
    ).toEqual([
      'decision:prj_b:agent-delegation/D01',
      'decision:prj_b:agent-delegation/D02',
    ])
    expect(
      mocks.executionServiceCreateExecution.mock.calls
        .slice(execRefsA.length)
        .map((c) => c[2].sourceRef)
    ).toEqual([
      'report:prj_b:agent-delegation/reports/01a-child-task-report.md#1',
    ])
    // Decision and Execution lookups are by Plan and Run of the importing Project only.
    for (const call of mocks.repositoryFindPlanDecisionBySourceRef.mock.calls)
      expect(call[1]).toBe('plan_1')
  })

  describe('imported Decisions and the human approval policy', () => {
    const importedStatuses = () =>
      mocks.phaseServiceCreateScopedDecision.mock.calls.map(
        (call) => call[2].status
      )

    it('keeps imported Decisions accepted for a verified person', async () => {
      mockFresh()
      mocks.retrieveDecisionApproval.mockResolvedValue('human')
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
        verifiedPersonId: 'usr_1',
      })
      expect(result.error).toBeNull()
      expect(importedStatuses()).toEqual(['accepted', 'accepted'])
      expect(mocks.phaseServiceCreateScopedDecision.mock.calls[0]?.[3]).toEqual(
        { verifiedPersonId: 'usr_1' }
      )
    })

    it('leaves them proposed when the caller is not a verified person (fails closed, also when the value is missing)', async () => {
      for (const verifiedPersonId of [null, undefined]) {
        mockFresh()
        mocks.phaseServiceCreateScopedDecision.mockClear()
        mocks.retrieveDecisionApproval.mockResolvedValue('human')
        const result = await importPlanningFolder(orgId, projectId, {
          folder: 'test-folder',
          files: minimalFiles,
          verifiedPersonId,
        })
        expect(result.error).toBeNull()
        expect(importedStatuses()).toEqual(['proposed', 'proposed'])
      }
    })

    it('leaves them proposed even when the project policy permits agents', async () => {
      mockFresh()
      mocks.retrieveDecisionApproval.mockResolvedValue('agent')
      await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
      })
      expect(importedStatuses()).toEqual(['proposed', 'proposed'])
    })

    it('records pending supersede link without superseding or 422 when a non-person imports a supersede chain under human policy', async () => {
      const filesWithSupersededD01 = minimalFiles.map((file) =>
        file.path === 'decisions/D01-storage.md'
          ? {
              ...file,
              content:
                '---\nstatus: superseded\n---\n# D01: Storage\n\n## Decision\nUse PostgreSQL.',
            }
          : file
      )

      // 1. Fresh import by non-person (D01 status: superseded & accepted -> both downgraded to proposed).
      for (const files of [minimalFiles, filesWithSupersededD01]) {
        for (const verifiedPersonId of [null, undefined]) {
          mockFresh()
          mocks.phaseServiceCreateScopedDecision.mockClear()
          mocks.planServiceUpdateDecision.mockClear()
          mocks.retrieveDecisionApproval.mockResolvedValue('human')
          const createdStatuses = new Map<string, string>()
          mocks.phaseServiceCreateScopedDecision.mockImplementation(
            async (
              _o: string,
              _s: unknown,
              body: { sourceRef: string; status?: string }
            ) => {
              const sourceNumber = Number(body.sourceRef.split('/D').at(-1))
              const id = `dec_${sourceNumber}`
              createdStatuses.set(id, body.status ?? 'proposed')
              return ok({ id, number: sourceNumber + 40 })
            }
          )
          mocks.repositoryRetrieveDecision.mockImplementation(
            async (_t: string, id: string) => ({
              id,
              status: createdStatuses.get(id) ?? 'proposed',
              supersededById: null,
            })
          )
          // Enforce real updateDecision transition rule: proposed -> superseded is 422.
          mocks.planServiceUpdateDecision.mockImplementation(
            async (
              _o: string,
              id: string,
              body: { status?: string; supersededById?: string | null }
            ) => {
              const currentStatus = createdStatuses.get(id) ?? 'proposed'
              if (
                body.status === 'superseded' &&
                currentStatus !== 'accepted'
              ) {
                return failure('projects/decision-transition-invalid')
              }
              return ok({ id, status: body.status ?? currentStatus, ...body })
            }
          )

          const result = await importPlanningFolder(orgId, projectId, {
            folder: 'test-folder',
            files,
            verifiedPersonId,
          })

          expect(result.error).toBeNull()
          expect(importedStatuses()).toEqual(['proposed', 'proposed'])
          expect(mocks.planServiceUpdateDecision).toHaveBeenCalledWith(
            orgId,
            'dec_1',
            { supersededById: 'dec_2' }
          )
          expect(mocks.planServiceUpdateDecision).not.toHaveBeenCalledWith(
            orgId,
            'dec_1',
            expect.objectContaining({ status: 'superseded' })
          )
        }
      }

      // 2. Non-person caller under human policy never supersedes even an already-accepted target.
      setDefaults()
      mockFresh()
      mocks.retrieveDecisionApproval.mockResolvedValue('human')
      mocks.repositoryRetrieveDecision.mockResolvedValue({
        id: 'dec_1',
        status: 'accepted',
        supersededById: null,
      })
      const existingAcceptedRes = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
        verifiedPersonId: null,
      })
      expect(existingAcceptedRes.error).toBeNull()
      expect(mocks.planServiceUpdateDecision).toHaveBeenCalledWith(
        orgId,
        'dec_1',
        { supersededById: 'dec_2' }
      )
      expect(mocks.planServiceUpdateDecision).not.toHaveBeenCalledWith(
        orgId,
        'dec_1',
        expect.objectContaining({ status: 'superseded' })
      )

      // 3. Verified person under human policy still accepts and supersedes normally.
      setDefaults()
      mockFresh()
      mocks.retrieveDecisionApproval.mockResolvedValue('human')
      mocks.repositoryRetrieveDecision.mockResolvedValue({
        id: 'dec_1',
        status: 'accepted',
        supersededById: null,
      })
      const personRes = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: filesWithSupersededD01,
        verifiedPersonId: 'usr_1',
      })
      expect(personRes.error).toBeNull()
      expect(mocks.planServiceUpdateDecision).toHaveBeenCalledWith(
        orgId,
        'dec_1',
        { status: 'superseded', supersededById: 'dec_2' },
        { verifiedPersonId: 'usr_1' }
      )
    })
  })

  it('7. a Project outside the organization is refused before any lookup', async () => {
    mocks.repositoryRetrieveProjectInTenant.mockResolvedValue(null)
    const result = await importPlanningFolder(orgId, 'prj_other', {
      folder: 'test-folder',
      files: minimalFiles,
      dryRun: true,
    })
    expect(result.error?.code).toBe('projects/project-not-found')
    expect(mocks.repositoryFindPlanBySourceRef).not.toHaveBeenCalled()
    expect(mocks.repositoryRetrieveProjectRunBySourceRef).not.toHaveBeenCalled()
  })

  it('8. an Issue of another Project is refused', async () => {
    mocks.issuesRetrieve.mockResolvedValue(
      ok({ id: 'iss_9', projectId: 'prj_elsewhere' })
    )
    mocks.plansCreate.mockResolvedValue(ok({ id: 'plan_1' }))
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
      issue: 'iss_9',
    })
    expect(result.error?.code).toBe('projects/plan-import-invalid')
    expect(mocks.deliveryCreateRun).not.toHaveBeenCalled()
  })

  describe('write and read errors are returned, not swallowed', () => {
    const base = async () => {
      await importThenMockStored()
    }

    it('plan retrieve', async () => {
      await base()
      mocks.plansRetrieve.mockResolvedValue(failure('projects/plan-not-found'))
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
      })
      expect(result.error?.code).toBe('projects/plan-not-found')
      expect(mocks.plansUpdate).not.toHaveBeenCalled()
    })

    it('phase and Brief listings', async () => {
      await base()
      mocks.planPhasesListPhases.mockResolvedValue(
        failure('projects/plan-not-found')
      )
      expect(
        (
          await importPlanningFolder(orgId, projectId, {
            folder: 'test-folder',
            files: minimalFiles,
          })
        ).error?.code
      ).toBe('projects/plan-not-found')
      mocks.planPhasesListPhases.mockResolvedValue(
        ok([
          { id: 'phase_1', number: 1 },
          { id: 'phase_2', number: 2 },
        ])
      )
      mocks.planServiceListBriefs.mockResolvedValue(
        failure('projects/run-not-found')
      )
      expect(
        (
          await importPlanningFolder(orgId, projectId, {
            folder: 'test-folder',
            files: minimalFiles,
          })
        ).error?.code
      ).toBe('projects/run-not-found')
    })

    it('dependency, supersede and Execution status writes', async () => {
      const files = [
        ...minimalFiles,
        {
          path: 'briefs/03-phase-three.md',
          content:
            '---\ndependsOn: [01-phase-one]\n---\n# Phase 03: Phase Three\n\nBody.',
        },
      ]
      mockFresh()
      mocks.planServiceCreateDependency.mockResolvedValue(
        failure('projects/run-dependency-cycle')
      )
      const dependency = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files,
      })
      expect(dependency.error?.code).toBe('projects/run-dependency-cycle')
      expect(mocks.planServiceCreateDependency).toHaveBeenCalledWith(
        orgId,
        'run_1',
        {
          fromType: 'brief',
          fromId: 'brief_03-phase-three',
          toType: 'brief',
          toId: 'brief_01-phase-one',
        }
      )

      setDefaults()
      mockFresh()
      mocks.repositoryRetrieveDecision.mockResolvedValue({
        id: 'dec_1',
        supersededById: null,
      })
      mocks.planServiceUpdateDecision.mockResolvedValue(
        failure('projects/decision-immutable')
      )
      expect(
        (
          await importPlanningFolder(orgId, projectId, {
            folder: 'test-folder',
            files: minimalFiles,
          })
        ).error?.code
      ).toBe('projects/decision-immutable')

      setDefaults()
      mockFresh()
      mocks.executionServiceSubmitExecutionReport.mockResolvedValue(
        failure('projects/execution-immutable')
      )
      expect(
        (
          await importPlanningFolder(orgId, projectId, {
            folder: 'test-folder',
            files: minimalFiles,
          })
        ).error?.code
      ).toBe('projects/execution-immutable')
    })
  })

  it('9. an unknown parent is reported as a problem and an existing parent is kept', async () => {
    const files = [
      { path: 'plan.md', content: '# Plan\n\nBody' },
      {
        path: 'briefs/01-phase-one.md',
        content: '# Phase 01: Phase One\n\nBody',
      },
      {
        path: 'briefs/01a-child.md',
        content: '---\nparent: 99-missing\n---\n# Child\n\nBody',
      },
    ]
    await importThenMockStored('test-folder', files)
    const stored = (await mocks.planServiceListBriefs()).data as Array<{
      key: string
      parentBriefId: string | null
    }>
    stored.find((b) => b.key === '01a-child')!.parentBriefId =
      'brief_01-phase-one'
    mocks.planServiceListBriefs.mockResolvedValue(ok(stored))
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files,
    })
    expect(result.data?.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'briefs/01a-child.md',
          message: expect.stringContaining('99-missing'),
        }),
      ])
    )
    expect(mocks.planServiceUpdateBrief).not.toHaveBeenCalled()
  })

  it('10. a changed scope, size or parent on an unchanged body counts as a change', async () => {
    await importThenMockStored()
    const stored = (await mocks.planServiceListBriefs()).data as Array<{
      key: string
      size: string | null
    }>
    stored.find((b) => b.key === '01a-child-task')!.size = 'large'
    mocks.planServiceListBriefs.mockResolvedValue(ok(stored))
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
    })
    expect(
      result.data?.items.find((i) => i.path === 'briefs/01a-child-task.md')
    ).toMatchObject({ action: 'updated', id: 'brief_01a-child-task' })
    expect(mocks.planServiceUpdateBrief).toHaveBeenCalledWith(
      orgId,
      'brief_01a-child-task',
      expect.objectContaining({ size: 'small' }),
      { isIndex: false }
    )
  })

  it('11. editing the Plan in 876 and then re-importing with lastImportedAt gives a plan conflict', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      updatedAt: 2000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: { body: 'Changed plan body in 876.', currentRevisionId: 'rev_2' },
      })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_1',
    })
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [{ path: 'plan.md', content: '# Plan\n\nOriginal file body.' }],
      lastImportedAt: 1500,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.find((i) => i.kind === 'plan')).toEqual({
      path: 'plan.md',
      kind: 'plan',
      action: 'conflict',
      id: 'plan_1',
      reason: 'Edited in 876 since the last import.',
    })
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
  })

  describe('PROJ-211: only content edits in 876 count as remote edits', () => {
    function existingPlan(body: string) {
      mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
        id: 'plan_1',
        // A status change in 876 moved updatedAt past the last import.
        updatedAt: 2000n,
      })
      mocks.plansRetrieve.mockResolvedValue(
        ok({ page: { body, currentRevisionId: 'rev_2' } })
      )
      mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
        id: 'run_1',
        issueId: 'iss_1',
      })
      mocks.planPhasesListPhases.mockResolvedValue(ok([]))
      mocks.planServiceListBriefs.mockResolvedValue(ok([]))
    }

    it('updates plan.md when 876 content still matches the base the manifest recorded', async () => {
      existingPlan('# Plan\n\nOld body.')
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: [
          {
            path: 'plan.md',
            content: '# Plan\n\nNew body.',
            base: { title: 'Plan', body: '# Plan\n\nOld body.' },
          },
        ],
        lastImportedAt: 1500,
      })
      expect(result.error).toBeNull()
      expect(result.data?.items.find((i) => i.kind === 'plan')?.action).toBe(
        'updated'
      )
      expect(mocks.plansUpdate).toHaveBeenCalledWith(
        orgId,
        projectId,
        'plan_1',
        expect.objectContaining({ body: '# Plan\n\nNew body.' })
      )
      expect(result.data?.sync?.['plan.md']).toEqual({
        base: { title: 'Plan', body: '# Plan\n\nNew body.' },
      })
    })

    it('falls back to the plan revision current at the last import when the manifest has no base', async () => {
      existingPlan('# Plan\n\nOld body.')
      mocks.planImportRevisionAt.mockResolvedValue({
        title: 'Plan',
        bodyMarkdown: '# Plan\n\nOld body.',
      })
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: [{ path: 'plan.md', content: '# Plan\n\nNew body.' }],
        lastImportedAt: 1500,
      })
      expect(result.error).toBeNull()
      expect(mocks.planImportRevisionAt).toHaveBeenCalledWith(
        tenantId,
        'plan_1',
        1500
      )
      expect(result.data?.items.find((i) => i.kind === 'plan')?.action).toBe(
        'updated'
      )
      expect(mocks.plansUpdate).toHaveBeenCalled()
    })

    it('returns an 876 content edit for the repo instead of a conflict when plan.md is unchanged', async () => {
      existingPlan('# Plan\n\nEdited in 876.')
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: [
          {
            path: 'plan.md',
            content: '# Plan\n\nOld body.',
            base: { title: 'Plan', body: '# Plan\n\nOld body.' },
          },
        ],
        lastImportedAt: 1500,
      })
      expect(result.error).toBeNull()
      expect(
        result.data?.items.find((i) => i.kind === 'plan')?.action
      ).not.toBe('conflict')
      expect(mocks.plansUpdate).not.toHaveBeenCalled()
      expect(result.data?.sync?.['plan.md']?.repo).toEqual({
        title: 'Plan',
        body: '# Plan\n\nEdited in 876.',
      })
    })

    it('shows a diff for a real conflict and resolves it with prefer', async () => {
      existingPlan('# Plan\n\nEdited in 876.')
      const files = [
        {
          path: 'plan.md',
          content: '# Plan\n\nEdited in the repo.',
          base: { title: 'Plan', body: '# Plan\n\nOld body.' },
        },
      ]
      const conflict = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files,
        lastImportedAt: 1500,
      })
      expect(conflict.data?.items.find((i) => i.kind === 'plan')?.action).toBe(
        'conflict'
      )
      expect(conflict.data?.sync?.['plan.md']?.diff).toContain(
        '+Edited in 876.'
      )
      expect(mocks.plansUpdate).not.toHaveBeenCalled()

      const preferred = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files,
        lastImportedAt: 1500,
        prefer: 'repo',
      })
      expect(preferred.data?.items.find((i) => i.kind === 'plan')?.action).toBe(
        'updated'
      )
      expect(mocks.plansUpdate).toHaveBeenCalledWith(
        orgId,
        projectId,
        'plan_1',
        expect.objectContaining({ body: '# Plan\n\nEdited in the repo.' })
      )
    })

    it('updates a Brief whose 876 content matches its base', async () => {
      existingPlan('# Plan\n\nBody')
      const brief = {
        id: 'brief_1',
        key: '01-phase-one',
        title: 'Phase 01: Phase One',
        bodyMarkdown: 'Old body',
        size: null,
        parentBriefId: null,
        parentSections: [],
        scopePaths: [],
        forbiddenPaths: [],
      }
      mocks.planPhasesListPhases.mockResolvedValue(
        ok([{ id: 'phase_1', number: 1 }])
      )
      mocks.planServiceListBriefs.mockResolvedValue(ok([brief]))
      mocks.planServiceUpdateBrief.mockResolvedValue(
        ok({ id: 'brief_1', currentRevision: 2 })
      )
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: [
          { path: 'plan.md', content: '# Plan\n\nBody' },
          {
            path: 'briefs/01-phase-one.md',
            content: '# Phase 01: Phase One\n\nNew body',
            base: {
              title: brief.title,
              body: 'Old body',
              size: null,
              parent: null,
              parentSections: [],
              scopePaths: [],
              forbiddenPaths: [],
            },
          },
        ],
        lastImportedAt: 1500,
      })
      expect(result.error).toBeNull()
      expect(result.data?.items.find((i) => i.kind === 'brief')?.action).toBe(
        'updated'
      )
    })
  })

  it('12. a Brief with an Execution and a changed file creates a new revision instead of a conflict', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({ page: { body: '# Plan\n\nBody', currentRevisionId: 'rev_1' } })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_1',
    })
    mocks.planPhasesListPhases.mockResolvedValue(
      ok([{ id: 'phase_1', number: 1 }])
    )
    mocks.planServiceListBriefs.mockResolvedValue(
      ok([
        {
          id: 'brief_1',
          key: '01-phase-one',
          title: 'Phase 01: Phase One',
          bodyMarkdown: 'Old 876 body',
          size: null,
          parentBriefId: null,
          parentSections: [],
          scopePaths: [],
          forbiddenPaths: [],
        },
      ])
    )
    mocks.planServiceUpdateBrief.mockResolvedValue(
      ok({ id: 'brief_1', currentRevision: 2 })
    )
    mocks.repositoryCountBriefExecutions.mockResolvedValue(1)

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        { path: 'plan.md', content: '# Plan\n\nBody' },
        {
          path: 'briefs/01-phase-one.md',
          content: '# Phase 01: Phase One\n\nNew file body',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.find((i) => i.kind === 'brief')).toEqual({
      path: 'briefs/01-phase-one.md',
      kind: 'brief',
      action: 'updated',
      id: 'brief_1',
    })
    expect(mocks.planServiceUpdateBrief).toHaveBeenCalledWith(
      orgId,
      'brief_1',
      expect.objectContaining({
        bodyMarkdown: '# Phase 01: Phase One\n\nNew file body',
        revisionNote: 'Imported from planning folder.',
      }),
      expect.anything()
    )
  })

  it('13. dryRun on an empty project writes nothing and predicts created for each item', async () => {
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: minimalFiles,
      dryRun: true,
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      planId: null,
      runId: null,
      issueId: null,
    })
    for (const write of [
      mocks.plansCreate,
      mocks.issuesCreate,
      mocks.deliveryCreateRun,
      mocks.planPhasesCreatePhase,
      mocks.planServiceCreateBrief,
      mocks.phaseServiceCreateScopedDecision,
      mocks.executionServiceCreateExecution,
      mocks.reportServiceCreateExecutionReport,
    ])
      expect(write).not.toHaveBeenCalled()

    const kinds = (result.data?.items ?? []).reduce<Record<string, number>>(
      (counts, item) => {
        if (item.action === 'created')
          counts[item.kind] = (counts[item.kind] ?? 0) + 1
        return counts
      },
      {}
    )
    expect(kinds).toEqual({
      plan: 1,
      issue: 1,
      phase: 2,
      brief: 3,
      decision: 2,
      execution: 1,
      report: 1,
    })
    for (const item of result.data?.items ?? []) {
      if (item.action === 'created') expect(item.id).toBeNull()
    }
  })

  it('14. missing plan.md gives projects/plan-import-invalid', async () => {
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'test-folder',
      files: [
        {
          path: 'briefs/01-phase-one.md',
          content: '# Phase 01: Phase One\n\nBody',
        },
      ],
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/plan-import-invalid')
    expect(result.error?.message).toContain('plan.md is missing.')
    expect(result.error?.httpStatus).toBe(422)
  })

  it('15. passes planRevisionId of the just-written plan to deliveryService.createRun', async () => {
    mocks.plansCreate.mockResolvedValue(
      ok({ id: 'plan_new', page: { currentRevisionId: 'prv_initial_1' } })
    )
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'fresh-plan',
      files: [{ path: 'plan.md', content: '# Fresh Plan\n\nBody.' }],
      createdByUserId: 'usr_importer',
    })

    expect(result.error).toBeNull()
    expect(mocks.deliveryCreateRun).toHaveBeenCalledWith(
      orgId,
      'iss_1',
      expect.objectContaining({
        planId: 'plan_new',
        planRevisionId: 'prv_initial_1',
        createdByUserId: 'usr_importer',
        sourceRef: 'plan-import:prj_test:plan:fresh-plan',
      })
    )
    expect(mocks.deliveryUpdateRun).not.toHaveBeenCalled()
  })

  it('16. attaches plan and revision to an existing active planless Run instead of creating a second Run', async () => {
    mocks.issuesRetrieve.mockResolvedValue(ok({ id: 'iss_orch', projectId }))
    mocks.plansCreate.mockResolvedValue(
      ok({ id: 'plan_orch', page: { currentRevisionId: 'prv_orch_1' } })
    )
    mocks.repositoryListRunsByIssue.mockResolvedValue([
      {
        id: 'imprun_old_done',
        status: 'completed',
        planId: 'plan_earlier',
        issueId: 'iss_orch',
      },
      {
        id: 'imprun_orch_active',
        status: 'implementing',
        planId: null,
        issueId: 'iss_orch',
      },
    ])
    mocks.deliveryUpdateRun.mockResolvedValue(ok({ id: 'imprun_orch_active' }))
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'orch-plan',
      issue: 'PROJ-250',
      files: [{ path: 'plan.md', content: '# Orch Plan\n\nBody.' }],
    })

    expect(result.error).toBeNull()
    expect(result.data?.runId).toBe('imprun_orch_active')
    expect(mocks.deliveryCreateRun).not.toHaveBeenCalled()
    expect(mocks.deliveryUpdateRun).toHaveBeenCalledWith(
      orgId,
      'imprun_orch_active',
      {
        planId: 'plan_orch',
        planRevisionId: 'prv_orch_1',
        expectedCurrentRevisionId: null,
      }
    )
  })

  it('17. refuses plan.import with plan/completed when the Plan belongs to a completed Run', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_done',
      status: 'active',
      updatedAt: 1000n,
    })
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue({
      id: 'imprun_done',
      status: 'completed',
    })

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'completed-plan',
      files: [
        { path: 'plan.md', content: '# Completed Plan\n\nAttempt edit.' },
      ],
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('plan/completed')
    expect(result.error?.message).toBe(
      'This plan belongs to a completed run and cannot change. Write a new plan in a new folder and link it with the plan.supersede workflow.'
    )
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
    expect(mocks.deliveryCreateRun).not.toHaveBeenCalled()
  })

  it('17b. hands a Plan to a new Run when the completed Run only planned', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_done',
      status: 'draft',
      updatedAt: 1000n,
    })
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue({
      id: 'imprun_done',
      status: 'completed',
    })
    mocks.repositoryRetrieveRun.mockResolvedValue({
      id: 'imprun_done',
      status: 'completed',
      issueId: 'iss_1',
      planId: 'plan_done',
    })
    mocks.repositoryRunDeliveredWork.mockResolvedValue(false)
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.plansRetrieve.mockResolvedValue(
      ok({ page: { body: '# Plan\n\nBody', currentRevisionId: 'rev_1' } })
    )

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'planned-only',
      files: [{ path: 'plan.md', content: '# Planned Only\n\nBody.' }],
      dryRun: true,
    })

    expect(result.error).toBeNull()
  })

  it('17c. keeps the Plan locked when the completed Run delivered work', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_done',
      status: 'draft',
      updatedAt: 1000n,
    })
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue({
      id: 'imprun_done',
      status: 'completed',
    })
    mocks.repositoryRetrieveRun.mockResolvedValue({
      id: 'imprun_done',
      status: 'completed',
      issueId: 'iss_1',
      planId: 'plan_done',
    })
    mocks.repositoryRunDeliveredWork.mockResolvedValue(true)

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'delivered',
      files: [{ path: 'plan.md', content: '# Delivered\n\nBody.' }],
    })

    expect(result.error?.code).toBe('plan/completed')
    expect(mocks.repositoryReleasePlan).not.toHaveBeenCalled()
  })

  it('17d. unpins the planning Run before writing, when the next Run adopted the Plan (PROJ-870)', async () => {
    const planningRun = {
      id: 'imprun_done',
      status: 'completed',
      issueId: 'iss_1',
      planId: 'plan_done',
    }
    const nextRun = {
      id: 'imprun_next',
      status: 'implementing',
      issueId: 'iss_1',
      planId: 'plan_done',
      planRevisionId: 'rev_1',
    }
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_done',
      status: 'draft',
      updatedAt: 1000n,
    })
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue(planningRun)
    mocks.repositoryFindRunByPlan.mockResolvedValue(nextRun)
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue(planningRun)
    mocks.repositoryRetrieveRun.mockResolvedValue(planningRun)
    mocks.repositoryRunDeliveredWork.mockResolvedValue(false)
    mocks.repositoryListRunsByIssue.mockResolvedValue([nextRun])
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.plansRetrieve.mockResolvedValue(
      ok({ page: { body: 'Old body', currentRevisionId: 'rev_1' } })
    )
    // The Plan repository refuses every write while a completed Run pins it.
    mocks.plansUpdate.mockImplementation(async () =>
      mocks.repositoryReleasePlan.mock.calls.length
        ? ok({ page: { currentRevisionId: 'rev_2' } })
        : { data: null, error: { code: 'plan/completed' } }
    )
    mocks.deliveryUpdateRun.mockResolvedValue(ok(nextRun))

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'planned-then-adopted',
      files: [{ path: 'plan.md', content: '# Adopted plan\n\nNew body.' }],
    })

    expect(result.error).toBeNull()
    expect(mocks.deliveryUpdateRun).toHaveBeenCalledWith(
      orgId,
      'imprun_next',
      expect.objectContaining({ planRevisionId: 'rev_2' })
    )
  })

  it('18. returns plan/completed BEFORE plan or document writes when only the runSourceRef match is completed', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_active_row',
      status: 'active',
      updatedAt: 1000n,
    })
    mocks.repositoryFindCompletedRunForPlan.mockResolvedValue(null)
    mocks.repositoryFindRunByPlan.mockResolvedValue(null)
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'imprun_done_by_ref',
      status: 'completed',
      issueId: 'iss_1',
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({ page: { body: '# Old body', currentRevisionId: 'rev_1' } })
    )

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'completed-by-ref',
      files: [
        { path: 'plan.md', content: '# Mutated body\n\nShould never write.' },
        { path: 'runbook.md', content: '# Mutated runbook' },
      ],
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('plan/completed')
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
    expect(mocks.documentCreate).not.toHaveBeenCalled()
    expect(mocks.documentUpdate).not.toHaveBeenCalled()
  })

  it('19. re-pins an active pinned Run to the new planRevisionId on re-import when plan.md changed', async () => {
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      status: 'active',
      currentRevisionId: 'rev_1',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({ page: { body: '# Old Plan', currentRevisionId: 'rev_1' } })
    )
    mocks.plansUpdate.mockResolvedValue(
      ok({ id: 'plan_1', page: { currentRevisionId: 'rev_2' } })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'imprun_active_1',
      issueId: 'iss_1',
      status: 'implementing',
      planId: 'plan_1',
      planRevisionId: 'rev_1',
    })
    mocks.deliveryUpdateRun.mockResolvedValue(ok({ id: 'imprun_active_1' }))
    mocks.planPhasesListPhases.mockResolvedValue(ok([]))
    mocks.planServiceListBriefs.mockResolvedValue(ok([]))

    const updated = await importPlanningFolder(orgId, projectId, {
      folder: 'repin-plan',
      files: [{ path: 'plan.md', content: '# Revised Plan\n\nNew content.' }],
    })

    expect(updated.error).toBeNull()
    expect(updated.data?.runId).toBe('imprun_active_1')
    expect(mocks.deliveryUpdateRun).toHaveBeenCalledWith(
      orgId,
      'imprun_active_1',
      {
        planId: 'plan_1',
        planRevisionId: 'rev_2',
        expectedCurrentRevisionId: 'rev_1',
        planAdoptionReason: 'Re-imported planning folder.',
      }
    )

    // When planRevisionId is already current, updateRun is NOT called
    mocks.deliveryUpdateRun.mockClear()
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: {
          body: '# Revised Plan\n\nNew content.',
          currentRevisionId: 'rev_2',
        },
      })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'imprun_active_1',
      issueId: 'iss_1',
      status: 'implementing',
      planId: 'plan_1',
      planRevisionId: 'rev_2',
    })

    const unchanged = await importPlanningFolder(orgId, projectId, {
      folder: 'repin-plan',
      files: [{ path: 'plan.md', content: '# Revised Plan\n\nNew content.' }],
    })

    expect(unchanged.error).toBeNull()
    expect(mocks.deliveryUpdateRun).not.toHaveBeenCalled()

    // Also covers existingPinnedRun discovered via listRunsByIssue when sourceRef/findRunByPlan miss
    mocks.deliveryUpdateRun.mockClear()
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue(null)
    mocks.repositoryFindRunByPlan.mockResolvedValue(null)
    mocks.issuesRetrieve.mockResolvedValue(ok({ id: 'iss_1', projectId }))
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: {
          body: '# Revised Plan\n\nNew content.',
          currentRevisionId: 'rev_2',
        },
      })
    )
    mocks.plansUpdate.mockResolvedValue(
      ok({ id: 'plan_1', page: { currentRevisionId: 'rev_3' } })
    )
    mocks.repositoryListRunsByIssue.mockResolvedValue([
      {
        id: 'imprun_pinned_issue',
        issueId: 'iss_1',
        status: 'implementing',
        planId: 'plan_1',
        planRevisionId: 'rev_2',
      },
    ])

    const repinnedViaIssue = await importPlanningFolder(orgId, projectId, {
      folder: 'repin-plan',
      issue: 'PROJ-1',
      files: [
        { path: 'plan.md', content: '# Revised Plan v3\n\nMore updates.' },
      ],
    })

    expect(repinnedViaIssue.error).toBeNull()
    expect(repinnedViaIssue.data?.runId).toBe('imprun_pinned_issue')
    expect(mocks.deliveryUpdateRun).toHaveBeenCalledWith(
      orgId,
      'imprun_pinned_issue',
      {
        planId: 'plan_1',
        planRevisionId: 'rev_3',
        expectedCurrentRevisionId: 'rev_2',
        planAdoptionReason: 'Re-imported planning folder.',
      }
    )
  })

  it.each([true, false])(
    'rejects another Issue before writes (dryRun=%s)',
    async (dryRun) => {
      await importThenMockStored()
      mocks.issuesRetrieve.mockResolvedValue(ok({ id: 'iss_2', projectId }))
      const result = await importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files: minimalFiles,
        issue: 'PROJ-1207',
        dryRun,
      })
      expect(result.error?.code).toBe('projects/plan-import-invalid')
      expect(result.error?.message).toMatch(/plan_1.*iss_1.*run_1.*folder/i)
      expect(mocks.plansUpdate).not.toHaveBeenCalled()
      expect(mocks.planServiceCreateBrief).not.toHaveBeenCalled()
    }
  )

  it('previews the cleaned Brief text that the service validates', async () => {
    mockFresh()
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'preview',
      files: [
        { path: 'plan.md', content: '# Account settings' },
        {
          path: 'briefs/01-settings.md',
          content:
            '# Account names\n\nIssue: PROJ-1 · Owner: Team · Report: reports/01.md\n\n## Objective\n\nShow account names.',
        },
      ],
      dryRun: true,
    })
    expect(result.error?.details).toMatchObject({
      violations: [
        expect.objectContaining({
          path: 'briefs/01-settings.md',
          field: 'description',
          severity: 'error',
        }),
      ],
    })
  })

  it('mirrors the same Phase into successive Runs without reusing a Step reference', async () => {
    mockFresh()
    const phase = { id: 'phase_1', number: 1, title: 'Account settings' }
    for (const runId of ['planning', 'implementation']) {
      const result = await mirrorPlanPhasesToRunSteps(orgId, runId, [phase])
      expect(result.error).toBeNull()
    }
    const refs = mocks.planServiceCreateStep.mock.calls.map(
      (call) => call[2].sourceRef
    )
    expect(refs).toEqual(['planning:phase_1', 'implementation:phase_1'])
  })

  it('20. N06: refuses import before any plan, document, or run writes when expectRunId or expectPlanId mismatches', async () => {
    // 1. existingRunBySourceRef belongs to a different active Run -> error before any writes
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_B',
      status: 'active',
      currentRevisionId: 'rev_b1',
      updatedAt: 1000n,
    })
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'imprun_B',
      issueId: 'iss_2',
      status: 'implementing',
      planId: 'plan_B',
      planRevisionId: 'rev_b1',
    })

    const wrongRun = await importPlanningFolder(orgId, projectId, {
      folder: 'plan-b',
      files: [
        { path: 'plan.md', content: '# Plan B\n\nMutated body.' },
        { path: 'runbook.md', content: '# Mutated runbook' },
      ],
      expectRunId: 'imprun_A',
    })

    expect(wrongRun.data).toBeNull()
    expect(wrongRun.error?.code).toBe('projects/plan-import-invalid')
    expect(wrongRun.error?.message).toContain('imprun_B')
    expect(wrongRun.error?.message).toContain('imprun_A')
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
    expect(mocks.documentCreate).not.toHaveBeenCalled()
    expect(mocks.documentUpdate).not.toHaveBeenCalled()
    expect(mocks.deliveryUpdateRun).not.toHaveBeenCalled()

    // 2. expectPlanId mismatches existingPlan -> error before any writes
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue(null)
    mocks.repositoryFindRunByPlan.mockResolvedValue(null)

    const wrongPlan = await importPlanningFolder(orgId, projectId, {
      folder: 'plan-b',
      files: [
        { path: 'plan.md', content: '# Plan B\n\nMutated body.' },
        { path: 'runbook.md', content: '# Mutated runbook' },
      ],
      expectRunId: 'imprun_A',
      expectPlanId: 'plan_A',
    })

    expect(wrongPlan.data).toBeNull()
    expect(wrongPlan.error?.code).toBe('projects/plan-import-invalid')
    expect(wrongPlan.error?.message).toContain(
      "plan folder belongs to plan plan_B, not the Run's plan"
    )
    expect(mocks.plansUpdate).not.toHaveBeenCalled()
    expect(mocks.documentCreate).not.toHaveBeenCalled()
    expect(mocks.documentUpdate).not.toHaveBeenCalled()
    expect(mocks.deliveryUpdateRun).not.toHaveBeenCalled()
  })

  it('21. D04: links existing Issue from plan title, creates and attaches Goal, writes associations, mirrors Steps, and is idempotent on re-import', async () => {
    mockFresh()
    mocks.issuesRetrieve.mockResolvedValue(
      ok({
        id: 'iss_276',
        identifier: 'PROJ-276',
        projectId,
        goalId: null,
      })
    )
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.workStructureCreateGoal.mockResolvedValue(
      ok({
        id: 'ms_db_foundations',
        key: 'database-foundations',
        name: 'Database Foundations',
      })
    )

    const folderFiles = [
      {
        path: 'plan.md',
        content:
          '# Database foundations (PROJ-276)\n\nGoal: Database Foundations\n\nBody.',
      },
      {
        path: 'briefs/01-schema.md',
        content: '# Phase 01: Schema\n\nSchema details.',
      },
      {
        path: 'briefs/01a-tables.md',
        content: '---\nsize: small\n---\n# Tables\n\nTable details.',
      },
      {
        path: 'briefs/02-indexes.md',
        content: '# Phase 02: Indexes\n\nIndex details.',
      },
    ]

    const first = await importPlanningFolder(orgId, projectId, {
      folder: 'database-foundations',
      files: folderFiles,
    })

    expect(first.error).toBeNull()
    expect(first.data).toMatchObject({
      planId: 'plan_1',
      runId: 'run_1',
      issueId: 'iss_276',
      goalId: 'ms_db_foundations',
    })
    // Existing Issue linked, no duplicate created
    expect(mocks.issuesRetrieve).toHaveBeenCalledWith(orgId, 'PROJ-276')
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
    // Goal created with kebab key and attached to Issue
    expect(mocks.workStructureCreateGoal).toHaveBeenCalledWith(orgId, {
      projectId,
      key: 'database-foundations',
      name: 'Database Foundations',
    })
    expect(mocks.issuesUpdate).toHaveBeenCalledWith(orgId, 'iss_276', {
      goalId: 'ms_db_foundations',
    })
    // Plan associations written: goal primary_plan, issue plans, run plans
    expect(mocks.plansLinksUpdate).toHaveBeenCalledWith(
      orgId,
      projectId,
      'plan_1',
      [
        {
          targetType: 'goal',
          targetId: 'ms_db_foundations',
          relation: 'primary_plan',
        },
        { targetType: 'issue', targetId: 'iss_276', relation: 'plans' },
        { targetType: 'run', targetId: 'run_1', relation: 'plans' },
      ]
    )
    // Steps mirror phases
    expect(mocks.planServiceCreateStep).toHaveBeenCalledTimes(2)
    expect(mocks.planServiceCreateStep).toHaveBeenNthCalledWith(
      1,
      orgId,
      'run_1',
      {
        key: 'phase-1',
        title: 'Schema',
        sourceRef: 'run_1:phase_1',
        position: 1,
      }
    )
    expect(mocks.planServiceCreateStep).toHaveBeenNthCalledWith(
      2,
      orgId,
      'run_1',
      {
        key: 'phase-2',
        title: 'Indexes',
        sourceRef: 'run_1:phase_2',
        position: 2,
      }
    )
    // Briefs (phase and child) receive both phaseId and stepId
    expect(mocks.planServiceCreateBrief).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({
        key: '01-schema',
        phaseId: 'phase_1',
        stepId: 'impstp_phase-1',
      }),
      { isIndex: true }
    )
    expect(mocks.planServiceCreateBrief).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({
        key: '01a-tables',
        phaseId: 'phase_1',
        stepId: 'impstp_phase-1',
      }),
      { isIndex: false }
    )
    expect(mocks.planServiceCreateBrief).toHaveBeenCalledWith(
      orgId,
      'run_1',
      expect.objectContaining({
        key: '02-indexes',
        phaseId: 'phase_2',
        stepId: 'impstp_phase-2',
      }),
      { isIndex: false }
    )
    // Goal and Issue resolution reported in items
    expect(first.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'goal',
          action: 'created',
          id: 'ms_db_foundations',
        }),
        expect.objectContaining({
          kind: 'issue',
          action: 'updated',
          id: 'iss_276',
        }),
      ])
    )

    // Re-import is completely idempotent: no duplicate Steps, Goal, Issue, or linksUpdate
    const writtenBriefs = mocks.planServiceCreateBrief.mock.calls.map(
      (c) => c[2]
    )
    setDefaults()
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: { body: folderFiles[0]!.content, currentRevisionId: 'rev_1' },
        associations: [
          {
            targetType: 'goal',
            targetId: 'ms_db_foundations',
            relation: 'primary_plan',
          },
          { targetType: 'issue', targetId: 'iss_276', relation: 'plans' },
          { targetType: 'run', targetId: 'run_1', relation: 'plans' },
        ],
      })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_276',
    })
    mocks.workStructureListGoals.mockResolvedValue(
      ok([
        {
          id: 'ms_db_foundations',
          key: 'database-foundations',
          name: 'Database Foundations',
        },
      ])
    )
    mocks.issuesRetrieve.mockResolvedValue(
      ok({
        id: 'iss_276',
        identifier: 'PROJ-276',
        projectId,
        goalId: 'ms_db_foundations',
      })
    )
    mocks.planPhasesListPhases.mockResolvedValue(
      ok([
        { id: 'phase_1', number: 1, title: 'Schema' },
        { id: 'phase_2', number: 2, title: 'Indexes' },
      ])
    )
    mocks.planServiceListSteps.mockResolvedValue(
      ok([
        {
          id: 'impstp_phase-1',
          key: 'phase-1',
          title: 'Schema',
          sourceRef: 'phase_1',
        },
        {
          id: 'impstp_phase-2',
          key: 'phase-2',
          title: 'Indexes',
          sourceRef: 'phase_2',
        },
      ])
    )
    mocks.planServiceListBriefs.mockResolvedValue(
      ok(
        writtenBriefs.map((b) => ({
          id: `brief_${b.key}`,
          key: b.key,
          title: b.title,
          bodyMarkdown: b.bodyMarkdown,
          size: b.size ?? null,
          stepId: b.stepId ?? null,
          parentBriefId: b.parentBriefId ?? null,
          parentSections: b.parentSections ?? [],
          scopePaths: b.scopePaths ?? [],
          forbiddenPaths: b.forbiddenPaths ?? [],
        }))
      )
    )

    const second = await importPlanningFolder(orgId, projectId, {
      folder: 'database-foundations',
      files: folderFiles,
    })

    expect(second.error).toBeNull()
    expect(second.data?.goalId).toBe('ms_db_foundations')
    expect(second.data?.issueId).toBe('iss_276')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
    expect(mocks.issuesUpdate).not.toHaveBeenCalled()
    expect(mocks.plansLinksUpdate).not.toHaveBeenCalled()
    expect(mocks.planPhasesCreatePhase).not.toHaveBeenCalled()
    expect(mocks.planServiceCreateStep).not.toHaveBeenCalled()
    expect(mocks.planServiceCreateBrief).not.toHaveBeenCalled()
    expect(mocks.planServiceUpdateBrief).not.toHaveBeenCalled()
    for (const item of second.data?.items ?? []) {
      expect(item.action, `${item.kind}:${item.path}`).toBe('unchanged')
    }
  })

  const projectGoals = [
    { id: 'ms_alpha', key: 'agent-repairs', name: 'Agent and fleet repairs' },
    { id: 'ms_beta', key: 'console-standard', name: 'Console standard' },
    { id: 'ms_gamma', key: 'billing-exports', name: 'Billing exports' },
    { id: 'ms_delta', key: 'phone-layout', name: 'Phone layout' },
  ]

  const importWithGoal = (goal: string | object, dryRun = false) =>
    importPlanningFolder(orgId, projectId, {
      folder: 'goal-lookup',
      dryRun,
      files: [
        { path: 'plan.md', content: '# Goal lookup\n\nBody.' },
        { path: 'manifest.json', content: JSON.stringify({ goal }) },
      ],
    })

  it.each([
    ['ID', 'ms_beta'],
    ['key', 'console-standard'],
    ['name', 'Console standard'],
  ])('uses the Goal matched by %s', async (_by, goal) => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(ok(projectGoals))

    const result = await importWithGoal(goal)

    expect(result.error).toBeNull()
    expect(result.data?.goalId).toBe('ms_beta')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
  })

  it.each([
    ['a key', 'console-standards', 'console-standards', false],
    ['a key in a dry run', 'console-standards', 'console-standards', true],
    [
      'a name in the form of a key',
      { name: 'console-standards' },
      'console-standards',
      false,
    ],
    ['a key without a name', { key: 'Console_V2' }, 'Console_V2', false],
    ['a Goal ID', 'ms_missing', 'ms_missing', false],
  ])(
    'refuses %s that no Goal matches and writes nothing',
    async (_case, goal, value, dryRun) => {
      mockFresh()
      mocks.workStructureListGoals.mockResolvedValue(ok(projectGoals))

      const result = await importWithGoal(goal, dryRun)

      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/goal-not-found')
      expect(result.error?.message).toContain(`Goal "${value}" was not found`)
      expect(result.error?.message).toContain('plain-language name')
      expect(mocks.workStructureListGoals).toHaveBeenCalledWith(
        orgId,
        projectId
      )
      for (const write of [
        mocks.workStructureCreateGoal,
        mocks.issuesCreate,
        mocks.issuesUpdate,
        mocks.plansCreate,
        mocks.documentCreate,
        mocks.deliveryCreateRun,
      ])
        expect(write).not.toHaveBeenCalled()
    }
  )

  it('names the three closest Goals when a Goal key is not found', async () => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(
      ok([...projectGoals].reverse())
    )

    const result = await importWithGoal('console-standards')

    expect(result.error?.message).toContain(
      'console-standard (Console standard)'
    )
    const closest = result.error?.details?.closestGoals as { key: string }[]
    expect(closest).toHaveLength(3)
    expect(closest[0]).toEqual({
      key: 'console-standard',
      name: 'Console standard',
    })
  })

  it.each([
    ['without a key', 'Storage access', 'storage-access'],
    ['with a key', { key: 'storage', name: 'Storage access' }, 'storage'],
  ])(
    'creates a Goal from a plain-language name %s',
    async (_case, goal, key) => {
      mockFresh()
      mocks.workStructureListGoals.mockResolvedValue(ok(projectGoals))

      const result = await importWithGoal(goal)

      expect(result.error).toBeNull()
      expect(mocks.workStructureCreateGoal).toHaveBeenCalledWith(orgId, {
        projectId,
        key,
        name: 'Storage access',
      })
    }
  )

  it('22. D04: never moves an Issue off a different Goal and reports a warning instead; input goal overrides parsed Goal', async () => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(
      ok([
        { id: 'ms_existing', key: 'existing-goal', name: 'Existing Goal' },
        { id: 'ms_override', key: 'override-goal', name: 'Override Goal' },
      ])
    )
    mocks.issuesRetrieve.mockResolvedValue(
      ok({
        id: 'iss_50',
        identifier: 'PROJ-50',
        projectId,
        goalId: 'ms_existing',
      })
    )

    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'keep-goal',
      goal: 'override-goal',
      files: [
        {
          path: 'plan.md',
          content: '# Plan (PROJ-50)\n\nGoal: some-other-goal\n\nBody.',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.goalId).toBe('ms_override')
    expect(result.data?.issueId).toBe('iss_50')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
    expect(mocks.issuesUpdate).not.toHaveBeenCalled()
    expect(result.data?.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'plan.md',
          message: expect.stringContaining('PROJ-50'),
        }),
      ])
    )
    expect(result.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'goal',
          action: 'unchanged',
          id: 'ms_override',
        }),
        expect.objectContaining({
          kind: 'issue',
          action: 'unchanged',
          id: 'iss_50',
        }),
      ])
    )
  })

  it('23. failing Issue resolution fails the import before any Goal is created', async () => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.issuesRetrieve.mockResolvedValue(
      ok({ id: 'iss_9', projectId: 'prj_elsewhere' })
    )
    const wrongProject = await importPlanningFolder(orgId, projectId, {
      folder: 'orphan-goal',
      issue: 'iss_9',
      files: [
        {
          path: 'plan.md',
          content: '# Plan\n\nGoal: Orphan Goal\n\nBody.',
        },
      ],
    })
    expect(wrongProject.error?.code).toBe('projects/plan-import-invalid')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()

    setDefaults()
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.issuesRetrieve.mockResolvedValue(failure('projects/issue-not-found'))
    const missingIssue = await importPlanningFolder(orgId, projectId, {
      folder: 'orphan-goal-missing',
      issue: 'PROJ-999',
      files: [
        {
          path: 'plan.md',
          content: '# Plan\n\nGoal: Orphan Goal\n\nBody.',
        },
      ],
    })
    expect(missingIssue.error?.code).toBe('projects/issue-not-found')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
  })

  it('24. a title key from another Project cannot become a new Issue title and still falls through to an existing Run Issue', async () => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.issuesRetrieve.mockResolvedValue(
      ok({ id: 'iss_77', identifier: 'OTHER-77', projectId: 'prj_elsewhere' })
    )
    const freshResult = await importPlanningFolder(orgId, projectId, {
      folder: 'title-key-elsewhere',
      files: [
        {
          path: 'plan.md',
          content: '# Plan (OTHER-77)\n\nGoal: New Goal\n\nBody.',
        },
      ],
    })
    expect(freshResult.error).toMatchObject({
      code: 'projects/plan-import-invalid',
      details: {
        violations: [
          expect.objectContaining({
            path: 'plan.md',
            message:
              'TITLE_LABEL_CODE: remove "OTHER-77" — see projects/titles',
          }),
        ],
      },
    })
    expect(mocks.plansCreate).not.toHaveBeenCalled()
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
    expect(mocks.issuesCreate).not.toHaveBeenCalled()

    // With an existing Run, falls through to existingRun.issueId instead of creating a new Issue
    setDefaults()
    mockFresh()
    mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
      id: 'plan_1',
      status: 'active',
      updatedAt: 1000n,
    })
    mocks.plansRetrieve.mockResolvedValue(
      ok({
        page: {
          body: '# Plan (OTHER-77)\n\nBody.',
          currentRevisionId: 'rev_1',
        },
        associations: [],
      })
    )
    mocks.repositoryRetrieveProjectRunBySourceRef.mockResolvedValue({
      id: 'run_existing',
      issueId: 'iss_existing',
      status: 'implementing',
      planId: 'plan_1',
      planRevisionId: 'rev_1',
    })
    mocks.issuesRetrieve.mockResolvedValue(
      ok({ id: 'iss_77', identifier: 'OTHER-77', projectId: 'prj_elsewhere' })
    )
    const existingRunResult = await importPlanningFolder(orgId, projectId, {
      folder: 'title-key-elsewhere-existing',
      files: [{ path: 'plan.md', content: '# Plan (OTHER-77)\n\nBody.' }],
    })
    expect(existingRunResult.error).toBeNull()
    expect(existingRunResult.data?.issueId).toBe('iss_existing')
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
    expect(existingRunResult.data?.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'plan.md',
          message: expect.stringContaining('OTHER-77'),
        }),
      ])
    )
  })

  it('25. a manifest Issue in another Project still fails the import before any Goal or Issue is created', async () => {
    mockFresh()
    mocks.workStructureListGoals.mockResolvedValue(ok([]))
    mocks.issuesRetrieve.mockResolvedValue(
      ok({ id: 'iss_77', identifier: 'OTHER-77', projectId: 'prj_elsewhere' })
    )
    const result = await importPlanningFolder(orgId, projectId, {
      folder: 'manifest-key-elsewhere',
      files: [
        { path: 'plan.md', content: '# Plan\n\nGoal: Orphan Goal\n\nBody.' },
        {
          path: 'manifest.json',
          content: JSON.stringify({ issue: 'OTHER-77' }),
        },
      ],
    })
    expect(result.error?.code).toBe('projects/plan-import-invalid')
    expect(mocks.workStructureCreateGoal).not.toHaveBeenCalled()
    expect(mocks.issuesCreate).not.toHaveBeenCalled()
  })

  it('26. stores status draft on newly imported Plans by default, or uses the status stated in plan.md', async () => {
    mockFresh()
    mocks.plansCreate.mockImplementation(async (_org, _project, input) => {
      const parsed = planCreateSchema.parse(input)
      return ok({ id: 'plan_1', status: parsed.status })
    })

    // Default when plan.md omits status (ignores Status: lines inside body sections or fences).
    const defaultRes = await importPlanningFolder(orgId, projectId, {
      folder: 'default-status-plan',
      files: [
        {
          path: 'plan.md',
          content: [
            '# Default Status Plan',
            '',
            '```yaml',
            'Status: completed',
            '```',
            '',
            '## Phases',
            '- Status: active',
          ].join('\n'),
        },
      ],
    })
    expect(defaultRes.error).toBeNull()
    expect(mocks.plansCreate).toHaveBeenLastCalledWith(
      orgId,
      projectId,
      expect.objectContaining({ status: 'draft' }),
      undefined,
      'plan:default-status-plan'
    )

    // Front matter status in plan.md is honored.
    const fmRes = await importPlanningFolder(orgId, projectId, {
      folder: 'active-fm-plan',
      files: [
        {
          path: 'plan.md',
          content:
            '---\nstatus: active\n---\n# Active Frontmatter Plan\n\nBody.',
        },
      ],
    })
    expect(fmRes.error).toBeNull()
    expect(mocks.plansCreate).toHaveBeenLastCalledWith(
      orgId,
      projectId,
      expect.objectContaining({ status: 'active' }),
      undefined,
      'plan:active-fm-plan'
    )

    // Top-level header metadata status in plan.md is honored.
    const headerRes = await importPlanningFolder(orgId, projectId, {
      folder: 'active-header-plan',
      files: [
        {
          path: 'plan.md',
          content:
            '# Active Header Plan\n\n**Goal:** Ship it · **Status:** active\n\n## Summary\nBody.',
        },
      ],
    })
    expect(headerRes.error).toBeNull()
    expect(mocks.plansCreate).toHaveBeenLastCalledWith(
      orgId,
      projectId,
      expect.objectContaining({ status: 'active' }),
      undefined,
      'plan:active-header-plan'
    )
  })

  describe('the phase table', () => {
    const table = (rows: string) =>
      `# Plan\n\n## Phases\n\n| Phase | Issue | Brief | Who |\n| --- | --- | --- | --- |\n${rows}\n`
    const files = [
      {
        path: 'plan.md',
        content: table(
          '| Phase 1 | CRM-1 to CRM-2, CRM-9, OTHER-1 | `briefs/01-editor.md` | Claude Duet |'
        ),
      },
      {
        path: 'briefs/01-editor.md',
        content: '# Conversation editor\n\nBuild the editor.',
      },
    ]
    const PROBLEMS = [
      {
        path: 'plan.md',
        message: 'Issue CRM-9: The issue could not be found.',
      },
      {
        path: 'plan.md',
        message: 'Issue OTHER-1: The issue could not be found.',
      },
    ]

    function mockIssues() {
      mocks.issuesRetrieve.mockImplementation(async (_org, key: string) => {
        if (key === 'CRM-9') return failure('projects/issue-not-found')
        return ok({
          id: `iss_${key}`,
          projectId: key === 'OTHER-1' ? 'prj_other' : projectId,
        })
      })
    }
    function run(dryRun = false) {
      return importPlanningFolder(orgId, projectId, {
        folder: 'test-folder',
        files,
        dryRun,
      })
    }

    it('links a new phase to its Issues and names it after the Brief', async () => {
      mockFresh()
      mockIssues()

      const result = await run()

      expect(result.error).toBeNull()
      expect(mocks.planPhasesCreatePhase).toHaveBeenCalledWith(
        orgId,
        projectId,
        'plan_1',
        {
          number: 1,
          title: 'Conversation editor',
          issueIds: ['iss_CRM-1', 'iss_CRM-2'],
        },
        { readableIssueIds: new Set(['iss_CRM-1', 'iss_CRM-2']) }
      )
      expect(result.data?.problems).toEqual(expect.arrayContaining(PROBLEMS))
    })

    // A person linked iss_person; CRM-2 is missing and the title is a key.
    const stored = {
      id: 'phase_1',
      number: 1,
      title: 'CRM-1',
      issueIds: ['iss_person', 'iss_CRM-1'],
    }

    it('adds only the missing links on a repeat and replaces a bad title', async () => {
      mockFresh()
      mockIssues()
      mocks.planPhasesListPhases.mockResolvedValue(ok([stored]))
      mocks.planPhasesUpdatePhase.mockResolvedValue(ok(stored))
      mocks.planPhasesAddPhaseIssues.mockResolvedValue(ok(stored))
      mocks.planServiceListSteps.mockResolvedValue(
        ok([{ id: 'impstp_1', key: 'phase-1', title: 'CRM-1' }])
      )
      mocks.planServiceUpdateStep.mockResolvedValue(ok({ id: 'impstp_1' }))

      const result = await run()

      expect(result.error).toBeNull()
      expect(mocks.planPhasesAddPhaseIssues).toHaveBeenCalledExactlyOnceWith(
        orgId,
        projectId,
        'plan_1',
        'phase_1',
        ['iss_CRM-2'],
        { readableIssueIds: new Set(['iss_CRM-2']) }
      )
      expect(mocks.planPhasesUpdatePhase).toHaveBeenCalledExactlyOnceWith(
        orgId,
        projectId,
        'plan_1',
        'phase_1',
        { title: 'Conversation editor' }
      )
      expect(mocks.planServiceUpdateStep).toHaveBeenCalledExactlyOnceWith(
        orgId,
        'impstp_1',
        { title: 'Conversation editor' }
      )
      expect(result.data?.items).toContainEqual(
        expect.objectContaining({ kind: 'phase', action: 'updated' })
      )
    })

    it('reports the same in a dry run and writes nothing', async () => {
      mockFresh()
      mockIssues()
      mocks.repositoryFindPlanBySourceRef.mockResolvedValue({
        id: 'plan_1',
        status: 'active',
      })
      mocks.plansRetrieve.mockResolvedValue(
        ok({ page: { currentRevisionId: 'rev_1' }, links: [] })
      )
      mocks.planPhasesListPhases.mockResolvedValue(ok([stored]))

      const result = await run(true)

      expect(result.error).toBeNull()
      expect(result.data?.problems).toEqual(expect.arrayContaining(PROBLEMS))
      expect(result.data?.items).toContainEqual(
        expect.objectContaining({ kind: 'phase', action: 'updated' })
      )
      expect(mocks.planPhasesAddPhaseIssues).not.toHaveBeenCalled()
      expect(mocks.planPhasesUpdatePhase).not.toHaveBeenCalled()
    })
  })
})
