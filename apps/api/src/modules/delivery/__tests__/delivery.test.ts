import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildRunPolicySnapshot } from '../delivery.policy-snapshot.js'
const milestoneReader = vi.hoisted(() => vi.fn(async () => new Map()))
const attemptReader = vi.hoisted(() => vi.fn(async () => new Map()))
const workerTask = vi.hoisted(() => vi.fn())
const acceptancePolicy = vi.hoisted(() => ({
  checkAcceptance: vi.fn(),
}))
const statusCascade = vi.hoisted(() => ({
  findOpenDecisionBlockersForBrief: vi.fn(),
  cascadeBriefExecutionBoundSafely: vi.fn(),
}))
vi.mock('../delivery.execution-policy-service.js', () => acceptancePolicy)
vi.mock('../delivery.status-cascade.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.status-cascade.js')>()
  return {
    ...actual,
    findOpenDecisionBlockersForBrief:
      statusCascade.findOpenDecisionBlockersForBrief,
    cascadeBriefExecutionBoundSafely:
      statusCascade.cascadeBriefExecutionBoundSafely,
  }
})
vi.mock('../../run-tasks/run-task.worker.repository.js', () => ({
  resolveWorkerTask: workerTask,
}))
vi.mock('../delivery.milestone-service.js', () => ({
  readRunMilestones: milestoneReader,
}))
vi.mock('../delivery.attempt-service.js', () => ({
  readRunAttempts: attemptReader,
}))

const {
  tenantsMod,
  projectsMod,
  issuesMod,
  repository,
  policyRepository,
  eventWrite,
  sessionsMod,
  wikiWrites,
  admissionMod,
  usageMod,
} = vi.hoisted(() => ({
  usageMod: { recordClientUsage: vi.fn() },
  tenantsMod: { resolveTenant: vi.fn() },
  admissionMod: {
    requireExecutionAdmission: vi.fn(),
    deriveExecutionAdmission: vi.fn(),
  },
  projectsMod: { resolveProject: vi.fn() },
  issuesMod: {
    retrieve: vi.fn(),
    resolveIssue: vi.fn(),
    update: vi.fn(),
    transitionForDelivery: vi.fn(),
  },
  sessionsMod: { resolveTenantSession: vi.fn() },
  repository: {
    getModuleState: vi.fn(),
    saveModuleState: vi.fn(),
    retrieveRunBySourceRef: vi.fn(),
    createNumberedRun: vi.fn(),
    retrieveRun: vi.fn(),
    listRunsByIssue: vi.fn(),
    retrieveRunFinalization: vi.fn(),
    updateRun: vi.fn(),
    reopenCompletedRun: vi.fn(),
    withRunCompletionWrite: vi.fn(),
    completeLockedRun: vi.fn(),
    withExecutionAcceptanceWrite: vi.fn(),
    acceptLockedExecution: vi.fn(),
    acceptanceActor: vi.fn(),
    listChecksByRun: vi.fn(),
    listCriteriaByIssue: vi.fn(),
    retrieveStep: vi.fn(),
    retrieveBrief: vi.fn(),
    updateBrief: vi.fn(),
    retrieveDecision: vi.fn(),
    updateDecision: vi.fn(),
    findDecisionKnowledgeSource: vi.fn(),
    listDependenciesByRun: vi.fn(),
    createDependency: vi.fn(),
    retrieveExecution: vi.fn(),
    listExecutionsByRun: vi.fn(),
    retrieveExecutionBySourceRef: vi.fn(),
    hasLiveBriefAttemptInOtherRun: vi.fn(async () => false),
    hasBriefAttemptInRun: vi.fn(async () => false),
    isPlanCompleted: vi.fn(async () => false),
    createExecution: vi.fn(),
    updateExecutionIfStatus: vi.fn(),
  },
  policyRepository: { ensurePolicy: vi.fn() },
  wikiWrites: {
    writeIssuePlan: vi.fn(),
    createPage: vi.fn(),
    updatePage: vi.fn(),
    removePage: vi.fn(),
    restoreRevision: vi.fn(),
    plansCreate: vi.fn(),
    plansUpdate: vi.fn(),
    plansLinksUpdate: vi.fn(),
    plansCreateWork: vi.fn(),
  },
  eventWrite: {
    emitDeliveryEvent: vi.fn(),
    resolveEventActor: vi.fn(
      (input: {
        acceptedByUserId?: string | null
        acceptedByExecutionId?: string | null
        executionId?: string | null
      }) => {
        if (input.acceptedByUserId)
          return {
            actorType: 'user',
            actorUserId: input.acceptedByUserId,
            actorExecutionId: null,
          }
        if (input.acceptedByExecutionId)
          return {
            actorType: 'execution',
            actorUserId: null,
            actorExecutionId: input.acceptedByExecutionId,
          }
        if (input.executionId)
          return {
            actorType: 'execution',
            actorUserId: null,
            actorExecutionId: input.executionId,
          }
        return {
          actorType: 'system',
          actorUserId: null,
          actorExecutionId: null,
        }
      }
    ),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../issues/index.js', () => issuesMod)
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.usage-records.js', () => ({
  recordClientUsage: usageMod.recordClientUsage,
}))
vi.mock('../delivery.admission.service.js', () => admissionMod)
vi.mock('../delivery.policy-repository.js', () => policyRepository)
vi.mock('../delivery.event-write.js', () => eventWrite)
vi.mock('../../harness-sessions/index.js', () => sessionsMod)
vi.mock('../../plans/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../plans/index.js')>()
  return {
    ...actual,
    writeIssuePlan: wikiWrites.writeIssuePlan,
    create: wikiWrites.plansCreate,
    update: wikiWrites.plansUpdate,
    linksUpdate: wikiWrites.plansLinksUpdate,
    createWork: wikiWrites.plansCreateWork,
  }
})

const service = await import('../delivery.service.js')
const planService = await import('../delivery.plan-service.js')
const executionService = await import('../delivery.execution-service.js')
const aiCatalog = await import('../../ai-catalog/index.js')

const tenant = { id: 'ten_1' }
const issue = { id: 'iss_1', projectId: 'prj_1' }
const CREATED_AT = 1787767200n

function runRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'imprun_1',
    tenantId: tenant.id,
    issueId: issue.id,
    projectId: issue.projectId,
    number: 2,
    title: 'Implement checkout',
    status: 'ready',
    strategy: 'direct',
    baseBranch: 'main',
    workingBranch: null,
    targets: ['apps/876'],
    startedAt: null,
    completedAt: null,
    createdByUserId: null,
    sourceRef: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function checkRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'verchk_1',
    tenantId: tenant.id,
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    executionId: null,
    name: 'typecheck',
    kind: 'typecheck',
    level: 'worker',
    command: 'pnpm typecheck',
    status: 'passed',
    summary: 'ok',
    testCount: null,
    failureCount: null,
    durationMs: null,
    externalUrl: null,
    verifiedAt: CREATED_AT,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function criterionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'acccrt_1',
    tenantId: tenant.id,
    issueId: issue.id,
    description: 'Checkout completes',
    position: 0,
    status: 'passed',
    verifiedAt: CREATED_AT,
    verifiedByUserId: null,
    verifiedByExecutionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function stepRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'impstp_1',
    tenantId: tenant.id,
    runId: 'imprun_1',
    key: 'build-ui',
    title: 'Build UI',
    descriptionMarkdown: 'Build it',
    status: 'planned',
    position: 0,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function decisionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'impdec_1',
    tenantId: tenant.id,
    runId: 'imprun_1',
    stepId: null,
    title: 'Use stripe',
    bodyMarkdown: 'Use Stripe\n\nAlready integrated',
    category: null,
    status: 'proposed',
    supersededById: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function executionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'agex_1',
    tenantId: tenant.id,
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    parentExecutionId: null,
    sourceRef: null,
    harnessSessionId: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: null,
    modelKey: null,
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    status: 'running',
    startedAt: CREATED_AT,
    finishedAt: null,
    exitCode: null,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportResult: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  acceptancePolicy.checkAcceptance.mockResolvedValue({
    data: null,
    error: null,
  })
  statusCascade.findOpenDecisionBlockersForBrief.mockResolvedValue([])
  statusCascade.cascadeBriefExecutionBoundSafely.mockResolvedValue(null)
  // Admission itself is covered in delivery.admission.service.test.ts; these
  // service tests assume an admitted subject unless denying explicitly.
  admissionMod.requireExecutionAdmission.mockResolvedValue(null)
  policyRepository.ensurePolicy.mockResolvedValue({
    trackingMode: 'standard',
    planPolicy: 'on-demand',
    reportPolicy: 'all-executions',
    verificationPolicy: 'recommended',
    docsImpactPolicy: 'required',
    reconciliationPolicy: 'required',
    developmentLinkPolicy: 'when-known',
  })
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  issuesMod.retrieve.mockResolvedValue({ data: issue, error: null })
  issuesMod.resolveIssue.mockResolvedValue(issue)
  issuesMod.update.mockResolvedValue({ data: issue, error: null })
  issuesMod.transitionForDelivery.mockResolvedValue({
    data: { ...issue, status: 'done' },
    error: null,
  })
  repository.listChecksByRun.mockResolvedValue([])
  repository.listCriteriaByIssue.mockResolvedValue([])
  repository.getModuleState.mockResolvedValue(null)
  repository.retrieveRunBySourceRef.mockResolvedValue(null)
  repository.retrieveExecutionBySourceRef.mockResolvedValue(null)
  sessionsMod.resolveTenantSession.mockResolvedValue(null)
  repository.withExecutionAcceptanceWrite.mockImplementation(
    async (_tenant, _run, _execution, operation) =>
      operation({
        run: await repository.retrieveRun(),
        execution: await repository.retrieveExecution(),
        recordEvent: vi.fn(async () => {}),
        actor: repository.acceptanceActor,
        accept: repository.acceptLockedExecution,
      })
  )
  repository.withRunCompletionWrite.mockImplementation(
    async (_tenant, _run, operation) =>
      operation({
        run: await repository.retrieveRun(),
        state: async (scope: string) => {
          expect(scope).toBe('tracking')
          return {
            run: await repository.retrieveRun(),
            checks: (await repository.listChecksByRun()) ?? [],
            criteria: (await repository.listCriteriaByIssue()) ?? [],
            executions: [],
            reports: [],
          }
        },
        issue: { id: issue.id, status: 'in-progress' },
        issueTransaction: {},
        hasCompetingRun: async () => false,
        hasLiveRuntime: async () => false,
        complete: repository.completeLockedRun,
      })
  )
})

