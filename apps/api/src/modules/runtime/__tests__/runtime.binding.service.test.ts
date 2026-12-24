import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  findLatestBinding: vi.fn(),
  createBinding: vi.fn(),
  endBinding: vi.fn(),
  updateBindingIdentity: vi.fn(),
  listUnboundEvents: vi.fn(),
  attachEventsToExecution: vi.fn(),
  attachTurnsToExecution: vi.fn(),
  attachItemsToExecution: vi.fn(),
  retrieveObserver: vi.fn(),
  findBindingByExecution: vi.fn(),
  seedClaimCoverage: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRun: mocks.retrieveRun,
}))
vi.mock('../runtime.repository.js', () => ({
  findLatestBinding: mocks.findLatestBinding,
  createBinding: mocks.createBinding,
  endBinding: mocks.endBinding,
  updateBindingIdentity: mocks.updateBindingIdentity,
  listUnboundEvents: mocks.listUnboundEvents,
  attachEventsToExecution: mocks.attachEventsToExecution,
  attachTurnsToExecution: mocks.attachTurnsToExecution,
  attachItemsToExecution: mocks.attachItemsToExecution,
  retrieveObserver: mocks.retrieveObserver,
  findBindingByExecution: mocks.findBindingByExecution,
}))
vi.mock('../runtime.projection.service.js', () => ({
  seedClaimCoverage: mocks.seedClaimCoverage,
  observerCoverageInputs: (observer: {
    capabilitiesJson: unknown
    recognizedClassCounts: unknown
  }) => ({
    expectedClasses: Array.isArray(observer.capabilitiesJson)
      ? (observer.capabilitiesJson as { kind: string }[]).map((c) => c.kind)
      : [],
    observedClasses:
      observer.recognizedClassCounts !== null &&
      typeof observer.recognizedClassCounts === 'object'
        ? Object.keys(observer.recognizedClassCounts as object)
        : [],
  }),
}))

const service = await import('../runtime.binding.service.js')

const tenantId = 'tenant_1'

function bindingRow(overrides = {}) {
  return {
    id: 'rtbind_1',
    tenantId,
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessSessionId: null,
    executionId: null,
    bindingGeneration: 0,
    observerInstanceId: 'rtobs_1',
    machineId: null,
    harnessVersion: null,
    boundAt: 1000n,
    endedAt: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.retrieveExecution.mockResolvedValue({
    data: { id: 'agex_1', runId: 'imprun_1', harnessKey: 'claude-code' },
    error: null,
  })
  mocks.retrieveRun.mockResolvedValue({
    data: { id: 'imprun_1', projectId: 'prj_1' },
    error: null,
  })
  mocks.retrieveObserver.mockResolvedValue({
    id: 'rtobs_1',
    stoppedAt: null,
    capabilitiesJson: [{ kind: 'tool.*', expected: true }],
    recognizedClassCounts: { 'codex.tool.call': 3 },
  })
})

