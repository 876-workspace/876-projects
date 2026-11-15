// The incident this feature exists for: restricted code was delegated to a
// DeepSeek route and only reviewed afterwards. The refusal must come before
// the Brief is released, so nothing is created and nothing reaches a worker.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  repository: {
    retrieveExecution: vi.fn(),
    findDelegationSnapshotBySourceRef: vi.fn(),
    retrieveBrief: vi.fn(),
    listBriefExecutions: vi.fn(),
    listRunsByIssue: vi.fn(),
    createManagedDelegation: vi.fn(),
    countOpenChildren: vi.fn(),
  },
  shared: {
    resolveEnabledTenant: vi.fn(),
    resolveRun: vi.fn(),
    assertRunMutable: vi.fn(() => null),
  },
  executionService: { resolveDelegationDepth: vi.fn() },
  aiCatalog: {
    attributeExecutionRuntime: vi.fn(),
    resolveCatalogModel: vi.fn(),
  },
  issues: { resolveIssue: vi.fn(), retrieve: vi.fn() },
  preferences: { resolveForProject: vi.fn() },
  usage: { budgetStatus: vi.fn() },
  policyRepository: { retrieveExecutionRules: vi.fn() },
  events: { emitDeliveryEvent: vi.fn() },
}))

vi.mock('../delivery.repository.js', () => mocks.repository)
vi.mock('../delivery.service.js', () => mocks.shared)
vi.mock('../delivery.execution-service.js', () => mocks.executionService)
vi.mock('../../ai-catalog/index.js', () => mocks.aiCatalog)
vi.mock('../../issues/index.js', () => mocks.issues)
vi.mock('../../preferences/index.js', () => mocks.preferences)
vi.mock('../delivery.usage.js', () => mocks.usage)
vi.mock('../delivery.policy-repository.js', () => mocks.policyRepository)
vi.mock('../delivery.event-write.js', () => mocks.events)

const { createDelegation } =
  await import('../delivery.managed-delegation-service.js')

const rules = [
  {
    match: { paths: ['apps/api/src/billing/**'], dataLevels: ['restricted'] },
    require: {
      providers: { allow: ['anthropic', 'openai'] },
      reviewer: { modelFamilies: ['claude-opus*'], independent: true },
    },
    reason: 'Restricted billing code stays with Anthropic and OpenAI.',
  },
]

const providersByModel: Record<string, object> = {
  'deepseek-v4': {
    modelDeveloperOrgKey: 'deepseek',
    modelProviderKey: 'deepseek',
    gatewayProviderKey: 'openrouter',
  },
  'gpt-5.4': {
    modelDeveloperOrgKey: 'openai',
    modelProviderKey: 'openai',
    gatewayProviderKey: null,
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  mocks.shared.assertRunMutable.mockReturnValue(null)
  mocks.shared.resolveRun.mockResolvedValue({
    data: {
      id: 'run_1',
      status: 'implementing',
      issueId: 'iss_1',
      projectId: 'prj_1',
      delegationMaxDepth: 3,
    },
    error: null,
  })
  mocks.repository.retrieveExecution.mockResolvedValue({
    id: 'exec_parent',
    runId: 'run_1',
    status: 'running',
  })
  mocks.executionService.resolveDelegationDepth.mockResolvedValue({ depth: 1 })
  mocks.repository.countOpenChildren.mockResolvedValue(0)
  mocks.preferences.resolveForProject.mockResolvedValue([])
  mocks.usage.budgetStatus.mockResolvedValue(null)
  mocks.policyRepository.retrieveExecutionRules.mockResolvedValue(rules)
  mocks.issues.retrieve.mockResolvedValue({
    data: { labels: [], type: null },
    error: null,
  })
  mocks.aiCatalog.resolveCatalogModel.mockResolvedValue({
    canonicalModelKey: null,
    modelFamily: null,
  })
  mocks.aiCatalog.attributeExecutionRuntime.mockImplementation(
    async (
      _tenantId: string,
      input: { rawModelIdentifier: string | null }
    ) => ({
      harnessKey: 'opencode',
      modelKey: null,
      reasoningEffort: null,
      reasoningCanonical: null,
      canonicalModelKey: null,
      modelFamily: null,
      harnessOrgKey: null,
      controllerHarnessKey: null,
      runtimeConfiguration: null,
      modelDeveloperOrgKey: null,
      modelProviderKey: null,
      gatewayProviderKey: null,
      ...(providersByModel[input.rawModelIdentifier ?? ''] ?? {}),
    })
  )
  mocks.events.emitDeliveryEvent.mockResolvedValue(undefined)
})

const delegate = (model: string, scopePaths = ['apps/api/src/billing/**']) =>
  createDelegation('org_1', {
    parentExecutionId: 'exec_parent',
    task: 'Rework invoice rounding.',
    scopePaths,
    dataLevel: 'restricted',
    target: { harness: 'opencode', model },
  })

describe('restricted path delegated to a DeepSeek route', () => {
  it('is refused before the Brief is released', async () => {
    const result = await delegate('deepseek-v4')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/execution-policy-refused')
    expect(result.error?.message).toContain(
      'Restricted billing code stays with Anthropic and OpenAI.'
    )
    // Nothing was released: no Brief, no Execution, no runtime binding.
    expect(mocks.repository.createManagedDelegation).not.toHaveBeenCalled()
    // The decision and the rule are on the Run.
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({
        runId: 'run_1',
        eventType: 'execution-policy.refused',
        metadata: expect.objectContaining({
          matchedRules: [0],
          providers: expect.arrayContaining(['deepseek', 'openrouter']),
        }),
      })
    )
  })

  it('releases the same Brief to an allowed provider', async () => {
    mocks.repository.createManagedDelegation.mockResolvedValueOnce(null)
    await delegate('gpt-5.4')
    expect(mocks.repository.createManagedDelegation).toHaveBeenCalledWith(
      expect.objectContaining({
        newBrief: expect.objectContaining({ dataLevel: 'restricted' }),
      })
    )
  })

  it('does not hold back the DeepSeek route for work outside the rule', async () => {
    mocks.repository.createManagedDelegation.mockResolvedValueOnce(null)
    const result = await createDelegation('org_1', {
      parentExecutionId: 'exec_parent',
      task: 'Fix a typo in the docs.',
      scopePaths: ['docs/**'],
      target: { harness: 'opencode', model: 'deepseek-v4' },
    })
    expect(result.error?.code).not.toBe('projects/execution-policy-refused')
    expect(mocks.repository.createManagedDelegation).toHaveBeenCalled()
  })
})
