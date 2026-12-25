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
const resolveForProject = vi.hoisted(() => vi.fn())
vi.mock('../../preferences/index.js', () => ({ resolveForProject }))
vi.mock('../delivery.usage.js', () => ({ budgetStatus: vi.fn() }))
vi.mock('../../issue-claims/index.js', () => ({
  claimIssue,
  claimRefusal: () => null,
  releaseForExecutions: vi.fn(async () => 0),
}))
vi.mock('../delivery.execution-policy-service.js', () => ({
  checkDelegation: vi.fn(async () => ({ data: null, error: null })),
}))

const { createDelegation } =
  await import('../delivery.managed-delegation-service.js')
const { agentTypesPreferenceSchema } = await import('@876/projects/agent-types')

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
}
const worker = {
  role: 'worker' as const,
  executionId: 'exec_launcher',
  runId: 'run_launcher',
}
const custom = [
  {
    key: 'release-lead',
    name: 'Release lead',
    base: 'orchestrator' as const,
    commits: false,
  },
  {
    key: 'security-reviewer',
    name: 'Security reviewer',
    base: 'reviewer' as const,
  },
]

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
  resolveForProject.mockImplementation(
    async (_org: string, _project: string, keys: string[]) =>
      keys.includes('delegation.agentTypes')
        ? [{ key: 'delegation.agentTypes', value: { custom } }]
        : []
  )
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

describe('createDelegation resolves the agent type', () => {
  it.each([
    ['implementer', 'implementer', 'Implementer'],
    ['reviewer', 'reviewer', 'Reviewer'],
    ['verifier', 'verifier', 'Verifier'],
    ['researcher', 'researcher', 'Researcher'],
    ['planner', 'planner', 'Planner'],
    ['documenter', 'documenter', 'Writer'],
    ['writer', 'documenter', 'Writer'],
    ['security-reviewer', 'reviewer', 'Security reviewer'],
  ])('stores %s as role %s, named %s', async (role, stored, name) => {
    const result = await createDelegation('org_1', { ...request, role })

    expect(result.error).toBeNull()
    expect(created().execution).toMatchObject({
      role: stored,
      runtimeConfiguration: {
        agentType: { key: role === 'writer' ? 'documenter' : role, name },
      },
    })
  })

  it('takes the type from the Brief kind when none is named', async () => {
    repository.retrieveBrief.mockResolvedValue({
      id: 'brief_own',
      key: 'own-review',
      kind: 'review',
      title: 'Own review',
      runId: 'run_own',
      status: 'ready',
      closedAt: null,
      scopePaths: [],
    })
    await createDelegation('org_1', request)

    expect(created().execution).toMatchObject({
      role: 'reviewer',
      runtimeConfiguration: {
        agentType: { key: 'reviewer', name: 'Reviewer' },
      },
    })
  })

  it('refuses an unknown type with the list of types', async () => {
    const result = await createDelegation('org_1', {
      ...request,
      role: 'tester',
    })

    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(JSON.stringify(result.error)).toContain(
      'Types: orchestrator, implementer, reviewer, verifier, researcher, planner, documenter, writer, release-lead, security-reviewer.'
    )
    expect(repository.createManagedDelegation).not.toHaveBeenCalled()
  })
})

describe('a preference never gives a worker orchestrator authority', () => {
  it('refuses a worker that launches a custom type built on the orchestrator', async () => {
    const result = await createDelegation(
      'org_1',
      { ...request, role: 'release-lead' },
      worker
    )

    expect(result.error).toMatchObject({ code: 'projects/forbidden' })
    expect(repository.createManagedDelegation).not.toHaveBeenCalled()
  })

  it('lets a worker launch a custom type with a worker base', async () => {
    const result = await createDelegation(
      'org_1',
      { ...request, role: 'security-reviewer' },
      worker
    )

    expect(result.error).toBeNull()
    expect(created().execution.role).toBe('reviewer')
  })

  it('has no setting that names an authority or widens a base', () => {
    expect(
      agentTypesPreferenceSchema.safeParse({
        custom: [
          {
            key: 'boss',
            name: 'Boss',
            base: 'implementer',
            authority: 'orchestrator',
          },
        ],
      }).success
    ).toBe(false)
    expect(
      agentTypesPreferenceSchema.safeParse({
        types: { implementer: { authority: 'orchestrator' } },
      }).success
    ).toBe(false)
    expect(
      agentTypesPreferenceSchema.safeParse({
        custom: [
          { key: 'pusher', name: 'Pusher', base: 'implementer', commits: true },
        ],
      }).success
    ).toBe(false)
  })
})
