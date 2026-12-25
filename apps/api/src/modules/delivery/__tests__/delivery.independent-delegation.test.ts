import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma, repository, shared, executionService, claimIssue } = vi.hoisted(
  () => ({
    prisma: {
      decisionReference: { findMany: vi.fn(async () => []) },
      decision: { findMany: vi.fn(async () => []) },
      run: { findFirst: vi.fn() },
    },
    repository: {
      retrieveExecution: vi.fn(),
      retrieveDelegationSnapshot: vi.fn(),
      findDelegationSnapshotBySourceRef: vi.fn(async () => null),
      retrieveBrief: vi.fn(),
      findImportedBriefByPath: vi.fn(),
      listBriefExecutions: vi.fn(async () => []),
      listRunsByIssue: vi.fn(async () => []),
      findOrCreateOpenRunForIssue: vi.fn(),
      setOpenRunCreatorIfMissing: vi.fn(),
      createManagedDelegation: vi.fn(),
      listDelegationSnapshotsByParent: vi.fn(),
      countOpenChildren: vi.fn(async () => 0),
    },
    shared: {
      resolveEnabledTenant: vi.fn(async () => ({
        data: { id: 'tnt_1' },
        error: null,
      })),
      resolveRun: vi.fn(),
      assertRunMutable: vi.fn(() => null),
    },
    executionService: {
      resolveDelegationDepth: vi.fn(async (...args: unknown[]) => ({
        depth: args[3] ? 1 : 0,
      })),
      mapBriefPlacementTxError: vi.fn(() => null),
      validateBriefPlacement: vi.fn(async () => null),
    },
    claimIssue: vi.fn(async () => ({ claimId: 'iclm_1', created: true })),
  })
)

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.execution-service.js', () => executionService)
vi.mock('../../ai-catalog/index.js', () => ({
  attributeExecutionRuntime: vi.fn(async () => ({})),
  resolveCatalogModel: vi.fn(),
}))
vi.mock('../../issues/index.js', () => ({
  resolveIssue: vi.fn(async () => ({ id: 'iss_own', projectId: 'prj_1' })),
  advanceForDeliverySafely: vi.fn(),
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () => []),
}))
vi.mock('../delivery.usage.js', () => ({ budgetStatus: vi.fn() }))
vi.mock('../../issue-claims/index.js', () => ({
  claimIssue,
  claimRefusal: () => null,
  releaseForExecutions: vi.fn(async () => 0),
}))
vi.mock('../delivery.execution-policy-service.js', () => ({
  checkDelegation: vi.fn(async () => ({ data: null, error: null })),
}))

const { createDelegation, buildLaunchRecipe } =
  await import('../delivery.managed-delegation-service.js')
const { createDelegationBodySchema } = await import('../delivery.schemas.js')

const run = (id: string) => ({
  data: {
    id,
    status: 'implementing',
    issueId: 'iss_own',
    projectId: 'prj_1',
    delegationMaxDepth: 3,
  },
  error: null,
})
const launcher = {
  id: 'exec_launcher',
  runId: 'run_launcher',
  status: 'running',
}
const request = {
  parentExecutionId: 'exec_launcher',
  briefId: 'brief_own',
  independent: true,
}

let afterCreate: ((tx: unknown) => Promise<void>) | undefined

beforeEach(() => {
  vi.clearAllMocks()
  afterCreate = undefined
  repository.retrieveExecution.mockResolvedValue(launcher)
  repository.retrieveBrief.mockResolvedValue({
    id: 'brief_own',
    key: 'own-work',
    kind: 'implementation',
    title: 'Own work',
    runId: 'run_own',
    status: 'ready',
    closedAt: null,
    scopePaths: [],
  })
  repository.countOpenChildren.mockResolvedValue(0)
  shared.resolveRun.mockImplementation(async (_tenant: string, id: string) =>
    run(id)
  )
  repository.createManagedDelegation.mockImplementation(async (params) => {
    afterCreate = params.afterCreate
    return {
      id: params.execution.id,
      runId: params.runId,
      briefId: params.execution.briefId,
      parentExecutionId: params.execution.parentExecutionId,
      status: 'queued',
      runtimeBinding: null,
      reports: [],
      pendingAccessRequests: [],
    }
  })
})

const created = () => repository.createManagedDelegation.mock.calls[0]![0]