describe('claimBindingForExecution', () => {
  it('persists the canonical Run project for early project-null telemetry', async () => {
    mocks.findLatestBinding.mockResolvedValue(bindingRow({ projectId: null }))
    mocks.createBinding.mockImplementation(async (data: unknown) => data)
    mocks.listUnboundEvents.mockResolvedValue([])
    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_1',
    })
    expect(result.error).toBeNull()
    expect(mocks.createBinding).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'prj_1' })
    )
  })
  it('mints a new generation and associates eligible unbound events', async () => {
    const now = Math.floor(Date.now() / 1000)
    mocks.findLatestBinding.mockResolvedValue(bindingRow())
    mocks.createBinding.mockImplementation(async (data: unknown) => ({
      ...(data as object),
      id: 'rtbind_2',
    }))
    mocks.listUnboundEvents.mockResolvedValue([
      {
        id: 'rtev_1',
        externalSessionId: 'native_1',
        bindingGeneration: 0,
        occurredAt: BigInt(now - 60),
      },
      {
        id: 'rtev_old',
        externalSessionId: 'native_1',
        bindingGeneration: 0,
        occurredAt: BigInt(now - 25 * 3600),
      },
    ])
    mocks.attachEventsToExecution.mockResolvedValue(1)
    mocks.attachTurnsToExecution.mockResolvedValue(2)
    mocks.attachItemsToExecution.mockResolvedValue(3)

    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.binding.bindingGeneration).toBe(1)
    expect(result.data?.binding.executionId).toBe('agex_1')
    expect(result.data?.reused).toBe(false)
    expect(mocks.endBinding).not.toHaveBeenCalled()
    expect(mocks.attachEventsToExecution).toHaveBeenCalledWith(
      tenantId,
      'native_1',
      0,
      'agex_1',
      ['rtev_1']
    )
    expect(result.data?.associatedTurns).toBe(2)
    expect(result.data?.associatedItems).toBe(3)
    expect(mocks.seedClaimCoverage).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      ['tool.*'],
      ['codex.tool.call'],
      false
    )
  })

  it('reuses the live binding for the same execution', async () => {
    mocks.findLatestBinding.mockResolvedValue(
      bindingRow({ executionId: 'agex_1', bindingGeneration: 1 })
    )

    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.reused).toBe(true)
    expect(mocks.createBinding).not.toHaveBeenCalled()
  })

  it('rejects a second live execution on the same binding', async () => {
    mocks.findLatestBinding.mockResolvedValue(
      bindingRow({ executionId: 'agex_1' })
    )

    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_2',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-binding-invalid')
  })

  it('rejects a claim across projects', async () => {
    mocks.findLatestBinding.mockResolvedValue(bindingRow())
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', projectId: 'prj_other' },
      error: null,
    })

    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-cross-session-denied')
    expect(result.error?.param).toBe('executionId')
    expect(result.error?.message).toContain('executionId')
  })

  it('requires the execution to exist in-tenant', async () => {
    mocks.findLatestBinding.mockResolvedValue(bindingRow())
    mocks.retrieveExecution.mockResolvedValue({
      data: null,
      error: { code: 'projects/execution-not-found' },
    })

    const result = await service.claimBindingForExecution('org_1', 'native_1', {
      executionId: 'agex_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/execution-not-found')
    expect(result.error?.param).toBe('executionId')
    expect(result.error?.message).toContain('executionId')
  })

  it('uses observer fallbackHarnessKey when execution.harnessKey is unset and rejects when neither is provided', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: { id: 'agex_1', runId: 'imprun_1', harnessKey: null },
      error: null,
    })
    mocks.findLatestBinding.mockResolvedValue(bindingRow())
    mocks.createBinding.mockImplementation(async (data: unknown) => data)
    mocks.listUnboundEvents.mockResolvedValue([])

    const rejected = await service.claimBindingForExecution(
      'org_1',
      'native_1',
      {
        executionId: 'agex_1',
      }
    )
    expect(rejected.data).toBeNull()
    expect(rejected.error?.code).toBe('projects/runtime-binding-invalid')
    expect(rejected.error?.param).toBe('executionId')

    const claimed = await service.claimBindingForExecution(
      'org_1',
      'native_1',
      { executionId: 'agex_1' },
      'codex'
    )
    expect(claimed.error).toBeNull()
    expect(mocks.findLatestBinding).toHaveBeenCalledWith(
      tenantId,
      'native_1',
      'codex-cli'
    )
    expect(claimed.data?.binding.executionId).toBe('agex_1')
  })
})

function ingestObserver(overrides = {}) {
  return {
    id: 'rtobs_1',
    harnessKey: 'claude-code',
    harnessVersion: null,
    stoppedAt: null,
    ...overrides,
  }
}

