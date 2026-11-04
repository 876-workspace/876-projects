import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  createCheck: vi.fn(),
  updateCheck: vi.fn(),
  emitDeliveryEvent: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveExecution: mocks.retrieveExecution,
  retrieveCheck: mocks.retrieveCheck,
  createCheck: mocks.createCheck,
  updateCheck: mocks.updateCheck,
}))
vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: mocks.emitDeliveryEvent,
  resolveEventActor: vi.fn(() => ({})),
}))

const service = await import('../delivery.execution-service.js')

const tenantId = 'tenant_1'

function checkRow(overrides = {}) {
  return {
    id: 'verchk_1',
    tenantId,
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    executionId: null,
    name: 'unit tests',
    kind: 'unit-test',
    level: 'worker',
    command: 'pnpm test',
    status: 'pending',
    summary: '',
    testCount: null,
    failureCount: null,
    durationMs: null,
    externalUrl: null,
    verifiedAt: null,
    evidenceProvenance: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'imprun_1', projectId: 'prj_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.createCheck.mockImplementation(async (params: unknown) => params)
  mocks.updateCheck.mockImplementation(
    async (_tenant: string, _id: string, params: Record<string, unknown>) => ({
      ...checkRow(),
      ...params,
    })
  )
})

describe('verification trust enforcement', () => {
  it('rejects runtime-only provenance on create', async () => {
    const result = await service.createCheck('org_1', 'imprun_1', {
      name: 'unit tests',
      kind: 'unit-test',
      evidenceProvenance: 'otlp',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/verification-provenance-invalid')
    expect(mocks.createCheck).not.toHaveBeenCalled()
  })

  it('persists semantic provenance on create', async () => {
    const result = await service.createCheck('org_1', 'imprun_1', {
      name: 'unit tests',
      kind: 'unit-test',
      evidenceProvenance: 'manual',
    })

    expect(result.error).toBeNull()
    expect(mocks.createCheck).toHaveBeenCalledWith(
      expect.objectContaining({ evidenceProvenance: 'manual' })
    )
    expect(result.data?.evidenceProvenance).toBe('manual')
  })

  it('keeps omitted provenance admissible for backward compatibility', async () => {
    const result = await service.createCheck('org_1', 'imprun_1', {
      name: 'unit tests',
      kind: 'unit-test',
    })

    expect(result.error).toBeNull()
    expect(mocks.createCheck).toHaveBeenCalledWith(
      expect.objectContaining({ evidenceProvenance: null })
    )
  })

  it('refuses to move or relabel external GitHub evidence', async () => {
    mocks.retrieveCheck.mockResolvedValue(
      checkRow({ status: 'failed', evidenceProvenance: 'external' })
    )
    for (const body of [
      { status: 'passed' as const },
      { evidenceProvenance: 'manual' as const },
    ]) {
      const result = await service.updateCheck('org_1', 'verchk_1', body)
      expect(result.data).toBeNull()
      expect(result.error?.code).toBe(
        'projects/verification-provenance-invalid'
      )
    }
    expect(mocks.updateCheck).not.toHaveBeenCalled()
  })

  it('rejects runtime-only provenance on update', async () => {
    mocks.retrieveCheck.mockResolvedValue(checkRow())

    const result = await service.updateCheck('org_1', 'verchk_1', {
      status: 'passed',
      evidenceProvenance: 'hook',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/verification-provenance-invalid')
    expect(mocks.updateCheck).not.toHaveBeenCalled()
  })

  it('updates semantic provenance on update', async () => {
    mocks.retrieveCheck.mockResolvedValue(checkRow())

    const result = await service.updateCheck('org_1', 'verchk_1', {
      status: 'passed',
      evidenceProvenance: 'mcp',
    })

    expect(result.error).toBeNull()
    expect(mocks.updateCheck).toHaveBeenCalledWith(
      tenantId,
      'verchk_1',
      expect.objectContaining({ evidenceProvenance: 'mcp' })
    )
  })
})