describe('Runs', () => {
  it('allows operator inspection of disabled delivery without enabling it or changing product behavior', async () => {
    const run = runRow()
    repository.getModuleState.mockResolvedValue({ isEnabled: false })
    repository.retrieveRun.mockResolvedValue(run)
    repository.listRunsByIssue.mockResolvedValue([run])
    expect((await service.retrieveRun('org_1', run.id)).error?.code).toBe(
      'projects/delivery-disabled'
    )
    expect((await service.listRuns('org_1', issue.id)).error?.code).toBe(
      'projects/delivery-disabled'
    )
    expect(
      (await service.retrieveRun('org_1', run.id, 'operator')).data?.id
    ).toBe(run.id)
    expect(
      (await service.listRuns('org_1', issue.id, 'operator')).data?.[0]?.id
    ).toBe(run.id)
    expect(repository.getModuleState).toHaveBeenCalledTimes(2)
    expect(repository.retrieveRun).toHaveBeenCalledWith(tenant.id, run.id)
  })
  it('projects earned milestones on Run retrieval and list reads', async () => {
    const run = runRow()
    const milestones = [
      {
        kind: 'plan-posted',
        at: 10,
        source: { type: 'run-task', id: 'task', url: '/tasks/task' },
      },
    ]
    repository.retrieveRun.mockResolvedValue(run)
    repository.listRunsByIssue.mockResolvedValue([run])
    milestoneReader.mockResolvedValue(new Map([[run.id, milestones]]))
    const attempts = [
      {
        issueId: issue.id,
        executionId: 'worker',
        number: 1,
        outcome: 'partial',
        briefId: null,
      },
    ]
    attemptReader.mockResolvedValue(new Map([[run.id, attempts]]))
    expect((await service.retrieveRun('org_1', run.id)).data?.attempts).toEqual(
      attempts
    )
    expect(
      (await service.listRuns('org_1', issue.id)).data?.[0]?.attempts
    ).toEqual(attempts)
    expect(
      (await service.retrieveRun('org_1', run.id)).data?.milestones
    ).toEqual(milestones)
    expect(
      (await service.listRuns('org_1', issue.id)).data?.[0]?.milestones
    ).toEqual(milestones)
  })
  it('rejects declared waits outside the four-hour bound before writing', async () => {
    const result = await service.updateRun('org_1', 'imprun_1', {
      declaredWait: {
        reason: 'Waiting on CI',
        expectedUntil: Math.floor(Date.now() / 1000) + 14401,
      },
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.updateRun).not.toHaveBeenCalled()
  })
  it('refuses a jump from ready to verifying', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await service.updateRun('org_1', 'imprun_1', {
      status: 'verifying',
    })
    expect(result.error?.code).toBe('projects/invalid-run-transition')
    expect(repository.updateRun).not.toHaveBeenCalled()
  })
  it('reopens a Run that completed with unfinished Briefs (PROJ-266)', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'completed' }))
    repository.reopenCompletedRun.mockResolvedValueOnce(
      runRow({ status: 'implementing' })
    )
    const result = await service.updateRun('org_1', 'imprun_1', {
      status: 'implementing',
    })
    expect(result.data?.status).toBe('implementing')
    expect(repository.reopenCompletedRun).toHaveBeenCalledWith(
      expect.any(String),
      'imprun_1',
      expect.objectContaining({ executionId: null })
    )

    repository.reopenCompletedRun.mockResolvedValueOnce(null)
    const finished = await service.updateRun('org_1', 'imprun_1', {
      status: 'implementing',
    })
    expect(finished.error?.code).toBe('projects/run-immutable')
  })
  it.each(['completed', 'canceled', 'failed'])(
    'keeps %s runs immutable',
    async (status) => {
      repository.retrieveRun.mockResolvedValue(runRow({ status }))
      const result = await service.updateRun('org_1', 'imprun_1', {
        status: 'planning',
      })
      expect(result.error?.code).toBe('projects/run-immutable')
      expect(repository.updateRun).not.toHaveBeenCalled()
    }
  )
  it('blocks completion of an unstarted Run even with resolved evidence', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'planning' }))
    repository.listChecksByRun.mockResolvedValue([])
    repository.listCriteriaByIssue.mockResolvedValue([])
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      { result: 'completed', completionSummary: 'Work verified.' },
      'user_1'
    )
    expect(result.error?.code).toBe('projects/invalid-run-transition')
    expect(repository.completeLockedRun).not.toHaveBeenCalled()
  })
  it('numbers a new run from its issue', async () => {
    repository.createNumberedRun.mockResolvedValue(runRow())
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement checkout',
    })
    expect(result.error).toBeNull()
    expect(result.data?.run.number).toBe(2)
    expect(result.data?.created).toBe(true)
    expect(repository.createNumberedRun).toHaveBeenCalledWith(
      expect.objectContaining({
        issueId: issue.id,
        projectId: issue.projectId,
        trackingPolicySnapshot: JSON.stringify({
          trackingMode: 'standard',
          planPolicy: 'on-demand',
          reportPolicy: 'all-executions',
          verificationPolicy: 'recommended',
          docsImpactPolicy: 'required',
          docsEnforcementPolicy: 'advisory',
          reconciliationPolicy: 'required',
          developmentLinkPolicy: 'when-known',
        }),
      })
    )
    expect(eventWrite.emitDeliveryEvent).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({
        eventType: 'run.created',
        subjectType: 'run',
      })
    )
    expect(issuesMod.update).not.toHaveBeenCalled()
  })
  it('auto-assigns the Issue through issues.update when a Run starts with a creator', async () => {
    repository.createNumberedRun.mockResolvedValue(
      runRow({ id: 'imprun_auto', createdByUserId: 'usr_launcher' })
    )
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement automatic assignee',
      createdByUserId: 'usr_launcher',
    })
    expect(result.error).toBeNull()
    expect(issuesMod.update).toHaveBeenCalledTimes(1)
    expect(issuesMod.update).toHaveBeenCalledWith(
      'org_1',
      issue.id,
      {},
      expect.objectContaining({
        actor: { type: 'system' },
        createSource: 'api',
        autoAssign: {
          reason: 'run-started',
          runId: 'imprun_auto',
          runCreatorUserId: 'usr_launcher',
        },
      })
    )
  })
  it('passes Run creator and root execution context to transitionForDelivery when Run enters implementing', async () => {
    const tx = { transactionClient: {} }
    repository.retrieveRun.mockResolvedValue(
      runRow({
        id: 'imprun_impl',
        status: 'ready',
        createdByUserId: 'usr_launcher',
      })
    )
    repository.listExecutionsByRun.mockResolvedValue([
      {
        id: 'agex_root',
        runId: 'imprun_impl',
        parentExecutionId: null,
        status: 'running',
        role: 'orchestrator',
      },
    ])
    repository.updateRun.mockImplementation(
      async (_tenantId, _runId, _from, _data, beforeCommit) => {
        const ok = await beforeCommit?.(tx)
        return ok ? runRow({ id: 'imprun_impl', status: 'implementing' }) : null
      }
    )
    const result = await service.updateRun('org_1', 'imprun_impl', {
      status: 'implementing',
    })
    expect(result.error).toBeNull()
    expect(issuesMod.transitionForDelivery).toHaveBeenCalledWith(
      'org_1',
      issue.id,
      'started',
      tx,
      null,
      { type: 'agent', id: 'agex_root' },
      {
        reason: 'run-started',
        runId: 'imprun_impl',
        sessionId: 'agex_root',
        runCreatorUserId: 'usr_launcher',
      }
    )
  })
  it('preserves explicit Docs enforcement opt-ins in the run snapshot', async () => {
    policyRepository.ensurePolicy.mockResolvedValue({
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'all-executions',
      verificationPolicy: 'recommended',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'required-for-health',
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
    })
    repository.createNumberedRun.mockResolvedValue(runRow())
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement checkout',
    })
    expect(result.error).toBeNull()
    expect(repository.createNumberedRun).toHaveBeenCalledWith(
      expect.objectContaining({
        trackingPolicySnapshot: JSON.stringify({
          trackingMode: 'standard',
          planPolicy: 'on-demand',
          reportPolicy: 'all-executions',
          verificationPolicy: 'recommended',
          docsImpactPolicy: 'required',
          docsEnforcementPolicy: 'required-for-health',
          reconciliationPolicy: 'required',
          developmentLinkPolicy: 'when-known',
        }),
      })
    )
  })

  it('emits run.status-changed on a status update', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'ready' }))
    repository.updateRun.mockResolvedValue(runRow({ status: 'implementing' }))
    const result = await service.updateRun('org_1', 'imprun_1', {
      status: 'implementing',
    })
    expect(result.error).toBeNull()
    expect(eventWrite.emitDeliveryEvent).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({
        eventType: 'run.status-changed',
        metadata: { fromStatus: 'ready', toStatus: 'implementing' },
      })
    )
  })

  it('never writes plan state while transitioning run lifecycle', async () => {
    const plansModule = await import('../../plans/index.js')
    expect(vi.isMockFunction(plansModule.writeIssuePlan)).toBe(true)
    const transitions = [
      ['ready', 'implementing'],
      ['implementing', 'verifying'],
      ['verifying', 'blocked'],
      ['blocked', 'verifying'],
    ] as const
    for (const [from, to] of transitions) {
      repository.retrieveRun.mockResolvedValue(runRow({ status: from }))
      repository.updateRun.mockResolvedValue(runRow({ status: to }))
      const result = await service.updateRun('org_1', 'imprun_1', {
        status: to,
      })
      expect(result.error).toBeNull()
    }
    expect(repository.updateRun).toHaveBeenCalledTimes(transitions.length)
    for (const spy of Object.values(wikiWrites)) {
      expect(spy).not.toHaveBeenCalled()
    }
  })

  it('returns the existing run for a repeated sourceRef', async () => {
    repository.retrieveRunBySourceRef.mockResolvedValue(runRow())
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement checkout',
      sourceRef: 'import-123',
    })
    expect(result.error).toBeNull()
    expect(result.data?.created).toBe(false)
    expect(repository.createNumberedRun).not.toHaveBeenCalled()
  })

  it('replays creation after its superseded predecessor became terminal', async () => {
    repository.retrieveRunBySourceRef.mockResolvedValue(runRow())
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'completed' }))
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Continue implementation',
      sourceRef: 'follow-up-123',
      supersedesRunId: 'imprun_previous',
    })
    expect(result.error).toBeNull()
    expect(result.data?.created).toBe(false)
    expect(repository.createNumberedRun).not.toHaveBeenCalled()
  })

  it('rejects updates to completed runs', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'completed' }))
    const result = await service.updateRun('org_1', 'imprun_1', {
      title: 'Changed',
    })
    expect(result.error?.code).toBe('projects/run-immutable')
  })

  it('requires the completion endpoint for status transitions', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await service.updateRun('org_1', 'imprun_1', {
      status: 'completed',
    })
    expect(result.error?.code).toBe('projects/completion-blocked')
  })

  it('allows recommended pending checks while preserving advisory evidence', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'verifying' }))
    repository.listChecksByRun.mockResolvedValue([
      checkRow({ status: 'pending' }),
    ])
    repository.listCriteriaByIssue.mockResolvedValue([criterionRow()])
    repository.completeLockedRun.mockResolvedValue(
      runRow({ status: 'completed' })
    )
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      { result: 'completed', completionSummary: 'Work verified.' },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(repository.completeLockedRun).toHaveBeenCalledWith(
      expect.any(BigInt),
      expect.objectContaining({
        verificationSnapshot: expect.objectContaining({ outcome: 'not-run' }),
      })
    )
  })

  it('completes with its active root Execution as the finalizer', async () => {
    const run = runRow({ status: 'verifying' })
    repository.retrieveRun.mockResolvedValue(run)
    repository.listChecksByRun.mockResolvedValue([])
    repository.listCriteriaByIssue.mockResolvedValue([])
    repository.withRunCompletionWrite.mockImplementationOnce(
      async (_tenant, _run, operation) =>
        operation({
          run,
          state: async () => ({
            run,
            checks: (await repository.listChecksByRun()) ?? [],
            criteria: (await repository.listCriteriaByIssue()) ?? [],
            executions: [
              {
                id: 'root',
                status: 'running',
                role: 'implementer',
                parentExecutionId: null,
              },
            ],
            reports: [],
          }),
          issue: { id: issue.id, status: 'in-progress' },
          issueTransaction: {},
          hasCompetingRun: async () => false,
          hasLiveRuntime: async () => false,
          complete: repository.completeLockedRun,
        })
    )
    repository.completeLockedRun.mockResolvedValue(
      runRow({ status: 'completed' })
    )
    repository.retrieveExecution.mockResolvedValue({
      id: 'root',
      runId: 'imprun_1',
      parentExecutionId: null,
      role: 'implementer',
    })

    const result = await service.completeRun('org_1', 'imprun_1', {
      result: 'completed',
      completionSummary: 'Verified and reconciled.',
      finalizingExecutionId: 'root',
    })

    expect(result.error).toBeNull()
    expect(repository.completeLockedRun).toHaveBeenCalledOnce()
  })

  it('rejects a foreign finalizer and an unattributed completion', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'verifying' }))
    repository.retrieveExecution.mockResolvedValue({
      id: 'root',
      runId: 'imprun_other',
    })
    const foreign = await service.completeRun('org_1', 'imprun_1', {
      result: 'completed',
      completionSummary: 'Verified and reconciled.',
      finalizingExecutionId: 'root',
    })
    expect(foreign.error?.code).toBe('projects/execution-not-found')

    repository.retrieveExecution.mockResolvedValue(null)
    const unattributed = await service.completeRun('org_1', 'imprun_1', {
      result: 'completed',
      completionSummary: 'Verified and reconciled.',
    })
    expect(unattributed.error?.code).toBe('projects/execution-required')
    expect(repository.completeLockedRun).not.toHaveBeenCalled()
  })

  it('still blocks other active Executions when the root finalizes the Run', async () => {
    const run = runRow({ status: 'verifying' })
    repository.retrieveRun.mockResolvedValue(run)
    repository.listChecksByRun.mockResolvedValue([])
    repository.listCriteriaByIssue.mockResolvedValue([])
    repository.withRunCompletionWrite.mockImplementationOnce(
      async (_tenant, _run, operation) =>
        operation({
          run,
          state: async () => ({
            run,
            checks: (await repository.listChecksByRun()) ?? [],
            criteria: (await repository.listCriteriaByIssue()) ?? [],
            executions: [
              {
                id: 'root',
                status: 'running',
                role: 'implementer',
                parentExecutionId: null,
              },
              {
                id: 'worker',
                status: 'running',
                role: 'implementer',
                parentExecutionId: 'root',
              },
            ],
            reports: [],
          }),
          issue: { id: issue.id, status: 'in-progress' },
          issueTransaction: {},
          hasCompetingRun: async () => false,
          hasLiveRuntime: async () => false,
          complete: repository.completeLockedRun,
        })
    )

    repository.retrieveExecution.mockResolvedValue({
      id: 'root',
      runId: 'imprun_1',
      parentExecutionId: null,
      role: 'implementer',
    })
    const result = await service.completeRun('org_1', 'imprun_1', {
      result: 'completed',
      completionSummary: 'Verified and reconciled.',
      finalizingExecutionId: 'root',
    })

    expect(result.error?.code).toBe('projects/completion-blocked')
    expect(repository.completeLockedRun).not.toHaveBeenCalled()
  })

  it('blocks successful completion while criteria are unverified', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'verifying' }))
    repository.listChecksByRun.mockResolvedValue([checkRow()])
    repository.listCriteriaByIssue.mockResolvedValue([
      criterionRow({ status: 'pending' }),
    ])
    repository.completeLockedRun.mockResolvedValue(
      runRow({ status: 'completed' })
    )
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      { result: 'completed', completionSummary: 'Work verified.' },
      'user_1'
    )
    expect(result.error?.code).toBe('projects/completion-blocked')
    expect(repository.completeLockedRun).not.toHaveBeenCalled()
  })

  it('allows partial termination under strict policy with missing evidence', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'verifying' }))
    repository.withRunCompletionWrite.mockImplementationOnce(
      async (_tenant, _run, operation) =>
        operation({
          run: await repository.retrieveRun(),
          state: async () => ({
            run: await repository.retrieveRun(),
            policy: {
              trackingMode: 'strict',
              planPolicy: 'required',
              reportPolicy: 'all-executions',
              verificationPolicy: 'required',
              docsImpactPolicy: 'required',
              reconciliationPolicy: 'required',
              developmentLinkPolicy: 'when-known',
            },
            checks: (await repository.listChecksByRun()) ?? [],
            criteria: (await repository.listCriteriaByIssue()) ?? [],
            executions: [
              {
                id: 'agex_1',
                status: 'completed',
                role: 'implementer',
                parentExecutionId: null,
              },
            ],
            reports: [],
          }),
          issue: { id: issue.id, status: 'in-progress' },
          issueTransaction: {},
          hasCompetingRun: async () => false,
          hasLiveRuntime: async () => false,
          complete: repository.completeLockedRun,
        })
    )
    repository.completeLockedRun.mockResolvedValueOnce(
      runRow({ status: 'completed' })
    )
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      { result: 'partial', completionSummary: 'Required evidence remains.' },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('completed')
  })

  it('completes when checks pass and criteria are satisfied', async () => {
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'verifying' }))
    repository.listChecksByRun.mockResolvedValue([
      checkRow(),
      checkRow({ id: 'verchk_2', status: 'waived' }),
    ])
    repository.listCriteriaByIssue.mockResolvedValue([
      criterionRow(),
      criterionRow({ id: 'acccrt_2', status: 'waived' }),
    ])
    repository.completeLockedRun.mockResolvedValue(
      runRow({ status: 'completed' })
    )
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      { result: 'completed', completionSummary: 'Work verified.' },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(repository.completeLockedRun).toHaveBeenCalledWith(
      expect.any(BigInt),
      expect.objectContaining({
        result: 'completed',
        completionSummary: 'Work verified.',
      })
    )
    expect(result.data?.status).toBe('completed')
    // Lifecycle events are persisted by the transaction, not emitted again by the service.
    expect(eventWrite.emitDeliveryEvent).not.toHaveBeenCalled()
  })

  it('records the declared result distinctly from tracking health', async () => {
    repository.retrieveRun.mockResolvedValue(
      runRow({
        status: 'verifying',
        trackingPolicySnapshot: JSON.stringify(
          buildRunPolicySnapshot({
            trackingMode: 'standard',
            planPolicy: 'on-demand',
            reportPolicy: 'all-executions',
          })
        ),
      })
    )
    repository.listChecksByRun.mockResolvedValue([checkRow()])
    repository.listCriteriaByIssue.mockResolvedValue([criterionRow()])
    repository.completeLockedRun.mockResolvedValue(
      runRow({ status: 'completed' })
    )
    const result = await service.completeRun(
      'org_1',
      'imprun_1',
      {
        result: 'partial',
        completionSummary: 'Shipped behind a flag; docs pending.',
      },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(repository.completeLockedRun).toHaveBeenCalledWith(
      expect.any(BigInt),
      expect.objectContaining({
        result: 'partial',
        completionSummary: 'Shipped behind a flag; docs pending.',
      })
    )
  })

  it('requires a result and summary for newly snapshotted v2 Runs', async () => {
    repository.retrieveRun.mockResolvedValue(
      runRow({
        status: 'verifying',
        trackingPolicySnapshot: JSON.stringify(
          buildRunPolicySnapshot({
            trackingMode: 'standard',
            planPolicy: 'on-demand',
            reportPolicy: 'all-executions',
          })
        ),
      })
    )
    repository.listChecksByRun.mockResolvedValue([])
    repository.listCriteriaByIssue.mockResolvedValue([])
    for (const declaration of [
      {},
      { result: 'completed' },
      { result: 'partial', completionSummary: '  ' },
    ] as const) {
      const result = await service.completeRun(
        'org_1',
        'imprun_1',
        declaration,
        'user_1'
      )
      expect(result.error?.code).toBe('projects/invalid-request')
    }
    expect(repository.completeLockedRun).not.toHaveBeenCalled()
  })

  it('returns delivery-disabled when the module is off', async () => {
    repository.getModuleState.mockResolvedValue({
      id: 'orgmod_1',
      tenantId: tenant.id,
      module: 'delivery',
      isEnabled: false,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement checkout',
    })
    expect(result.error?.code).toBe('projects/delivery-disabled')
  })
})

