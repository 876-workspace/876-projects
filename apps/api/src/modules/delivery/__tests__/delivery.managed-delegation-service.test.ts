import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prisma,
  repository,
  shared,
  executionService,
  aiCatalog,
  issues,
  preferences,
  executionPolicy,
  takeover,
} = vi.hoisted(() => ({
  takeover: {
    retrievePhase: vi.fn(),
    listIssueSummaries: vi.fn(),
  },
  prisma: {
    decisionReference: {
      findMany: vi.fn(),
    },
    decision: {
      findMany: vi.fn(),
    },
    run: {
      findFirst: vi.fn(),
    },
  },
  repository: {
    retrieveExecution: vi.fn(),
    retrieveDelegationSnapshot: vi.fn(),
    findDelegationSnapshotBySourceRef: vi.fn(),
    retrieveBrief: vi.fn(),
    findImportedBriefByPath: vi.fn(),
    listBriefExecutions: vi.fn(),
    listRunsByIssue: vi.fn(),
    findOrCreateOpenRunForIssue: vi.fn(),
    setOpenRunCreatorIfMissing: vi.fn(),
    createManagedDelegation: vi.fn(),
    listDelegationSnapshotsByParent: vi.fn(),
    retrieveRun: vi.fn(),
  },
  shared: {
    resolveEnabledTenant: vi.fn(),
    resolveRun: vi.fn(),
    assertRunMutable: vi.fn(() => null),
  },
  executionService: {
    resolveDelegationDepth: vi.fn(),
    mapBriefPlacementTxError: vi.fn(() => null),
    validateBriefPlacement: vi.fn(
      async (
        _tenantId: string,
        brief: { runId: string | null; phaseId?: string | null },
        run: { id: string }
      ) => {
        if (brief.runId === run.id) return null
        if (!brief.phaseId) {
          return {
            code: brief.runId
              ? 'projects/execution-brief-run-mismatch'
              : 'projects/brief-run-required',
            httpStatus: 409,
            message: 'Brief run mismatch',
          }
        }
        return null
      }
    ),
  },
  aiCatalog: {
    attributeExecutionRuntime: vi.fn(),
    resolveCatalogModel: vi.fn(),
  },
  preferences: {
    resolveForProject: vi.fn(),
  },
  issues: {
    resolveIssue: vi.fn(),
    advanceForDeliverySafely: vi.fn(),
  },
  executionPolicy: {
    checkDelegation: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.takeover-repository.js', () => takeover)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.execution-service.js', () => executionService)
vi.mock('../../ai-catalog/index.js', () => aiCatalog)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../preferences/index.js', () => preferences)
vi.mock('../../issue-claims/index.js', () => ({
  claimIssue: vi.fn(async () => ({ claimId: 'iclm_1', created: true })),
  claimRefusal: () => null,
  releaseForExecutions: vi.fn(async () => 0),
}))
vi.mock('../delivery.execution-policy-service.js', () => executionPolicy)

const {
  createDelegation,
  buildLaunchRecipe,
  listDelegations,
  defaultBriefTitleFromTask,
  deriveTaskBriefTitle,
  issueRefInTask,
  firstSentenceOfTask,
} = await import('../delivery.managed-delegation-service.js')
const { getError } = await import('../../../http/errors.js')

describe('delivery.managed-delegation-service', () => {
  it('assembles a pending recipe with the canonical Execution label and dependencies', async () => {
    repository.retrieveDelegationSnapshot.mockResolvedValueOnce({
      id: 'exec_recipe',
      parentExecutionId: 'exec_parent',
      runId: 'run_parent',
      briefId: 'brief_recipe',
      status: 'queued',
      runtimeBinding: {
        runtimeStatus: 'pending',
        metadata: { after: ['exec_dependency'] },
      },
      reports: [],
      pendingAccessRequests: [],
    })
    const result = await buildLaunchRecipe('org_1', 'exec_parent', {
      executionId: 'exec_recipe',
      machine: 'fixture',
      runtime: 'rex',
      cwd: '/checkout',
      command: ['codex', 'exec'],
      envFile: '/private/env.json',
      route: {
        harness: 'codex',
        model: 'gpt-6.2-sol',
        effort: null,
        account: 'codex',
      },
      checks: [{ name: 'quota', ok: false, message: 'Exhausted' }],
      warnings: [],
      advice: {
        usage: [],
        machine: {
          availableMemoryMb: 4000,
          readAt: '2026-12-19T00:00:00Z',
          runningWorkers: 0,
        },
        suggestion: null,
      },
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      label: 'exec_recipe',
      after: ['exec_dependency'],
      checks: [{ name: 'quota', ok: false }],
    })
    expect(repository.createManagedDelegation).not.toHaveBeenCalled()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    issues.advanceForDeliverySafely.mockResolvedValue([])
    prisma.decisionReference.findMany.mockResolvedValue([])
    prisma.decision.findMany.mockResolvedValue([])
    prisma.run.findFirst.mockResolvedValue(null)
    shared.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tnt_1', organizationId: 'org_1' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue({
      id: 'exec_parent',
      tenantId: 'tnt_1',
      runId: 'run_parent',
      status: 'running',
    })
    shared.resolveRun.mockResolvedValue({
      data: {
        id: 'run_parent',
        tenantId: 'tnt_1',
        status: 'implementing',
        issueId: 'iss_1',
        delegationMaxDepth: 3,
        projectId: 'prj_1',
      },
      error: null,
    })
    executionService.resolveDelegationDepth.mockResolvedValue({ depth: 1 })
    preferences.resolveForProject.mockResolvedValue({ data: [], error: null })
    executionPolicy.checkDelegation.mockResolvedValue({
      data: null,
      error: null,
    })
    aiCatalog.resolveCatalogModel.mockResolvedValue({
      canonicalModelKey: 'gemini-3.8-flash-high',
      modelFamily: 'gemini-3.8-flash',
    })
    aiCatalog.attributeExecutionRuntime.mockResolvedValue({
      harnessKey: 'codex',
      modelKey: 'gpt-5.4',
      reasoningEffort: 'medium',
      reasoningCanonical: 'medium',
      canonicalModelKey: 'openai/gpt-5.4',
      modelFamily: 'gpt',
      modelDeveloperOrgKey: 'openai',
      harnessOrgKey: 'openai',
      controllerHarnessKey: null,
      runtimeConfiguration: null,
    })
  })

  describe('helper string extractors', () => {
    it('truncates brief title to 80 chars and normalizes whitespace', () => {
      const longTask =
        '   This is a   very long task description that extends beyond eighty characters and needs to be truncated cleanly into a brief title.   '
      const title = defaultBriefTitleFromTask(longTask)
      expect(title.length).toBeLessThanOrEqual(80)
      expect(title).toBe(
        'This is a very long task description that extends beyond eighty characters and n'
      )
    })

    it('titles a task from a cleaned short sentence, else its Issue', () => {
      const task =
        'Fix PROJ-193 (read it with projects_read resource issue ref PROJ-193). Then test.'
      expect(issueRefInTask(task)).toBe('PROJ-193')
      expect(deriveTaskBriefTitle(task, 'Live view shows the harness')).toBe(
        'Fix PROJ-193'
      )
      expect(deriveTaskBriefTitle(' ', 'Live view shows the harness')).toBe(
        'Live view shows the harness'
      )
      expect(deriveTaskBriefTitle('   ')).toBe('Delegated task')
    })

    it('extracts first sentence from task', () => {
      expect(
        firstSentenceOfTask(
          'Implement the delegation endpoint now! Then write comprehensive tests.'
        )
      ).toBe('Implement the delegation endpoint now!')
      expect(
        firstSentenceOfTask(
          'Single sentence without punctuation at end of line'
        )
      ).toBe('Single sentence without punctuation at end of line')
    })
  })

  describe('createDelegation', () => {
    it('resolves the exact imported child Brief path within the launcher project', async () => {
      repository.retrieveBrief.mockResolvedValueOnce(null)
      repository.findImportedBriefByPath.mockResolvedValueOnce({
        id: 'brief_child',
        key: '02g-list-search-width',
        kind: 'implementation',
        title: 'Align list search width',
        runId: 'run_parent',
        phaseId: 'phase_2',
        parentBriefId: 'brief_phase',
        status: 'ready',
        issuedAt: 1n,
        closedAt: null,
        scopePaths: [],
      })
      repository.listBriefExecutions.mockResolvedValueOnce([])
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: null,
          reports: [],
          pendingAccessRequests: [],
        })
      )
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: '/repo/plans/frontend/briefs/02g-list-search-width.md',
      })
      expect(result.error).toBeNull()
      expect(repository.findImportedBriefByPath).toHaveBeenCalledWith(
        'tnt_1',
        'prj_1',
        '02g-list-search-width',
        ['plan:repo/plans/frontend', 'plan:plans/frontend', 'plan:frontend']
      )
      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          execution: expect.objectContaining({
            briefId: 'brief_child',
            sessionTitle: 'Align list search width',
          }),
        })
      )
      expect(
        repository.createManagedDelegation.mock.calls[0]?.[0]
      ).not.toHaveProperty('newBrief')
    })

    it('does not guess a phase Brief from a malformed or unresolved child file reference', async () => {
      repository.retrieveBrief.mockResolvedValue(null)
      repository.findImportedBriefByPath.mockResolvedValue(null)
      const unresolved = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: '/repo/plans/frontend/briefs/absent.md',
      })
      const malformed = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: '/repo/plans/../briefs/absent.md',
      })
      expect(unresolved.error?.code).toBe('projects/brief-not-found')
      expect(malformed.error?.code).toBe('projects/brief-not-found')
      expect(repository.findImportedBriefByPath).toHaveBeenCalledTimes(1)
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('assigns the documenter role for a documentation Brief and creates a scoped documentation Brief for a documenter task', async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brief_docs',
        key: 'docs',
        kind: 'documentation',
        title: 'Docs',
        runId: 'run_parent',
        status: 'ready',
        issuedAt: 1n,
        closedAt: null,
        scopePaths: ['apps/api/**'],
      })
      repository.listBriefExecutions.mockResolvedValueOnce([])
      repository.createManagedDelegation.mockImplementation(async (params) => ({
        id: params.execution.id,
        runId: params.runId,
        parentExecutionId: params.execution.parentExecutionId,
        briefId: params.execution.briefId,
        status: 'queued',
        runtimeBinding: {
          authority: 'projects',
          provider: '876-daemon',
          runtimeStatus: 'pending',
        },
        reports: [],
        pendingAccessRequests: [],
      }))
      const brief = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_docs',
      })
      expect(brief.error).toBeNull()
      expect(repository.createManagedDelegation).toHaveBeenLastCalledWith(
        expect.objectContaining({
          execution: expect.objectContaining({
            role: 'documenter',
            briefId: 'brief_docs',
          }),
        })
      )
      const task = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Document the API',
        role: 'documenter',
        scopePaths: ['apps/api/**'],
      })
      expect(task.error).toBeNull()
      expect(repository.createManagedDelegation).toHaveBeenLastCalledWith(
        expect.objectContaining({
          newBrief: expect.objectContaining({
            kind: 'documentation',
            scopePaths: ['apps/api/**'],
          }),
          execution: expect.objectContaining({ role: 'documenter' }),
        })
      )
    })
    it('rejects callerPrincipal when caller is not the parent execution', async () => {
      const result = await createDelegation(
        'org_1',
        {
          parentExecutionId: 'exec_parent',
          task: 'Do something',
        },
        {
          executionId: 'exec_other',
          runId: 'run_other',
          role: 'orchestrator',
        }
      )
      expect(result.error?.code).toBe('projects/forbidden')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('returns error when parent execution is not found', async () => {
      repository.retrieveExecution.mockResolvedValueOnce(null)
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
      })
      expect(result.error?.code).toBe('projects/execution-parent-not-found')
    })

    it('returns idempotent existing delegation when sourceRef matches', async () => {
      repository.findDelegationSnapshotBySourceRef.mockResolvedValueOnce({
        id: 'exec_child_existing',
        runId: 'run_parent',
        parentExecutionId: 'exec_parent',
        briefId: 'brief_1',
        status: 'queued',
        runtimeBinding: {
          authority: 'projects',
          provider: '876-daemon',
          runtimeStatus: 'pending',
        },
        reports: [],
        pendingAccessRequests: [],
      })

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        clientRequestId: 'req-abc',
      })

      expect(result.error).toBeNull()
      expect(result.data?.taskId).toBe('exec_child_existing')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('creates a new Brief and queued child Execution with pending 876-daemon binding', async () => {
      repository.findDelegationSnapshotBySourceRef.mockResolvedValueOnce(null)
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: {
            authority: params.runtimeBinding.authority,
            provider: params.runtimeBinding.provider,
            runtimeStatus: params.runtimeBinding.runtimeStatus,
            harness: params.runtimeBinding.harness,
            model: params.runtimeBinding.model,
          },
          reports: [],
          pendingAccessRequests: [],
        })
      )

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Build the route health probe and verify status.',
        role: 'researcher',
        target: {
          harness: 'codex',
          model: 'gpt-5.4',
        },
        clientRequestId: 'req-new',
      })

      expect(result.error).toBeNull()
      expect(result.data?.status).toBe('queued')
      expect(result.data?.workState).toBe('none')
      expect(result.data?.taskId).toBeDefined()
      expect(issues.advanceForDeliverySafely).toHaveBeenCalledWith(
        'org_1',
        expect.any(Array),
        'in-progress',
        { type: 'agent', id: 'exec_parent' }
      )
      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 'tnt_1',
          runId: 'run_parent',
          newBrief: expect.objectContaining({
            title: 'Build the route health probe and verify status',
            kind: 'research',
            authorExecutionId: 'exec_parent',
          }),
          execution: expect.objectContaining({
            parentExecutionId: 'exec_parent',
            role: 'researcher',
            sourceRef: 'delegation:exec_parent:req-new',
          }),
          runtimeBinding: expect.objectContaining({
            authority: 'projects',
            provider: '876-daemon',
            runtimeStatus: 'pending',
          }),
        })
      )
    })

    it("records the caller and a display name as the owner of the worker's Issue claim", async () => {
      shared.resolveRun.mockResolvedValueOnce({
        data: {
          id: 'run_parent',
          tenantId: 'tnt_1',
          status: 'implementing',
          issueId: 'iss_1',
          delegationMaxDepth: 3,
          projectId: 'prj_1',
          createdByUserId: null,
        },
        error: null,
      })
      repository.findDelegationSnapshotBySourceRef.mockResolvedValueOnce(null)
      let afterCreate: ((tx: unknown) => Promise<void>) | undefined
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => {
          afterCreate = params.afterCreate
          return {
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: {
              authority: params.runtimeBinding.authority,
              provider: params.runtimeBinding.provider,
              runtimeStatus: params.runtimeBinding.runtimeStatus,
              harness: params.runtimeBinding.harness,
              model: params.runtimeBinding.model,
            },
            reports: [],
            pendingAccessRequests: [],
          }
        }
      )
      await createDelegation(
        'org_1',
        {
          parentExecutionId: 'exec_parent',
          task: 'Build the route health probe and verify status.',
          holderName: 'Ada Lovelace',
        },
        null,
        'user_ada',
        'usr_run_creator'
      )
      const tx = {}
      await afterCreate!(tx)
      expect(repository.setOpenRunCreatorIfMissing).toHaveBeenCalledWith(
        tx,
        'tnt_1',
        'run_parent',
        'usr_run_creator'
      )
      const claims = await import('../../issue-claims/index.js')
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          ownerUserId: 'user_ada',
          ownerName: 'Ada Lovelace',
        })
      )
    })

    it("assigns and claims the first Issue of the Brief's phase, not the Run's", async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brief_later_phase',
        key: 'later-phase',
        kind: 'implementation',
        title: 'Later phase',
        runId: 'run_parent',
        phaseId: 'phase_14',
        status: 'ready',
        closedAt: null,
      })
      repository.listBriefExecutions.mockResolvedValueOnce([])
      takeover.retrievePhase.mockResolvedValueOnce({
        issues: [{ issueId: 'iss_phase' }, { issueId: 'iss_second' }],
      })
      takeover.listIssueSummaries.mockResolvedValueOnce([
        { id: 'iss_second' },
        { id: 'iss_phase' },
      ])
      issues.resolveIssue.mockResolvedValue({
        id: 'iss_phase',
        projectId: 'prj_1',
      })
      let afterCreate: ((tx: unknown) => Promise<void>) | undefined
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => {
          afterCreate = params.afterCreate
          return {
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: null,
            reports: [],
            pendingAccessRequests: [],
          }
        }
      )

      await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_later_phase',
      })

      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          execution: expect.objectContaining({
            assignedIssueId: 'iss_phase',
          }),
        })
      )
      const tx = {}
      await afterCreate!(tx)
      const claims = await import('../../issue-claims/index.js')
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ issueId: 'iss_phase' })
      )
    })

    it('chains continuationOfExecutionId on an existing Brief re-attempt', async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brief_existing',
        key: 'existing-task',
        kind: 'implementation',
        title: 'Existing brief title',
        runId: 'run_parent',
        status: 'ready',
        closedAt: null,
      })
      repository.listBriefExecutions.mockResolvedValueOnce([
        { id: 'exec_attempt_1', createdAt: 1000n },
        {
          id: 'exec_attempt_2',
          createdAt: 2000n,
          continuationOfExecutionId: 'exec_attempt_1',
        },
      ])
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: {
            authority: 'projects',
            provider: '876-daemon',
            runtimeStatus: 'pending',
          },
          reports: [],
          pendingAccessRequests: [],
        })
      )

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_existing',
        continuationNote: 'Second attempt with more memory.',
      })

      expect(result.error).toBeNull()
      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          execution: expect.objectContaining({
            briefId: 'brief_existing',
            continuationOfExecutionId: 'exec_attempt_2',
            continuationNote: 'Second attempt with more memory.',
          }),
        })
      )
    })

    it('rejects closed Briefs with projects/brief-closed', async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brief_closed',
        key: 'closed-task',
        kind: 'implementation',
        status: 'completed',
        closedAt: 1699999999n,
        runId: 'run_parent',
      })

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_closed',
      })
      expect(result.error?.code).toBe('projects/brief-closed')
    })

    it('rejects runId mismatch with projects/execution-brief-run-mismatch', async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brief_other_run',
        key: 'other-run-task',
        kind: 'implementation',
        status: 'ready',
        closedAt: null,
        runId: 'run_other',
      })

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_other_run',
        runId: 'run_parent',
      })
      expect(result.error?.code).toBe('projects/execution-brief-run-mismatch')
    })
  })

  describe('listDelegations', () => {
    it('rejects callerPrincipal when caller is not the requested execution', async () => {
      const result = await listDelegations(
        'org_1',
        'exec_parent',
        {},
        {
          executionId: 'exec_other',
          runId: 'run_other',
          role: 'orchestrator',
        }
      )
      expect(result.error?.code).toBe('projects/forbidden')
    })

    it('lists children of parent mapped with toDelegationStatus', async () => {
      repository.listDelegationSnapshotsByParent.mockResolvedValueOnce([
        {
          id: 'child_1',
          runId: 'run_parent',
          parentExecutionId: 'exec_parent',
          briefId: 'brief_1',
          status: 'running',
          runtimeBinding: {
            authority: 'projects',
            provider: '876-daemon',
            runtimeStatus: 'running',
            harness: 'claude-code',
          },
          reports: [],
          pendingAccessRequests: [],
        },
      ])

      const result = await listDelegations('org_1', 'exec_parent', {
        taskId: 'child_1',
      })
      expect(result.error).toBeNull()
      expect(result.data).toHaveLength(1)
      expect(result.data?.[0]).toMatchObject({
        taskId: 'child_1',
        status: 'running',
        workState: 'working',
      })
      expect(repository.listDelegationSnapshotsByParent).toHaveBeenCalledWith(
        'tnt_1',
        'exec_parent',
        'child_1'
      )
    })
  })
  describe('createDelegation policy enforcement', () => {
    const pref = (key: string, value: unknown) => ({ key, value })
    const withPrefs = (...list: { key: string; value: unknown }[]) =>
      preferences.resolveForProject.mockResolvedValue({
        data: list,
        error: null,
      })

    it('refuses a denied family when the catalog knows the model has none', async () => {
      withPrefs(pref('delegation.models.denied', [{ family: 'gemini-*' }]))
      aiCatalog.resolveCatalogModel.mockResolvedValue({
        canonicalModelKey: 'gemini-3.8-flash-high',
        modelFamily: null,
      })
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error?.code).toBe('projects/model-not-allowed')
      expect(result.error?.httpStatus).toBe(403)
      expect(result.error?.message).toContain('no family')
      expect(result.error?.message).toContain('gemini-*')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('refuses a denied family as temporary when the catalog does not answer', async () => {
      withPrefs(pref('delegation.models.denied', [{ family: 'gemini-*' }]))
      aiCatalog.resolveCatalogModel.mockResolvedValue({
        canonicalModelKey: null,
        modelFamily: null,
      })
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error).toMatchObject({
        code: 'projects/launch-rules-unavailable',
        httpStatus: 503,
      })
      expect(result.error?.message).toContain('could not be read')
      expect(result.error?.message).toContain('gemini-*')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('takes the family of an unknown suffixed name from the name without it', async () => {
      withPrefs(pref('delegation.models.denied', [{ family: 'claude' }]))
      aiCatalog.resolveCatalogModel.mockImplementation(async (input) =>
        input.rawModelIdentifier === 'claude-opus'
          ? { canonicalModelKey: 'claude-opus', modelFamily: 'claude' }
          : { canonicalModelKey: null, modelFamily: null }
      )
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { model: 'claude-opus-high' },
      })
      expect(result.error?.code).toBe('projects/model-not-allowed')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('starts when the model itself is allowed and its family is unknown', async () => {
      withPrefs(
        pref('delegation.models.allowed', [{ model: 'gemini-3.8-flash-high' }]),
        pref('delegation.models.denied', [{ family: 'gemini-*' }])
      )
      aiCatalog.resolveCatalogModel.mockResolvedValue({
        canonicalModelKey: 'gemini-3.8-flash-high',
        modelFamily: null,
      })
      repository.createManagedDelegation.mockResolvedValueOnce(null)
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error?.code).not.toBe('projects/model-not-allowed')
      expect(result.error?.code).not.toBe('projects/launch-rules-unavailable')
      expect(repository.createManagedDelegation).toHaveBeenCalled()
    })

    it('refuses an explicit denied model with the exact message', async () => {
      withPrefs(pref('delegation.models.denied', [{ family: 'gemini-*' }]))
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error?.code).toBe('projects/model-not-allowed')
      expect(result.error?.message).toBe(
        'gemini-3.8-flash-high is not allowed to work on this project. Allowed: all except denied.'
      )
      expect(aiCatalog.resolveCatalogModel).toHaveBeenCalledWith(
        expect.objectContaining({ recordObservation: false })
      )
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    // Regression: PROJ-1554, a failed read of the settings dropped every rule
    it('refuses a launch whose rules cannot be read, before it opens a Run', async () => {
      preferences.resolveForProject.mockResolvedValue({
        data: null,
        error: getError('projects/preferences-unavailable'),
      })
      issues.resolveIssue.mockResolvedValue({
        id: 'iss_named',
        projectId: 'prj_1',
        title: 'Named work',
      })
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        issue: 'PRJ-7',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error).toMatchObject({
        code: 'projects/launch-rules-unavailable',
        httpStatus: 503,
      })
      expect(repository.findOrCreateOpenRunForIssue).not.toHaveBeenCalled()
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('refuses a large Brief on a route limited to small', async () => {
      repository.retrieveBrief.mockResolvedValue({
        id: 'brief_1',
        key: 'B-1',
        runId: 'run_parent',
        title: 'Big',
        status: 'ready',
        issuedAt: 1n,
        stepId: null,
        closedAt: null,
        kind: 'implementation',
        size: 'large',
      })
      repository.listBriefExecutions.mockResolvedValue([])
      withPrefs(
        pref('delegation.briefSizeLimits', [
          { selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' },
        ])
      )
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_1',
        target: { model: 'gemini-3.8-flash-high' },
      })
      expect(result.error?.code).toBe('projects/brief-size-exceeds-route')
      expect(result.error?.message).toBe(
        'Brief B-1 is large, but gemini-3.8-flash-high takes at most small Briefs in this project. Choose another target, split the Brief, or change the size limit setting.'
      )
    })

    it('asks the execution rules before the Brief is released and stops on a refusal', async () => {
      executionPolicy.checkDelegation.mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/execution-policy-refused' },
      })
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Change billing',
        scopePaths: ['apps/api/src/billing/**'],
        dataLevel: 'restricted',
        target: { harness: 'codex', model: 'gpt-5.4' },
      })
      expect(result.error?.code).toBe('projects/execution-policy-refused')
      expect(executionPolicy.checkDelegation).toHaveBeenCalledWith(
        'org_1',
        expect.objectContaining({
          run: { id: 'run_parent', projectId: 'prj_1', issueId: 'iss_1' },
          brief: {
            id: null,
            scopePaths: ['apps/api/src/billing/**'],
            dataLevel: 'restricted',
          },
          target: { harness: 'codex-cli', model: 'gpt-5.4' },
        })
      )
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('hands an existing Brief scope and data level to the execution rules', async () => {
      repository.retrieveBrief.mockResolvedValueOnce({
        id: 'brf_1',
        key: 'brief-1',
        runId: 'run_parent',
        title: 'Existing',
        kind: 'implementation',
        status: 'ready',
        issuedAt: 1n,
        closedAt: null,
        scopePaths: ['apps/api/src/auth/**'],
        dataLevel: 'confidential',
      })
      repository.listBriefExecutions.mockResolvedValueOnce([])
      repository.createManagedDelegation.mockResolvedValueOnce(null)
      await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brf_1',
        target: { harness: 'codex', model: 'gpt-5.4' },
      })
      expect(executionPolicy.checkDelegation).toHaveBeenCalledWith(
        'org_1',
        expect.objectContaining({
          brief: {
            id: 'brf_1',
            scopePaths: ['apps/api/src/auth/**'],
            dataLevel: 'confidential',
          },
        })
      )
    })

    it('lets an allowed target pass', async () => {
      withPrefs(pref('delegation.models.allowed', [{ harness: 'codex' }]))
      repository.createManagedDelegation.mockResolvedValueOnce(null)
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { harness: 'codex', model: 'gpt-5.4' },
      })
      expect(result.error?.code).not.toBe('projects/model-not-allowed')
      expect(repository.createManagedDelegation).toHaveBeenCalled()
    })

    it('uses the smaller of the Run and preference depth limits', async () => {
      withPrefs(pref('delegation.maxDepth', 1))
      executionService.resolveDelegationDepth.mockResolvedValue({ depth: 2 })
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
      })
      expect(result.error?.code).toBe('projects/execution-max-depth')
    })

    it('leaves a harness-only target to the daemon instead of matching model rules against no model', async () => {
      withPrefs(pref('delegation.models.allowed', [{ model: 'gpt-5.4' }]))
      repository.createManagedDelegation.mockResolvedValueOnce(null)
      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { harness: 'codex' },
      })
      expect(result.error?.code).not.toBe('projects/model-not-allowed')
      expect(aiCatalog.resolveCatalogModel).not.toHaveBeenCalled()
      expect(repository.createManagedDelegation).toHaveBeenCalled()
    })

    it('does not check an account-only target on the server', async () => {
      withPrefs(pref('delegation.models.allowed', [{ harness: 'nobody' }]))
      repository.createManagedDelegation.mockResolvedValueOnce(null)
      await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Do something',
        target: { account: 'claude2' },
      })
      expect(aiCatalog.resolveCatalogModel).not.toHaveBeenCalled()
      expect(repository.createManagedDelegation).toHaveBeenCalled()
    })
  })

  describe('open Decision gating on blocked Briefs', () => {
    const blockedBrief = {
      id: 'brief_blocked',
      key: '02-auth',
      kind: 'implementation',
      title: 'Implement auth session timeout',
      runId: 'run_parent',
      phaseId: 'pphase_auth',
      stepId: null,
      status: 'ready',
      issuedAt: 1n,
      closedAt: null,
      scopePaths: ['apps/api/src/auth/**'],
      dataLevel: null,
    }
    const openDecision = {
      id: 'impdec_open_1',
      phaseId: 'pphase_auth',
      stepId: null,
      number: 2,
      title: 'OPEN: Idle session timeout',
      kind: 'open-question',
      status: 'proposed',
      bodyMarkdown: 'OPEN: Expire idle sessions after 7 days.',
    }

    it('refuses delegation onto a Brief with open-decision blockers without allowOpenDecisions', async () => {
      repository.retrieveBrief.mockResolvedValueOnce(blockedBrief)
      prisma.decision.findMany.mockResolvedValueOnce([openDecision])

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_blocked',
      })

      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/brief-blocked-by-decision')
      expect(result.error?.httpStatus).toBe(409)
      expect(result.error?.message).toContain('02-auth')
      expect(result.error?.message).toContain('#0002 (impdec_open_1)')
      expect(result.error?.message).toContain('OPEN: Idle session timeout')
      expect(result.error?.message).toContain(
        'Expire idle sessions after 7 days.'
      )
      expect(result.error?.details).toEqual({
        briefId: 'brief_blocked',
        briefKey: '02-auth',
        blockers: [
          {
            decisionId: 'impdec_open_1',
            displayId: '#0002',
            title: 'OPEN: Idle session timeout',
            defaultChoice: 'Expire idle sessions after 7 days.',
            reason: 'phase',
          },
        ],
      })
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('allows delegation onto a blocked Brief when allowOpenDecisions is true', async () => {
      repository.retrieveBrief.mockResolvedValueOnce(blockedBrief)
      repository.listBriefExecutions.mockResolvedValueOnce([])
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: {
            authority: 'projects',
            provider: '876-daemon',
            runtimeStatus: 'pending',
          },
          reports: [],
          pendingAccessRequests: [],
        })
      )
      prisma.decision.findMany.mockResolvedValue([openDecision])

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_blocked',
        allowOpenDecisions: true,
      })

      expect(result.error).toBeNull()
      expect(result.data?.briefId).toBe('brief_blocked')
      expect(repository.createManagedDelegation).toHaveBeenCalledTimes(1)
    })

    it('allows delegation onto the Brief once the open Decision is accepted', async () => {
      repository.retrieveBrief.mockResolvedValueOnce(blockedBrief)
      repository.listBriefExecutions.mockResolvedValueOnce([])
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: {
            authority: 'projects',
            provider: '876-daemon',
            runtimeStatus: 'pending',
          },
          reports: [],
          pendingAccessRequests: [],
        })
      )
      prisma.decision.findMany.mockResolvedValue([
        { ...openDecision, status: 'accepted' },
      ])

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        briefId: 'brief_blocked',
      })

      expect(result.error).toBeNull()
      expect(result.data?.briefId).toBe('brief_blocked')
      expect(repository.createManagedDelegation).toHaveBeenCalledTimes(1)
    })

    it('attributes a task naming a real Issue to that Issue and opens a Run when delegating from the standing no-Issue bucket (PROJ-246)', async () => {
      shared.resolveRun.mockResolvedValueOnce({
        data: {
          id: 'run_inv235',
          tenantId: 'tnt_1',
          status: 'implementing',
          issueId: 'iss_inv235',
          delegationMaxDepth: 3,
          projectId: 'prj_inv',
        },
        error: null,
      })
      issues.resolveIssue.mockImplementation(
        async (_tenantId: string, ref: string) => {
          if (ref === 'iss_inv235' || ref === 'INV-235') {
            return {
              id: 'iss_inv235',
              projectId: 'prj_inv',
              identifier: 'INV-235',
              title: 'Agent sessions without an Issue',
              creatorActorId: 'agent-sessions:standing',
            }
          }
          if (ref === 'PROJ-244') {
            return {
              id: 'iss_proj244',
              projectId: 'prj_proj',
              identifier: 'PROJ-244',
              title: 'Wait misses stalled workers',
              creatorActorId: 'usr_owner',
            }
          }
          return null
        }
      )
      repository.listRunsByIssue.mockResolvedValueOnce([])
      repository.findOrCreateOpenRunForIssue.mockResolvedValueOnce({
        id: 'run_proj244_new',
        tenantId: 'tnt_1',
        status: 'implementing',
        issueId: 'iss_proj244',
        delegationMaxDepth: 3,
        projectId: 'prj_proj',
      })
      let afterCreate: ((tx: unknown) => Promise<void>) | undefined
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => {
          afterCreate = params.afterCreate
          return {
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: {
              authority: params.runtimeBinding.authority,
              provider: params.runtimeBinding.provider,
              runtimeStatus: params.runtimeBinding.runtimeStatus,
            },
            reports: [],
            pendingAccessRequests: [],
          }
        }
      )

      const result = await createDelegation(
        'org_1',
        {
          parentExecutionId: 'exec_parent',
          task: 'Check why INV-235 held PROJ-244 workers and fix PROJ-244.',
        },
        null,
        null,
        'usr_owner'
      )

      expect(result.error).toBeNull()
      expect(repository.findOrCreateOpenRunForIssue).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 'tnt_1',
          issueId: 'iss_proj244',
          projectId: 'prj_proj',
          title: 'Wait misses stalled workers',
          createdByUserId: 'usr_owner',
        })
      )
      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_proj244_new',
          execution: expect.objectContaining({
            assignedIssueId: 'iss_proj244',
          }),
        })
      )
      const tx = {}
      await afterCreate!(tx)
      const claims = await import('../../issue-claims/index.js')
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          projectId: 'prj_proj',
          issueId: 'iss_proj244',
          runId: 'run_proj244_new',
          ownerUserId: null,
        })
      )
      expect(issues.advanceForDeliverySafely).toHaveBeenCalledWith(
        'org_1',
        ['iss_proj244'],
        'in-progress',
        { type: 'agent', id: 'exec_parent' }
      )
    })

    it.each([
      ['Fix fleet board attribution.', 'Fix fleet board attribution'],
      [
        'Do the Brief at /workspace/briefs/observer-binding.md',
        'Brief: Observer binding',
      ],
      [
        'Do the Brief at "/workspace/worker briefs/child-check.md".',
        'Brief: Child check',
      ],
    ])(
      'opens a Run on an explicit --issue when that Issue has no open Run instead of falling back to parent.runId (PROJ-246)',
      async (task, title) => {
        issues.resolveIssue.mockResolvedValueOnce({
          id: 'iss_proj246',
          projectId: 'prj_proj',
          identifier: 'PROJ-246',
          title: 'Fleet board attribution',
          creatorActorId: 'usr_owner',
        })
        repository.listRunsByIssue.mockResolvedValueOnce([
          {
            id: 'run_old',
            status: 'completed',
            issueId: 'iss_proj246',
            projectId: 'prj_proj',
          },
        ])
        repository.findOrCreateOpenRunForIssue.mockResolvedValueOnce({
          id: 'run_proj246_2',
          tenantId: 'tnt_1',
          status: 'implementing',
          issueId: 'iss_proj246',
          delegationMaxDepth: 3,
          projectId: 'prj_proj',
        })
        repository.createManagedDelegation.mockImplementationOnce(
          async (params) => ({
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: {
              authority: params.runtimeBinding.authority,
              provider: params.runtimeBinding.provider,
              runtimeStatus: params.runtimeBinding.runtimeStatus,
            },
            reports: [],
            pendingAccessRequests: [],
          })
        )

        const result = await createDelegation('org_1', {
          parentExecutionId: 'exec_parent',
          issue: 'PROJ-246',
          task,
        })

        expect(result.error).toBeNull()
        expect(shared.resolveRun).not.toHaveBeenCalled()
        expect(repository.findOrCreateOpenRunForIssue).toHaveBeenCalledTimes(1)
        expect(repository.createManagedDelegation).toHaveBeenCalledWith(
          expect.objectContaining({
            runId: 'run_proj246_2',
            newBrief: expect.objectContaining({
              id: result.data?.briefId,
              title,
              bodyMarkdown: task,
            }),
            execution: expect.objectContaining({
              assignedIssueId: 'iss_proj246',
              briefId: result.data?.briefId,
              sessionTitle: title,
            }),
          })
        )
      }
    )

    it('does not hijack a real Issue Run when task text merely mentions another Issue without --issue', async () => {
      issues.resolveIssue.mockImplementation(
        async (_tenantId: string, ref: string) => {
          if (ref === 'iss_1') {
            return {
              id: 'iss_1',
              projectId: 'prj_1',
              identifier: 'PROJ-100',
              title: 'Current real issue',
              creatorActorId: 'usr_owner',
            }
          }
          if (ref === 'PROJ-99') {
            return {
              id: 'iss_99',
              projectId: 'prj_1',
              identifier: 'PROJ-99',
              title: 'Earlier issue',
              creatorActorId: 'usr_owner',
            }
          }
          return null
        }
      )
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => ({
          id: params.execution.id,
          runId: params.runId,
          parentExecutionId: params.execution.parentExecutionId,
          briefId: params.execution.briefId,
          status: 'queued',
          runtimeBinding: {
            authority: params.runtimeBinding.authority,
            provider: params.runtimeBinding.provider,
            runtimeStatus: params.runtimeBinding.runtimeStatus,
          },
          reports: [],
          pendingAccessRequests: [],
        })
      )

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Check regression from PROJ-99 while continuing this issue.',
      })

      expect(result.error).toBeNull()
      expect(repository.findOrCreateOpenRunForIssue).not.toHaveBeenCalled()
      expect(repository.createManagedDelegation).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_parent',
          execution: expect.objectContaining({
            assignedIssueId: 'iss_1',
          }),
        })
      )
    })

    it('rejects delegation when the launcher parent session has ended and names it in the error', async () => {
      repository.retrieveExecution.mockResolvedValueOnce({
        id: 'exec_dead_orch',
        tenantId: 'tnt_1',
        runId: 'run_parent',
        status: 'cancelled',
        sessionOutcome: 'cancelled',
        finishedAt: 1_700_000_000n,
      })

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_dead_orch',
        task: 'Fix PROJ-252',
      })

      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/delegation-execution-terminal')
      expect(result.error?.message).toContain('exec_dead_orch')
      expect(result.error?.message).toContain('cancelled')
      expect(repository.createManagedDelegation).not.toHaveBeenCalled()
    })

    it('rebinds an unplanned root orchestrator and its open in-process sub-agents off the standing bucket on Issue-bearing delegation', async () => {
      repository.retrieveExecution.mockResolvedValueOnce({
        id: 'exec_orch_standing',
        tenantId: 'tnt_1',
        runId: 'run_inv235',
        parentExecutionId: null,
        briefId: null,
        harnessKey: 'claude-code',
        status: 'running',
      })
      shared.resolveRun.mockResolvedValue({
        data: {
          id: 'run_inv235',
          tenantId: 'tnt_1',
          status: 'implementing',
          issueId: 'iss_inv235',
          delegationMaxDepth: 3,
          projectId: 'prj_inv',
        },
        error: null,
      })
      issues.resolveIssue.mockImplementation(
        async (_tenantId: string, ref: string) => {
          if (ref === 'iss_inv235' || ref === 'INV-235') {
            return {
              id: 'iss_inv235',
              projectId: 'prj_inv',
              identifier: 'INV-235',
              title: 'Agent sessions without an Issue',
              creatorActorId: 'agent-sessions:standing',
            }
          }
          if (ref === 'PROJ-252' || ref === 'iss_proj252') {
            return {
              id: 'iss_proj252',
              projectId: 'prj_proj',
              identifier: 'PROJ-252',
              title: 'Session presence and Issue binding',
              creatorActorId: 'usr_owner',
            }
          }
          return null
        }
      )
      repository.listRunsByIssue.mockResolvedValueOnce([])
      repository.findOrCreateOpenRunForIssue.mockResolvedValueOnce({
        id: 'run_proj252',
        tenantId: 'tnt_1',
        status: 'implementing',
        issueId: 'iss_proj252',
        delegationMaxDepth: 3,
        projectId: 'prj_proj',
      })
      let afterCreate: ((tx: unknown) => Promise<void>) | undefined
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => {
          afterCreate = params.afterCreate
          return {
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: {
              authority: params.runtimeBinding.authority,
              provider: params.runtimeBinding.provider,
              runtimeStatus: params.runtimeBinding.runtimeStatus,
            },
            reports: [],
            pendingAccessRequests: [],
          }
        }
      )

      const result = await createDelegation(
        'org_1',
        {
          parentExecutionId: 'exec_orch_standing',
          issue: 'PROJ-252',
          task: 'Implement session binding',
        },
        null,
        'usr_owner'
      )

      expect(result.error).toBeNull()
      const tx = {
        run: {
          findFirst: vi.fn(async () => ({
            id: 'run_inv235',
            issueId: 'iss_inv235',
            issue: { creatorActorId: 'agent-sessions:standing' },
          })),
        },
        execution: {
          update: vi.fn(async () => ({})),
          findMany: vi.fn(async () => [{ id: 'exec_subagent_1' }]),
          updateMany: vi.fn(async () => ({ count: 1 })),
        },
        runTask: { updateMany: vi.fn(async () => ({ count: 1 })) },
        runTaskAttempt: { updateMany: vi.fn(async () => ({ count: 1 })) },
      }
      await afterCreate!(tx)

      expect(tx.execution.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'exec_orch_standing' },
          data: expect.objectContaining({
            runId: 'run_proj252',
            assignedIssueId: null,
          }),
        })
      )
      expect(tx.execution.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: 'tnt_1', id: { in: ['exec_subagent_1'] } },
          data: expect.objectContaining({
            runId: 'run_proj252',
            assignedIssueId: null,
          }),
        })
      )
      const claims = await import('../../issue-claims/index.js')
      expect(claims.releaseForExecutions).toHaveBeenCalledWith(
        tx,
        'tnt_1',
        ['exec_orch_standing', 'exec_subagent_1'],
        'moved',
        expect.any(BigInt)
      )
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          executionId: 'exec_orch_standing',
          issueId: 'iss_proj252',
          runId: 'run_proj252',
          join: true,
        })
      )
    })

    it('does not claim or advance the standing no-Issue bucket when a delegation stays unplanned', async () => {
      shared.resolveRun.mockResolvedValueOnce({
        data: {
          id: 'run_inv235',
          tenantId: 'tnt_1',
          status: 'implementing',
          issueId: 'iss_inv235',
          delegationMaxDepth: 3,
          projectId: 'prj_inv',
        },
        error: null,
      })
      issues.resolveIssue.mockResolvedValueOnce({
        id: 'iss_inv235',
        projectId: 'prj_inv',
        identifier: 'INV-235',
        title: 'Agent sessions without an Issue',
        creatorActorId: 'agent-sessions:standing',
      })
      let afterCreate: ((tx: unknown) => Promise<void>) | undefined
      repository.createManagedDelegation.mockImplementationOnce(
        async (params) => {
          afterCreate = params.afterCreate
          return {
            id: params.execution.id,
            runId: params.runId,
            parentExecutionId: params.execution.parentExecutionId,
            briefId: params.execution.briefId,
            status: 'queued',
            runtimeBinding: {
              authority: params.runtimeBinding.authority,
              provider: params.runtimeBinding.provider,
              runtimeStatus: params.runtimeBinding.runtimeStatus,
            },
            reports: [],
            pendingAccessRequests: [],
          }
        }
      )

      const result = await createDelegation('org_1', {
        parentExecutionId: 'exec_parent',
        task: 'Explore workspace structure',
      })

      expect(result.error).toBeNull()
      await afterCreate!({})
      const claims = await import('../../issue-claims/index.js')
      expect(claims.claimIssue).not.toHaveBeenCalled()
      expect(issues.advanceForDeliverySafely).not.toHaveBeenCalled()
    })
  })
})
