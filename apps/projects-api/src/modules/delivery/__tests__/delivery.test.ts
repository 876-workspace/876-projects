import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsMod, projectsMod, issuesMod, repository } = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  projectsMod: { resolveProject: vi.fn() },
  issuesMod: { retrieve: vi.fn() },
  repository: {
    getModuleState: vi.fn(),
    saveModuleState: vi.fn(),
    retrieveRunBySourceRef: vi.fn(),
    createNumberedRun: vi.fn(),
    retrieveRun: vi.fn(),
    updateRun: vi.fn(),
    listChecksByRun: vi.fn(),
    listCriteriaByIssue: vi.fn(),
    retrieveStep: vi.fn(),
    retrieveBrief: vi.fn(),
    updateBrief: vi.fn(),
    retrieveDecision: vi.fn(),
    updateDecision: vi.fn(),
    listDependenciesByRun: vi.fn(),
    createDependency: vi.fn(),
    retrieveExecution: vi.fn(),
    createExecution: vi.fn(),
    updateExecution: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../issues/index.js', () => issuesMod)
vi.mock('../delivery.repository.js', () => repository)

const service = await import('../delivery.service.js')
const planService = await import('../delivery.plan-service.js')
const executionService = await import('../delivery.execution-service.js')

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

function briefRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'impbrf_1',
    tenantId: tenant.id,
    runId: 'imprun_1',
    stepId: null,
    key: 'checkout-brief',
    title: 'Checkout brief',
    bodyMarkdown: 'Do the work',
    status: 'dispatched',
    scopePaths: ['apps/876'],
    forbiddenPaths: [],
    recommendedCapability: null,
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
    decisionMarkdown: 'Use Stripe',
    rationaleMarkdown: 'Already integrated',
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
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: null,
    rawProfile: null,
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
    reportOutcome: null,
    accepted: false,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  issuesMod.retrieve.mockResolvedValue({ data: issue, error: null })
  repository.getModuleState.mockResolvedValue(null)
  repository.retrieveRunBySourceRef.mockResolvedValue(null)
})