describe('dependencies', () => {
  it('rejects edges that close a cycle', () => {
    const edges = [{ fromType: 'step', fromId: 'b', toType: 'step', toId: 'a' }]
    expect(planService.wouldCreateCycle(edges, 'step', 'a', 'step', 'b')).toBe(
      true
    )
    expect(planService.wouldCreateCycle(edges, 'step', 'a', 'step', 'a')).toBe(
      true
    )
    expect(planService.wouldCreateCycle(edges, 'step', 'c', 'step', 'b')).toBe(
      false
    )
  })

  it('returns dependency-cycle for a cyclic edge', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveStep.mockImplementation((tenantId: string, id: string) =>
      Promise.resolve(stepRow({ id, runId: 'imprun_1' }))
    )
    repository.listDependenciesByRun.mockResolvedValue([
      {
        id: 'impdep_1',
        tenantId: tenant.id,
        runId: 'imprun_1',
        fromType: 'step',
        fromId: 'impstp_2',
        toType: 'step',
        toId: 'impstp_1',
        createdAt: CREATED_AT,
      },
    ])
    const result = await planService.createDependency('org_1', 'imprun_1', {
      fromType: 'step',
      fromId: 'impstp_1',
      toType: 'step',
      toId: 'impstp_2',
    })
    expect(result.error?.code).toBe('projects/dependency-cycle')
  })
})