describe('resolveIngestBinding', () => {
  it('reuses the live binding and creates generation zero', async () => {
    const live = bindingRow()
    mocks.findLatestBinding.mockResolvedValue(live)

    const reused = await service.resolveIngestBinding(
      tenantId,
      ingestObserver(),
      'prj_1',
      'native_1'
    )
    expect(reused).toBe(live)
    expect(mocks.createBinding).not.toHaveBeenCalled()

    mocks.findLatestBinding.mockResolvedValue(null)
    mocks.createBinding.mockImplementation(async (data: unknown) => data)
    const created = await service.resolveIngestBinding(
      tenantId,
      ingestObserver(),
      'prj_1',
      'native_1'
    )
    expect(
      (created as unknown as Record<string, unknown>).bindingGeneration
    ).toBe(0)
  })
})

describe('endSupersededExecutionBinding', () => {
  it('ends a live binding from another native session', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({
        id: 'bind_old',
        executionId: 'agex_1',
        externalSessionId: 'native_old',
        endedAt: null,
      })
    )
    await service.endSupersededExecutionBinding(
      tenantId,
      'agex_1',
      'native_new'
    )
    expect(mocks.endBinding).toHaveBeenCalledWith(
      tenantId,
      'bind_old',
      expect.any(BigInt)
    )
  })

  it('keeps the live binding for the same native session', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ executionId: 'agex_1', externalSessionId: 'native_1' })
    )
    await service.endSupersededExecutionBinding(tenantId, 'agex_1', 'native_1')
    expect(mocks.endBinding).not.toHaveBeenCalled()
  })

  it('ignores missing and already-ended bindings', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    await service.endSupersededExecutionBinding(tenantId, 'agex_1', 'native_1')
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ endedAt: 999n, externalSessionId: 'native_old' })
    )
    await service.endSupersededExecutionBinding(tenantId, 'agex_1', 'native_1')
    expect(mocks.endBinding).not.toHaveBeenCalled()
  })
})

describe('machineId and harnessVersion binding persistence', () => {
  it('persists machineId and harnessVersion on ingest binding creation and updates live identity', async () => {
    mocks.findLatestBinding.mockResolvedValue(null)
    mocks.createBinding.mockImplementation(async (data: unknown) => data)

    const created = await service.resolveIngestBinding(
      tenantId,
      ingestObserver({ harnessVersion: '0.12.0' }),
      'prj_1',
      'native_t3',
      { machineId: 'mach_1' }
    )
    expect(created).toMatchObject({
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })

    const existing = bindingRow({ machineId: null, harnessVersion: null })
    mocks.findLatestBinding.mockResolvedValue(existing)
    const updated = await service.resolveIngestBinding(
      tenantId,
      ingestObserver(),
      'prj_1',
      'native_1',
      { machineId: 'mach_2', harnessVersion: '0.12.1' }
    )
    expect(mocks.updateBindingIdentity).toHaveBeenCalledWith(
      tenantId,
      'rtbind_1',
      'mach_2',
      '0.12.1'
    )
    expect(updated).toMatchObject({
      machineId: 'mach_2',
      harnessVersion: '0.12.1',
    })
  })

  it('persists machineId and harnessVersion when claiming a binding', async () => {
    mocks.retrieveObserver.mockResolvedValue({
      id: 'rtobs_1',
      stoppedAt: null,
      harnessVersion: '0.12.0',
      capabilitiesJson: [],
      recognizedClassCounts: {},
    })
    mocks.findLatestBinding.mockResolvedValue(
      bindingRow({ machineId: 'mach_1' })
    )
    mocks.createBinding.mockImplementation(async (data: unknown) => data)
    mocks.listUnboundEvents.mockResolvedValue([])

    const claimed = await service.claimBindingForExecution(
      'org_1',
      'native_1',
      {
        executionId: 'agex_1',
      }
    )
    expect(claimed.error).toBeNull()
    expect(mocks.createBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        machineId: 'mach_1',
        harnessVersion: '0.12.0',
      })
    )
    expect(claimed.data?.binding).toMatchObject({
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
  })
})