describe('implementation runs', () => {
  it('numbers a new run from its issue', async () => {
    repository.createNumberedRun.mockResolvedValue(runRow())
    const result = await service.createRun('org_1', 'PROJ-1', {
      title: 'Implement checkout',
    })
    expect(result.error).toBeNull()
    expect(result.data?.run.number).toBe(2)
    expect(result.data?.created).toBe(true)
    expect(repository.createNumberedRun).toHaveBeenCalledWith(
      expect.objectContaining({ issueId: issue.id, projectId: issue.projectId })
    )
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

  it('blocks completion while checks are pending', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.listChecksByRun.mockResolvedValue([
      checkRow({ status: 'pending' }),
    ])
    repository.listCriteriaByIssue.mockResolvedValue([criterionRow()])
    const result = await service.completeRun('org_1', 'imprun_1')
    expect(result.error?.code).toBe('projects/completion-blocked')
    expect(repository.updateRun).not.toHaveBeenCalled()
  })

  it('blocks completion while criteria are unverified', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.listChecksByRun.mockResolvedValue([checkRow()])
    repository.listCriteriaByIssue.mockResolvedValue([
      criterionRow({ status: 'pending' }),
    ])
    const result = await service.completeRun('org_1', 'imprun_1')
    expect(result.error?.code).toBe('projects/completion-blocked')
  })

  it('completes when checks pass and criteria are satisfied', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.listChecksByRun.mockResolvedValue([
      checkRow(),
      checkRow({ id: 'verchk_2', status: 'skipped' }),
    ])
    repository.listCriteriaByIssue.mockResolvedValue([
      criterionRow(),
      criterionRow({ id: 'acccrt_2', status: 'waived' }),
    ])
    repository.updateRun.mockResolvedValue(runRow({ status: 'completed' }))
    const result = await service.completeRun('org_1', 'imprun_1')
    expect(result.error).toBeNull()
    expect(repository.updateRun).toHaveBeenCalledWith(
      'imprun_1',
      expect.objectContaining({ status: 'completed' })
    )
    expect(result.data?.status).toBe('completed')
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
    const edges = [
      { fromType: 'step', fromId: 'b', toType: 'step', toId: 'a' },
    ]
    expect(
      planService.wouldCreateCycle(edges, 'step', 'a', 'step', 'b')
    ).toBe(true)
    expect(
      planService.wouldCreateCycle(edges, 'step', 'a', 'step', 'a')
    ).toBe(true)
    expect(
      planService.wouldCreateCycle(edges, 'step', 'c', 'step', 'b')
    ).toBe(false)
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
    repository.retrieveDecision.mockResolvedValue(decisionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await planService.updateDecision('org_1', 'impdec_1', {
      status: 'superseded',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
  })
})

describe('executions', () => {
  it('maps a partial report outcome to running', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecution.mockResolvedValue(
      executionRow({ reportOutcome: 'partial' })
    )
    const result = await executionService.submitExecutionReport(
      'org_1',
      'agex_1',
      { reportOutcome: 'partial', reportMarkdown: 'progress', reportSummary: 'wip' }
    )
    expect(result.error).toBeNull()
    expect(repository.updateExecution).toHaveBeenCalledWith(
      'agex_1',
      expect.objectContaining({ status: 'running' })
    )
  })

  it('stores a catalog route and raw profile on create', async () => {
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.createExecution.mockResolvedValue(
      executionRow({ routeKey: 'muse', rawProfile: 'muse' })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      routeKey: 'muse',
      rawProfile: 'muse',
    })
    expect(result.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledWith(
      expect.objectContaining({ routeKey: 'muse', rawProfile: 'muse' })
    )
    expect(result.data?.routeKey).toBe('muse')
    expect(result.data?.rawProfile).toBe('muse')
  })

  it('rejects a route outside the harness routes', async () => {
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
        rawProfile: 'custom-profile',
      })
    )
    const result = await executionService.createExecution('org_1', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'custom-harness',
      routeKey: 'custom-route',
      rawProfile: 'custom-profile',
    })
    expect(result.error).toBeNull()
    expect(result.data?.routeKey).toBe('custom-route')
    expect(result.data?.rawProfile).toBe('custom-profile')
  })

  it('rejects a mismatched route on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: 'cline-free',
    })
    expect(result.error?.code).toBe('projects/invalid-execution-route')
    expect(repository.updateExecution).not.toHaveBeenCalled()
  })

  it('stores an unknown raw route string on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecution.mockResolvedValue(
      executionRow({ routeKey: 'future-route', rawProfile: 'p1' })
    )
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: 'future-route',
      rawProfile: 'p1',
    })
    expect(result.error).toBeNull()
    expect(repository.updateExecution).toHaveBeenCalledWith(
      'agex_1',
      expect.objectContaining({ routeKey: 'future-route', rawProfile: 'p1' })
    )
    expect(result.data?.routeKey).toBe('future-route')
  })

  it('clears the route when nulled on update', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ harnessKey: 'codex-cli', routeKey: 'muse' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.updateExecution.mockResolvedValue(
      executionRow({ routeKey: null })
    )
    const result = await executionService.updateExecution('org_1', 'agex_1', {
      routeKey: null,
    })
    expect(result.error).toBeNull()
    expect(repository.updateExecution).toHaveBeenCalledWith(
      'agex_1',
      expect.objectContaining({ routeKey: null })
    )
  })

  it('marks the linked brief completed when accepting', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ briefId: 'impbrf_1' })
    )
    repository.retrieveRun.mockResolvedValue(runRow())
    repository.retrieveBrief.mockResolvedValue(briefRow())
    repository.updateBrief.mockResolvedValue(
      briefRow({ status: 'completed' })
    )
    repository.updateExecution.mockResolvedValue(
      executionRow({ accepted: true })
    )
    const result = await executionService.acceptExecution('org_1', 'agex_1')
    expect(result.error).toBeNull()
    expect(repository.updateBrief).toHaveBeenCalledWith(
      'impbrf_1',
      expect.objectContaining({ status: 'completed' })
    )
    expect(result.data?.accepted).toBe(true)
  })
})