describe('decisions', () => {
  it('requires supersededById when superseding', async () => {
    repository.retrieveDecision.mockResolvedValue(
      decisionRow({ status: 'accepted' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await planService.updateDecision('org_1', 'impdec_1', {
      status: 'superseded',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
  })
})

describe('executions', () => {
  it('records an explicit human acceptance actor', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.acceptLockedExecution.mockResolvedValue(
      executionRow({
        accepted: true,
        acceptedAt: CREATED_AT,
        acceptedByUserId: 'user',
      })
    )
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByUserId: 'user',
    })
    expect(result.data).toMatchObject({
      accepted: true,
      acceptedAt: Number(CREATED_AT),
      acceptedByUserId: 'user',
      acceptedByExecutionId: null,
    })
    expect(repository.acceptLockedExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        acceptedByUserId: 'user',
        acceptedByExecutionId: null,
      })
    )
  })
  it('records a same-run execution acceptance actor', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.acceptanceActor.mockResolvedValue(
      executionRow({ id: 'orchestrator' })
    )
    repository.acceptLockedExecution.mockResolvedValue(
      executionRow({ accepted: true, acceptedByExecutionId: 'orchestrator' })
    )
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByExecutionId: 'orchestrator',
    })
    expect(result.error).toBeNull()
    expect(repository.acceptanceActor).toHaveBeenCalledWith('orchestrator')
    expect(repository.acceptLockedExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        acceptedByUserId: null,
        acceptedByExecutionId: 'orchestrator',
      })
    )
  })
  it('emits execution.created on create', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(executionRow())
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
    })
    expect(result.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        event: expect.objectContaining({ eventType: 'execution.created' }),
      })
    )
  })

  it('links a launched worker to its parent task, inheriting its issue and retaining Brief/Step links', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(executionRow())
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveStep.mockResolvedValue({ id: 'step', runId: 'imprun_1' })
    repository.retrieveBrief.mockResolvedValue({
      id: 'brief',
      runId: 'imprun_1',
    })
    workerTask.mockResolvedValue({ id: 'task', issueId: 'iss_child' })
    issuesMod.resolveIssue.mockResolvedValue({
      id: 'iss_child',
      projectId: runRow().projectId,
    })
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      taskId: 'task',
      parentExecutionId: 'parent',
      stepId: 'step',
      briefId: 'brief',
    })
    expect(result.error).toBeNull()
    expect(workerTask).toHaveBeenCalledWith(
      expect.any(String),
      'imprun_1',
      'parent',
      'task'
    )
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task',
        assignedIssueId: 'iss_child',
        stepId: 'step',
        briefId: 'brief',
      })
    )
    workerTask.mockResolvedValue(null)
    expect(
      (
        await executionService.createExecution('org_1', 'imprun_1', {
          role: 'implementer',
          taskId: 'foreign',
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })

  it('assigns a same-project issue to a child execution on the existing Run', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(executionRow())
    issuesMod.resolveIssue.mockResolvedValue({
      id: 'iss_child',
      projectId: runRow().projectId,
      deletedAt: null,
      archivedAt: null,
    })
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      issueId: 'PROJ-42',
    })
    expect(result.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: 'imprun_1',
        assignedIssueId: 'iss_child',
      })
    )
    issuesMod.resolveIssue.mockResolvedValue({
      id: 'iss_other',
      projectId: 'other',
      deletedAt: null,
      archivedAt: null,
    })
    expect(
      (
        await executionService.createExecution('org_1', 'imprun_1', {
          role: 'implementer',
          issueId: 'OTHER-1',
        })
      ).error
    ).toMatchObject({ code: 'projects/invalid-request', param: 'issueId' })
  })

  it('emits execution.accepted with the acceptance actor', async () => {
    const recordEvent = vi.fn(async () => {})
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.withExecutionAcceptanceWrite.mockImplementationOnce(
      async (_tenant, _run, _execution, operation) =>
        operation({
          run: runRow(),
          execution: executionRow(),
          recordEvent,
          actor: repository.acceptanceActor,
          accept: repository.acceptLockedExecution,
        })
    )
    repository.acceptLockedExecution.mockResolvedValue(
      executionRow({ accepted: true, acceptedByUserId: 'user' })
    )
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByUserId: 'user',
    })
    expect(result.error).toBeNull()
    expect(recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'execution.accepted',
        actorType: 'user',
        actorUserId: 'user',
      })
    )
  })

  it('rejects simultaneous human and execution acceptance actors', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByUserId: 'user',
      acceptedByExecutionId: 'orchestrator',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.acceptLockedExecution).not.toHaveBeenCalled()
  })
  it('rejects an acceptance actor outside the run/tenant scope', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.acceptanceActor.mockResolvedValue(null)
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByExecutionId: 'foreign',
    })
    expect(result.error?.code).toBe(
      'projects/execution-acceptance-actor-invalid'
    )
    expect(repository.acceptLockedExecution).not.toHaveBeenCalled()
  })
  it('does not invent an actor or timestamp for historical acceptance', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ accepted: true })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByUserId: 'new-user',
    })
    expect(result.data).toMatchObject({
      accepted: true,
      acceptedAt: null,
      acceptedByUserId: null,
      acceptedByExecutionId: null,
    })
    expect(repository.acceptLockedExecution).not.toHaveBeenCalled()
  })
  it('rejects self-parenting before any lookup', async () => {
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'agex_1',
      'agex_1'
    )
    expect(error?.code).toBe('projects/execution-parent-cycle')
    expect(repository.retrieveExecution).not.toHaveBeenCalled()
  })

  it('does not resolve a parent outside the tenant', async () => {
    repository.retrieveExecution.mockResolvedValue(null)
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'child',
      'foreign'
    )
    expect(error?.code).toBe('projects/execution-not-found')
    expect(repository.retrieveExecution).toHaveBeenCalledWith(
      tenant.id,
      'foreign'
    )
  })

  it('allows an execution parent from a different run', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ runId: 'other-run' })
    )
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'child',
      'agex_1'
    )
    expect(error).toBeNull()
  })

  it('rejects a cycle anywhere in the ancestry', async () => {
    repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
      executionRow({ id, parentExecutionId: id === 'a' ? 'b' : 'a' })
    )
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'child',
      'a'
    )
    expect(error?.code).toBe('projects/execution-parent-cycle')
    expect(repository.retrieveExecution).toHaveBeenCalledTimes(2)
  })

  it('allows nested ancestors across runs in the same tenant', async () => {
    repository.retrieveExecution
      .mockResolvedValueOnce(executionRow({ id: 'a', parentExecutionId: 'b' }))
      .mockResolvedValueOnce(executionRow({ id: 'b', runId: 'foreign-run' }))
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'child',
      'a'
    )
    expect(error).toBeNull()
  })

  it('accepts a valid nested delegation chain', async () => {
    repository.retrieveExecution
      .mockResolvedValueOnce(executionRow({ id: 'a', parentExecutionId: 'b' }))
      .mockResolvedValueOnce(executionRow({ id: 'b', parentExecutionId: null }))
    const error = await executionService.validateExecutionParent(
      tenant.id,
      'imprun_1',
      'child',
      'a'
    )
    expect(error).toBeNull()
    expect(repository.retrieveExecution.mock.calls).toEqual([
      [tenant.id, 'a'],
      [tenant.id, 'b'],
    ])
  })

  it('resolves depth 0 for root executions', async () => {
    const resolved = await executionService.resolveDelegationDepth(
      tenant.id,
      'imprun_1',
      'child',
      null
    )
    expect(resolved).toEqual({ depth: 0 })
    expect(repository.retrieveExecution).not.toHaveBeenCalled()
  })

  it('derives child depth from the stored parent depth', async () => {
    repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
      executionRow({
        id,
        delegationDepth: id === 'a' ? 2 : 0,
        parentExecutionId: id === 'a' ? 'b' : null,
      })
    )
    const resolved = await executionService.resolveDelegationDepth(
      tenant.id,
      'imprun_1',
      'child',
      'a'
    )
    expect(resolved).toEqual({ depth: 3 })
  })

  it('does not undercount migrated ancestry with default stored depths', async () => {
    const ancestors = ['a', 'b', 'c', 'd', 'e']
    repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
      executionRow({
        id,
        delegationDepth: 0,
        parentExecutionId: ancestors[ancestors.indexOf(id) + 1] ?? null,
      })
    )
    const resolved = await executionService.resolveDelegationDepth(
      tenant.id,
      'imprun_1',
      'child',
      'a'
    )
    expect(resolved).toEqual({ depth: 5 })
  })

  it('stores delegation depth and emits execution.delegated for children', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecution.mockResolvedValue(
      executionRow({
        id: 'parent',
        delegationDepth: 1,
        parentExecutionId: null,
      })
    )
    repository.createExecution.mockResolvedValue(
      executionRow({ id: 'child', parentExecutionId: 'parent' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      parentExecutionId: 'parent',
    })
    expect(result.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        parentExecutionId: 'parent',
        delegationDepth: 2,
        event: expect.objectContaining({
          eventType: 'execution.created',
          metadata: expect.objectContaining({
            parentExecutionId: 'parent',
            delegationDepth: 2,
          }),
        }),
      })
    )
    expect(eventWrite.emitDeliveryEvent).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({
        eventType: 'execution.delegated',
        subjectType: 'execution',
        metadata: expect.objectContaining({
          parentExecutionId: 'parent',
          delegationDepth: 2,
        }),
      })
    )
  })

  it('rejects delegation beyond the maximum depth', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecution.mockResolvedValue(
      executionRow({
        id: 'parent',
        delegationDepth: 4,
        parentExecutionId: null,
      })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      parentExecutionId: 'parent',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/execution-max-depth')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('enforces the Run delegation depth and permits a configured higher limit', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({
        id: 'parent',
        delegationDepth: 2,
        parentExecutionId: null,
      })
    )
    repository.retrieveRun.mockResolvedValue(runRow({ delegationMaxDepth: 2 }))
    const rejected = await executionService.createExecution(
      'org_1',
      'imprun_1',
      { role: 'orchestrator', parentExecutionId: 'parent' }
    )
    expect(rejected.error?.code).toBe('projects/execution-max-depth')
    repository.retrieveRun.mockResolvedValue(runRow({ delegationMaxDepth: 3 }))
    repository.createExecution.mockResolvedValue(
      executionRow({ id: 'child', parentExecutionId: 'parent' })
    )
    const accepted = await executionService.createExecution(
      'org_1',
      'imprun_1',
      { role: 'orchestrator', parentExecutionId: 'parent' }
    )
    expect(accepted.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({ delegationDepth: 3 })
    )
  })

  it.each(['completed', 'failed', 'canceled', 'quota-exhausted', 'killed'])(
    'cannot restart a terminal %s execution',
    async (status) => {
      repository.retrieveExecution.mockResolvedValue(executionRow({ status }))
      repository.retrieveRun.mockResolvedValue(runRow())
      const result = await executionService.updateExecution('org_1', 'agex_1', {
        status: 'running',
      })
      expect(result.error?.code).toBe('projects/invalid-execution-transition')
      expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
    }
  )

  it('never overwrites an outcome the worker already recorded', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'completed', sessionOutcome: 'completed' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(executionRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
      outcome: 'failed',
    })
    expect(result.error).toBeNull()
    expect(
      repository.updateExecutionIfStatus.mock.calls[0]![3]
    ).not.toHaveProperty('sessionOutcome')
  })
  it('records a supervisor outcome when none was set', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'running', sessionOutcome: null })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(executionRow())
    await executionService.updateExecution('org_1', 'agex_1', {
      status: 'failed',
      outcome: 'failed',
    })
    expect(repository.updateExecutionIfStatus.mock.calls[0]![3]).toMatchObject({
      sessionOutcome: 'failed',
    })
  })
  it('sanitizes and caps a termination reason from the supervisor', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(executionRow())
    await executionService.updateExecution('org_1', 'agex_1', {
      terminationReason: `crashed: boom sk-abcdefghijklmnopqrstuvwxyz123456 ${'x'.repeat(900)}`,
    })
    const reason = repository.updateExecutionIfStatus.mock.calls[0]![3]
      .terminationReason as string
    expect(reason).toMatch(/^crashed: boom/)
    expect(reason).not.toContain('sk-abcdefghijklmnop')
    expect(reason.length).toBeLessThanOrEqual(160)
    await executionService.updateExecution('org_1', 'agex_1', {
      terminationReason: 'auto-ended: forged',
    })
    expect(
      repository.updateExecutionIfStatus.mock.calls[1]![3].terminationReason
    ).toMatch(/^canceled/)
  })
  it('automates a missing start timestamp', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'queued', startedAt: null })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(executionRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'running',
    })
    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'queued',
      expect.objectContaining({
        status: 'running',
        startedAt: expect.any(BigInt),
      }),
      expect.arrayContaining([
        expect.objectContaining({ eventType: 'execution.started' }),
      ]),
      null
    )
  })

  it('does not overwrite a terminal finish on an identical status retry', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'completed', finishedAt: CREATED_AT })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ status: 'completed', finishedAt: CREATED_AT })
    )
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
      finishedAt: null,
      startedAt: null,
    })
    expect(result.error).toBeNull()
    const patch = repository.updateExecutionIfStatus.mock.calls[0][3]
    expect(patch).not.toHaveProperty('finishedAt')
    expect(patch).not.toHaveProperty('startedAt')
  })

  it('allows the active root Execution to finish after its Run completes', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'running', parentExecutionId: null })
    )
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'completed' }))
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ status: 'completed', parentExecutionId: null })
    )

    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
    })

    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'running',
      expect.objectContaining({ status: 'completed' }),
      expect.anything(),
      null
    )
  })

  it('rejects non-finalization writes to an Execution after its Run completes', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'running', parentExecutionId: null })
    )
    repository.retrieveRun.mockResolvedValue(runRow({ status: 'completed' }))

    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
      rawModelIdentifier: 'gpt-6.1-sol',
    })

    expect(result.error?.code).toBe('projects/run-immutable')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('refuses a conflicting concurrent status write', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(null)
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
    })
    expect(result.error?.code).toBe('projects/invalid-execution-transition')
  })

  it('fails guarded updates with 409 when the execution moved', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(null)
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      status: 'completed',
      expectedUpdatedAt: 1791824000,
    })
    expect(result.error?.code).toBe('projects/execution-update-conflict')
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      'ten_1',
      'agex_1',
      expect.any(String),
      expect.objectContaining({ status: 'completed' }),
      expect.anything(),
      expect.any(BigInt)
    )
  })

  it('preserves queued final-report convenience behavior with an implicit start', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'queued', startedAt: null })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ status: 'completed' })
    )
    const result = await executionService.submitExecutionReport(
      'org_1',
      'agex_1',
      { reportResult: 'completed', reportMarkdown: 'finished' }
    )
    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'queued',
      expect.objectContaining({
        status: 'completed',
        startedAt: expect.any(BigInt),
        finishedAt: expect.any(BigInt),
      }),
      expect.objectContaining({ eventType: 'execution.completed' })
    )
  })

  it('does not convert a failed execution to completed through its report', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'failed' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.submitExecutionReport(
      'org_1',
      'agex_1',
      { reportResult: 'completed' }
    )
    expect(result.error?.code).toBe('projects/invalid-execution-transition')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('maps a partial report result to running', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ reportResult: 'partial' })
    )
    const result = await executionService.submitExecutionReport(
      'org_1',
      'agex_1',
      {
        reportResult: 'partial',
        reportMarkdown: 'progress',
        reportSummary: 'wip',
      }
    )
    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'running',
      expect.objectContaining({ status: 'running' }),
      null
    )
  })

  it('stores a catalog route on create', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(
      executionRow({ routeKey: 'muse' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      routeKey: 'muse',
    })
    expect(result.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({ routeKey: 'muse' })
    )
    expect(result.data?.routeKey).toBe('muse')
  })

  it.each([
    ['gpt-6-sol', 'openrouter', 'openai', 'openrouter'],
    ['removed-model', 'unknown-route', null, null],
  ])(
    'captures known provider snapshots and preserves unknown identities (%s)',
    async (modelKey, routeKey, modelProviderKey, gatewayProviderKey) => {
      vi.spyOn(aiCatalog, 'attributeExecutionRuntime').mockResolvedValueOnce({
        modelProviderKey,
        gatewayProviderKey,
        harnessKey: null,
        harnessVersion: null,
        controllerHarnessKey: null,
        routeKey,
        modelKey,
        rawModelIdentifier: modelKey,
        reasoningEffort: null,
        rawReasoningEffort: null,
        reasoningCanonical: null,
        canonicalModelKey: modelProviderKey ? modelKey : null,
        modelFamily: null,
        modelDeveloperOrgKey: modelProviderKey,
        harnessOrgKey: null,
        runtimeConfiguration: {
          model: { modelKey, rawIdentifier: modelKey },
          harness: { harnessKey: null, version: null },
          route: { routeKey },
          options: [],
        },
      })
      repository.retrieveRun.mockResolvedValue(runRow())
      repository.createExecution.mockResolvedValue(executionRow())
      await executionService.createExecution('org_1', 'imprun_1', {
        role: 'implementer',
        modelKey,
        routeKey,
      })
      expect(repository.createExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          modelKey,
          routeKey,
          modelProviderKey,
          gatewayProviderKey,
        })
      )
    }
  )

  it('rejects reuse of an execution sourceRef for a different assignment', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecutionBySourceRef.mockResolvedValue(
      executionRow({ sourceRef: 'worker:1' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'reviewer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
    })
    expect(result.error?.code).toBe('projects/execution-source-conflict')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('rejects a repeated sourceRef with a different task', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    workerTask.mockResolvedValue({ id: 'task-b', issueId: null })
    repository.retrieveExecutionBySourceRef.mockResolvedValue(
      executionRow({ sourceRef: 'worker:1', taskId: 'task-a' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
      taskId: 'task-b',
    })
    expect(result.error?.code).toBe('projects/execution-source-conflict')
  })
  it('returns the existing execution for a repeated sourceRef', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecutionBySourceRef.mockResolvedValue(
      executionRow({ id: 'agex_9', sourceRef: 'worker:1' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('agex_9')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('rejects a repeated sourceRef from a different session', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecutionBySourceRef.mockResolvedValue(
      executionRow({ id: 'agex_9', sourceRef: 'worker:1' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
      harnessSessionId: 'hses_1',
    })
    expect(result.error?.code).toBe('projects/execution-source-conflict')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('rejects an unknown harness session on create', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    sessionsMod.resolveTenantSession.mockResolvedValueOnce({
      code: 'projects/execution-session-invalid',
      message: 'Unknown harness session.',
    })
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      harnessSessionId: 'hses_missing',
    })
    expect(result.error?.code).toBe('projects/execution-session-invalid')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('rejects a sourceRef already used by another run', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecutionBySourceRef.mockResolvedValue(
      executionRow({ id: 'agex_9', runId: 'imprun_9', sourceRef: 'worker:1' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
    })
    expect(result.error?.code).toBe('projects/execution-source-conflict')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('returns the raced execution when sourceRef creation collides', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveExecutionBySourceRef
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        executionRow({ id: 'agex_9', sourceRef: 'worker:1' })
      )
    repository.createExecution.mockRejectedValue({ code: 'P2002' })
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      sourceRef: 'worker:1',
      usage: { outputTokens: 350 },
    })
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('agex_9')
    expect(usageMod.recordClientUsage).toHaveBeenCalledWith(
      tenant.id,
      'agex_9',
      { outputTokens: 350 }
    )
  })

  it('rejects a route outside the harness routes', async () => {
    vi.spyOn(aiCatalog, 'isKnownHarnessRoute').mockResolvedValueOnce(false)
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      routeKey: 'cline-free',
    })
    expect(result.error?.code).toBe('projects/invalid-execution-route')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('stores unknown harness and route strings without rejection', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(
      executionRow({
        harnessKey: 'custom-harness',
        routeKey: 'custom-route',
      })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'custom-harness',
      routeKey: 'custom-route',
    })
    expect(result.error).toBeNull()
    expect(result.data?.routeKey).toBe('custom-route')
  })

  it('rejects a mismatched route on update', async () => {
    vi.spyOn(aiCatalog, 'isKnownHarnessRoute').mockResolvedValueOnce(false)
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: 'cline-free',
    })
    expect(result.error?.code).toBe('projects/invalid-execution-route')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('stores an unknown raw route string on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ routeKey: 'future-route' })
    )
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: 'future-route',
    })
    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'running',
      expect.objectContaining({ routeKey: 'future-route' }),
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'execution.runtime-attribution-changed',
        }),
      ]),
      null
    )
    expect(result.data?.routeKey).toBe('future-route')
  })

  it('clears the route when nulled on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli', routeKey: 'muse' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecutionIfStatus.mockResolvedValue(
      executionRow({ routeKey: null })
    )
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: null,
    })
    expect(result.error).toBeNull()
    expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
      tenant.id,
      'agex_1',
      'running',
      expect.objectContaining({ routeKey: null }),
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'execution.runtime-attribution-changed',
        }),
      ]),
      null
    )
  })

  it('rejects switching a bound harness identity on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      runtime: { harnessKey: 'opencode' },
    })
    expect(result.error?.code).toBe('projects/identity-immutable')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('rejects switching a bound model identity on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ rawModelIdentifier: 'gpt-6.1-sol' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      rawModelIdentifier: 'muse-spark-1.3-free',
    })
    expect(result.error?.code).toBe('projects/identity-immutable')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('rejects switching bound reasoning effort on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ reasoningEffort: 'low' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      runtime: { reasoningEffort: 'high' },
    })
    expect(result.error?.code).toBe('projects/identity-immutable')
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('stops acceptance when the execution rules block it', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    acceptancePolicy.checkAcceptance.mockResolvedValue({
      data: null,
      error: { code: 'projects/execution-policy-acceptance-blocked' },
    })
    const result = await executionService.acceptExecution('org_1', 'agex_1', {
      acceptedByUserId: 'user',
    })
    expect(result.error?.code).toBe(
      'projects/execution-policy-acceptance-blocked'
    )
    expect(acceptancePolicy.checkAcceptance).toHaveBeenCalledWith(
      'org_1',
      'agex_1',
      { acceptedByUserId: 'user' }
    )
    expect(repository.withExecutionAcceptanceWrite).not.toHaveBeenCalled()
  })

  it('does not re-check an Execution that is already accepted', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ accepted: true })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    await executionService.acceptExecution('org_1', 'agex_1')
    expect(acceptancePolicy.checkAcceptance).not.toHaveBeenCalled()
  })

  it('accepts through the atomic execution/brief boundary', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ briefId: 'impbrf_1' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.acceptLockedExecution.mockResolvedValue(
      executionRow({ accepted: true })
    )
    const result = await executionService.acceptExecution('org_1', 'agex_1')
    expect(result.error).toBeNull()
    expect(repository.withExecutionAcceptanceWrite).toHaveBeenCalledWith(
      tenant.id,
      'imprun_1',
      'agex_1',
      expect.any(Function)
    )
    expect(repository.acceptLockedExecution).toHaveBeenCalledWith({
      acceptedAt: expect.any(BigInt),
      acceptedByUserId: null,
      acceptedByExecutionId: null,
      updatedAt: expect.any(BigInt),
    })
    expect(result.data?.accepted).toBe(true)
  })
})