describe('createDelegation with independent', () => {
  it('creates a root orchestrator on its own Run and records the launcher', async () => {
    const result = await createDelegation('org_1', {
      ...request,
      clientRequestId: 'req-1',
    })

    expect(result.error).toBeNull()
    expect(created()).toMatchObject({
      runId: 'run_own',
      execution: {
        parentExecutionId: null,
        launchedByExecutionId: 'exec_launcher',
        delegationDepth: 0,
        role: 'orchestrator',
        sourceRef: 'delegation:exec_launcher:req-1',
      },
    })
    // Run attempts and worktree lineage never reach for the launcher's Run.
    expect(shared.resolveRun).not.toHaveBeenCalledWith('tnt_1', 'run_launcher')

    await afterCreate!({ run: { findFirst: vi.fn() } })
    expect(claimIssue).toHaveBeenCalledTimes(1)
    expect(claimIssue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        runId: 'run_own',
        parentExecutionId: null,
      })
    )
  })

  it('does not depend on the launcher still being open', async () => {
    repository.retrieveExecution.mockResolvedValue({
      ...launcher,
      status: 'completed',
      finishedAt: 5n,
      sessionOutcome: 'completed',
    })

    expect((await createDelegation('org_1', request)).error).toBeNull()
  })

  it('launches with no launcher at all', async () => {
    const result = await createDelegation('org_1', {
      briefId: 'brief_own',
      independent: true,
    })

    expect(result.error).toBeNull()
    expect(repository.retrieveExecution).not.toHaveBeenCalled()
    expect(repository.countOpenChildren).not.toHaveBeenCalled()
    expect(created().execution).toMatchObject({
      parentExecutionId: null,
      launchedByExecutionId: null,
    })
  })

  it('refuses a Brief that gives no Run of its own', async () => {
    repository.retrieveBrief.mockResolvedValue({
      id: 'brief_own',
      key: 'own-work',
      kind: 'implementation',
      title: 'Own work',
      runId: null,
      status: 'ready',
      closedAt: null,
      scopePaths: [],
    })

    const result = await createDelegation('org_1', request)

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.createManagedDelegation).not.toHaveBeenCalled()
  })

  it("counts against the launcher's worker limit as any launch does", async () => {
    repository.countOpenChildren.mockResolvedValue(1000)

    const result = await createDelegation('org_1', request)

    expect(result.error?.code).toBe('projects/delegation-limit-reached')
    expect(repository.countOpenChildren).toHaveBeenCalledWith(
      'tnt_1',
      'exec_launcher'
    )
  })

  it('refuses a delegated worker token', async () => {
    const result = await createDelegation('org_1', request, {
      executionId: 'exec_launcher',
      runId: 'run_launcher',
      role: 'orchestrator',
    })

    expect(result.error?.code).toBe('projects/forbidden')
    expect(repository.createManagedDelegation).not.toHaveBeenCalled()
  })

  it('lets only the launcher build its launch recipe', async () => {
    repository.retrieveDelegationSnapshot.mockResolvedValue({
      id: 'exec_own',
      parentExecutionId: null,
      launchedByExecutionId: 'exec_launcher',
      status: 'queued',
      runtimeBinding: { runtimeStatus: 'pending', metadata: null },
      reports: [],
      pendingAccessRequests: [],
    })
    const recipe = {
      executionId: 'exec_own',
      machine: 'fixture',
      runtime: 'rex' as const,
      cwd: '/checkout',
      command: ['codex', 'exec'],
      envFile: '/private/env.json',
      route: {
        harness: 'codex',
        model: 'gpt-6.2-sol',
        effort: null,
        account: 'codex',
      },
      checks: [],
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
    }

    expect(
      (await buildLaunchRecipe('org_1', 'exec_launcher', recipe)).error
    ).toBeNull()
    expect(
      (await buildLaunchRecipe('org_1', 'exec_other', recipe)).error?.code
    ).toBe('projects/execution-not-found')
  })
})

describe('createDelegationBodySchema with independent', () => {
  const parse = (body: Record<string, unknown>) =>
    createDelegationBodySchema.safeParse(body).success

  it('needs a launcher only when the launch is not independent', () => {
    expect(parse({ briefId: 'b' })).toBe(false)
    expect(parse({ briefId: 'b', independent: true })).toBe(true)
  })

  it('takes only the orchestrator role', () => {
    expect(parse({ briefId: 'b', independent: true, role: 'reviewer' })).toBe(
      false
    )
    expect(
      parse({ briefId: 'b', independent: true, role: 'orchestrator' })
    ).toBe(true)
  })

  it('needs a Brief, Issue or Run of its own', () => {
    expect(parse({ task: 't', independent: true })).toBe(false)
    expect(parse({ task: 't', independent: true, issue: 'PROJ-1' })).toBe(true)
  })
})
