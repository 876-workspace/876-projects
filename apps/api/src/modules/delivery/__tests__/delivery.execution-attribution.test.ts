import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aiHarnessSchema, aiModelSchema } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  getModuleState: vi.fn(),
  retrieveRun: vi.fn(),
  listExecutionsByRun: vi.fn(),
  retrieveExecution: vi.fn(),
  updateExecutionIfStatus: vi.fn(),
  listModels: vi.fn(),
  listHarnesses: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../delivery.repository.js', () => ({
  getModuleState: mocks.getModuleState,
  retrieveRun: mocks.retrieveRun,
  listExecutionsByRun: mocks.listExecutionsByRun,
  retrieveExecution: mocks.retrieveExecution,
  updateExecutionIfStatus: mocks.updateExecutionIfStatus,
}))
vi.mock('../../ai-catalog/index.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../ai-catalog/index.js')>()
  return {
    ...actual,
    listModels: mocks.listModels,
    listHarnesses: mocks.listHarnesses,
  }
})

const service = await import('../delivery.execution-service.js')

const CREATED_AT = 1787767200n

function executionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'agex_1',
    tenantId: 'ten_1',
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
    rawProfile: null,
    modelKey: 'gpt-6-sol',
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

const dbModel = aiModelSchema.parse({
  object: 'projects.ai-model',
  id: 'aimod_1',
  key: 'gpt-6-sol',
  name: 'GPT-6 Sol',
  providerKey: 'openai',
  iconKey: 'providers/openai',
  aliases: ['gpt-6-sol-latest'],
  createdAt: 1787767200,
  updatedAt: 1787767200,
})

const dbHarness = aiHarnessSchema.parse({
  object: 'projects.ai-harness',
  id: 'aihar_1',
  key: 'codex-cli',
  name: 'Codex CLI',
  iconKey: 'harnesses/codex-cli',
  providerKey: null,
  capabilities: [],
  createdAt: 1787767200,
  updatedAt: 1787767200,
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.getModuleState.mockResolvedValue(null)
  mocks.retrieveRun.mockResolvedValue({ id: 'imprun_1' })
  mocks.listModels.mockResolvedValue({ data: [dbModel], error: null })
  mocks.listHarnesses.mockResolvedValue({ data: [dbHarness], error: null })
})

describe('execution read attribution', () => {
  it('attaches database catalogue names and brand keys on list', async () => {
    mocks.listExecutionsByRun.mockResolvedValue([executionRow()])

    const result = await service.listExecutions('org_1', 'imprun_1')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject([
      {
        modelName: 'GPT 6 Sol',
        harnessName: 'Codex CLI',
        modelIconKey: 'providers/openai',
        harnessIconKey: 'harnesses/codex-cli',
        attributionResolution: 'catalogue',
      },
    ])
  })

  it('resolves models through catalogue aliases on retrieve', async () => {
    mocks.retrieveExecution.mockResolvedValue(
      executionRow({ modelKey: null, rawModelIdentifier: 'gpt-6-sol-latest' })
    )

    const result = await service.retrieveExecution('org_1', 'agex_1')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      modelName: 'GPT 6 Sol',
      modelIconKey: 'providers/openai',
      attributionResolution: 'catalogue',
    })
  })

  it('leaves unknown identities unattributed instead of failing', async () => {
    mocks.listExecutionsByRun.mockResolvedValue([
      executionRow({
        modelKey: 'future-x',
        rawModelIdentifier: 'Future X',
        harnessKey: 'new-cli',
      }),
    ])

    const result = await service.listExecutions('org_1', 'imprun_1')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject([
      {
        modelName: 'Future X',
        harnessName: 'New Cli',
        modelIconKey: null,
        harnessIconKey: null,
        attributionResolution: 'raw',
      },
    ])
  })

  it('degrades to unattributed reads when the catalogue is unavailable', async () => {
    mocks.listExecutionsByRun.mockResolvedValue([executionRow()])
    mocks.listModels.mockRejectedValue(new Error('catalogue down'))

    const result = await service.listExecutions('org_1', 'imprun_1')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject([
      {
        modelName: 'GPT 6 Sol',
        // The model brand key comes only from the catalogue; the harness key
        // has a static identity fallback.
        modelIconKey: null,
        harnessIconKey: 'harnesses/codex-cli',
      },
    ])
  })
})

describe('listRunAssignedIssueIds (PROJ-132)', () => {
  it('returns assigned issue ids even when a row fails response serialization', async () => {
    const malformed = executionRow({
      id: 'agex_bad',
      assignedIssueId: 'iss_bad',
      reasoningEffort: 'not-a-known-effort',
    })
    mocks.listExecutionsByRun.mockResolvedValue([
      executionRow({ assignedIssueId: 'iss_ok' }),
      malformed,
      executionRow({ id: 'agex_none', assignedIssueId: null }),
    ])

    // Full serialization rejects the run: this ZodError is what the HTTP
    // error handler turns into projects/invalid-request.
    await expect(service.listExecutions('org_1', 'imprun_1')).rejects.toThrow()

    const result = await service.listRunAssignedIssueIds('org_1', 'imprun_1')
    expect(result).toEqual({ data: ['iss_ok', 'iss_bad'], error: null })
  })
})

describe('updates over stored executions', () => {
  it('updates an execution stored as cancelled with its changed paths', async () => {
    const stored = executionRow({
      status: 'cancelled',
      finishedAt: CREATED_AT,
      runtimeConfiguration: { changedPaths: ['src/a.ts'] },
    })
    mocks.retrieveExecution.mockResolvedValue(stored)
    mocks.retrieveRun.mockResolvedValue({
      id: 'imprun_1',
      status: 'implementing',
    })
    mocks.updateExecutionIfStatus.mockResolvedValue(stored)

    const result = await service.updateExecution('org_1', 'agex_1', {
      terminationReason: 'Stopped by the operator.',
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      status: 'canceled',
      runtimeConfiguration: null,
    })
  })
})
