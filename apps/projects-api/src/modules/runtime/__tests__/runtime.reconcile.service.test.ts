import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  retrieveSession: vi.fn(),
  getCompactRunContext: vi.fn(),
  listExecutions: vi.fn(),
  listRunActivity: vi.fn(),
  recordDeliveryEvent: vi.fn(),
  retrieveProjection: vi.fn(),
  findBindingByExecution: vi.fn(),
  retrieveObserver: vi.fn(),
  findObserverBySession: vi.fn(),
  claimBindingForExecution: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRun: mocks.retrieveRun,
  getCompactRunContext: mocks.getCompactRunContext,
  listExecutions: mocks.listExecutions,
  listRunActivity: mocks.listRunActivity,
  recordDeliveryEvent: mocks.recordDeliveryEvent,
  isTerminalExecutionStatus: (status: string) =>
    ['completed', 'failed', 'canceled', 'quota-exhausted', 'killed'].includes(
      status
    ),
  isTerminalRunStatus: (status: string) =>
    ['completed', 'failed', 'canceled'].includes(status),
}))
vi.mock('../../harness-sessions/index.js', () => ({
  retrieveSession: mocks.retrieveSession,
}))
vi.mock('../runtime.binding.service.js', () => ({
  claimBindingForExecution: mocks.claimBindingForExecution,
}))
vi.mock('../runtime.repository.js', () => ({
  retrieveProjection: mocks.retrieveProjection,
  findBindingByExecution: mocks.findBindingByExecution,
  retrieveObserver: mocks.retrieveObserver,
  findObserverBySession: mocks.findObserverBySession,
}))

const service = await import('../runtime.reconcile.service.js')

const NOW = 2_000_000
const tenantId = 'tenant_1'

function executionRow(overrides = {}) {
  return {
    id: 'agex_1',
    runId: 'imprun_1',
    status: 'running',
    harnessSessionId: 'hses_1',
    updatedAt: NOW - 30,
    ...overrides,
  }
}

function runRow(overrides = {}) {
  return {
    id: 'imprun_1',
    projectId: 'prj_1',
    issueId: 'iss_1',
    status: 'implementing',
    startedAt: NOW - 3600,
    declaredWait: null,
    ...overrides,
  }
}

function sessionRow(overrides = {}) {
  return {
    id: 'hses_1',
    status: 'active',
    externalSessionId: 'native_1',
    lastSeenAt: NOW - 30,
    metadata: {
      leaseExecutionId: 'agex_1',
      leaseObservedAt: NOW - 10,
    },
    ...overrides,
  }
}

function projectionRow(overrides = {}) {
  return {
    executionId: 'agex_1',
    tenantId,
    observerHealth: 'healthy',
    nativeSessionState: null,
    runtimeActivity: 'working',
    currentActivity: null,
    currentActivityAt: null,
    coverageJson: null,
    lastRuntimeEventAt: BigInt(NOW - 30),
    lastMcpActivityAt: null,
    quotaStateJson: null,
    openTurnId: null,
    openTurnStartedAt: null,
    approvalRequestedAt: null,
    approvalDecidedAt: null,
    quotaExhaustedAt: null,
    updatedAt: BigInt(NOW - 30),
    ...overrides,
  }
}

function observerRow(overrides = {}) {
  return {
    id: 'rtobs_1',
    tenantId,
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude-code',
    health: 'healthy',
    lastHeartbeatAt: BigInt(NOW - 30),
    lastRecognizedEventAt: BigInt(NOW - 30),
    recognizedEventCount: 12,
    recognizedClassCounts: null,
    malformedEventCount: 0,
    startedAt: BigInt(NOW - 3600),
    stoppedAt: null,
    createdAt: BigInt(NOW - 3600),
    updatedAt: BigInt(NOW - 30),
    ...overrides,
  }
}

function bindingRow(overrides = {}) {
  return {
    id: 'rtbind_1',
    tenantId,
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessSessionId: 'hses_1',
    executionId: 'agex_1',
    bindingGeneration: 1,
    observerInstanceId: 'rtobs_1',
    boundAt: BigInt(NOW - 3600),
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
    data: executionRow(),
    error: null,
  })
  mocks.retrieveRun.mockResolvedValue({ data: runRow(), error: null })
  mocks.retrieveSession.mockResolvedValue({
    data: sessionRow(),
    error: null,
  })
  mocks.retrieveProjection.mockResolvedValue(projectionRow())
  mocks.findBindingByExecution.mockResolvedValue(bindingRow())
  mocks.retrieveObserver.mockResolvedValue(observerRow())
  mocks.findObserverBySession.mockResolvedValue(null)
  mocks.listRunActivity.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: null },
    error: null,
  })
  mocks.recordDeliveryEvent.mockResolvedValue({
    data: { id: 'devt_1' },
    error: null,
  })
  mocks.claimBindingForExecution.mockResolvedValue({
    data: {
      binding: { bindingGeneration: 2 },
      reused: false,
      associatedEvents: 0,
      associatedTurns: 0,
      associatedItems: 0,
    },
    error: null,
  })
})

describe('reconcileExecution', () => {
  it('reports no findings for a healthy bound execution', async () => {
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(result.error).toBeNull()
    expect(result.data?.findings).toEqual([])
    expect(mocks.claimBindingForExecution).not.toHaveBeenCalled()
    expect(mocks.recordDeliveryEvent).not.toHaveBeenCalled()
  })

  it('heals a missing binding and records the finding', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: false,
      now: NOW,
    })
    expect(result.error).toBeNull()
    expect(mocks.claimBindingForExecution).toHaveBeenCalledWith(
      'org_1',
      'native_1',
      { executionId: 'agex_1', harnessSessionId: 'hses_1' }
    )
    const [entry] = result.data?.findings ?? []
    expect(entry).toMatchObject({
      code: 'missing-binding',
      healed: true,
      reported: true,
    })
    expect(mocks.recordDeliveryEvent).toHaveBeenCalledWith(
      tenantId,
      expect.objectContaining({
        eventType: 'execution.reconciliation-finding',
        subjectType: 'execution',
        subjectId: 'agex_1',
        actorType: 'system',
      })
    )
  })

  it('never heals or reports on a dry run', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      now: NOW,
    })
    expect(result.error).toBeNull()
    expect(result.data?.findings).toHaveLength(1)
    expect(result.data?.findings[0]).toMatchObject({
      code: 'missing-binding',
      healed: false,
      reported: false,
    })
    expect(mocks.claimBindingForExecution).not.toHaveBeenCalled()
    expect(mocks.recordDeliveryEvent).not.toHaveBeenCalled()
  })

  it('surfaces a failed heal without failing the run', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.claimBindingForExecution.mockResolvedValue({
      data: null,
      error: { code: 'projects/execution-not-found', message: 'gone' },
    })
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: false,
      now: NOW,
    })
    expect(result.error).toBeNull()
    expect(result.data?.findings[0]).toMatchObject({
      code: 'missing-binding',
      healed: false,
      reported: true,
    })
    expect(result.data?.findings[0]?.detail ?? '').toContain('Heal failed')
  })

  it('flags abandoned work only once tAbandon is set', async () => {
    mocks.retrieveSession.mockResolvedValue({ data: null, error: null })
    mocks.retrieveExecution.mockResolvedValue({
      data: executionRow({ harnessSessionId: null, updatedAt: NOW - 7200 }),
      error: null,
    })
    mocks.retrieveProjection.mockResolvedValue(
      projectionRow({
        observerHealth: 'lost',
        lastRuntimeEventAt: BigInt(NOW - 7200),
        lastMcpActivityAt: BigInt(NOW - 7200),
      })
    )
    mocks.findBindingByExecution.mockResolvedValue(bindingRow())
    const unset = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(
      unset.data?.findings.some(
        (entry) => entry.code === 'unconfirmed-abandoned'
      )
    ).toBe(false)
    expect(unset.data?.skippedRules).toContain(
      'unconfirmed-abandoned: tAbandon unset'
    )

    const flagged = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
      policy: {
        tActive: 300,
        tQuiet: 1200,
        tBlind: null,
        tLost: 1800,
        tAbandon: 3600,
        turnCeiling: null,
      },
    })
    expect(
      flagged.data?.findings.some(
        (entry) => entry.code === 'unconfirmed-abandoned'
      )
    ).toBe(true)
  })

  it('flags a terminal execution whose observer still reports live', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: executionRow({ status: 'completed' }),
      error: null,
    })
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(
      result.data?.findings.some(
        (entry) => entry.code === 'terminal-with-live-observer'
      )
    ).toBe(true)
    // Finding only: the reconciler never stops the observer itself.
    expect(mocks.recordDeliveryEvent).not.toHaveBeenCalled()
  })

  it('flags a blind suspect from MCP corroboration without recognized events', async () => {
    mocks.retrieveObserver.mockResolvedValue(
      observerRow({ recognizedEventCount: 0, health: 'starting' })
    )
    mocks.retrieveProjection.mockResolvedValue(
      projectionRow({
        observerHealth: 'starting',
        lastRuntimeEventAt: null,
        lastMcpActivityAt: BigInt(NOW - 60),
        coverageJson: { ratio: 0, missingClasses: ['tool.*', 'model.*'] },
      })
    )
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(
      result.data?.findings.some(
        (entry) => entry.code === 'telemetry-blind-suspect'
      )
    ).toBe(true)
  })

  it('flags v1-live against v2-lost telemetry', async () => {
    mocks.retrieveSession.mockResolvedValue({
      data: sessionRow({
        lastSeenAt: NOW - 4000,
        metadata: {
          leaseExecutionId: 'agex_1',
          leaseObservedAt: NOW - 10,
        },
      }),
      error: null,
    })
    mocks.retrieveExecution.mockResolvedValue({
      data: executionRow({ updatedAt: NOW - 4000 }),
      error: null,
    })
    mocks.retrieveProjection.mockResolvedValue(
      projectionRow({
        observerHealth: 'lost',
        lastRuntimeEventAt: BigInt(NOW - 4000),
        lastMcpActivityAt: null,
      })
    )
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    const shadow = result.data?.findings.find(
      (entry) => entry.code === 'shadow-mismatch'
    )
    expect(shadow?.metadata.direction).toBe('v1-live-v2-lost')
  })

  it('flags v2-working that the v1 lease plane cannot see', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: executionRow({ harnessSessionId: null }),
      error: null,
    })
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ harnessSessionId: null })
    )
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    const shadow = result.data?.findings.find(
      (entry) => entry.code === 'shadow-mismatch'
    )
    expect(shadow?.metadata.direction).toBe('v1-offline-v2-working')
  })

  it('flags verifying work with outstanding verification records', async () => {
    mocks.retrieveRun.mockResolvedValue({
      data: runRow({ status: 'verifying' }),
      error: null,
    })
    mocks.retrieveProjection.mockResolvedValue(
      projectionRow({
        openTurnId: 'exturn_1',
        lastRuntimeEventAt: BigInt(NOW - 4000),
      })
    )
    mocks.getCompactRunContext.mockResolvedValue({
      data: {
        verification: {
          pendingChecks: ['tests'],
          failedChecks: [] as string[],
        },
      },
      error: null,
    })
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(
      result.data?.findings.some(
        (entry) => entry.code === 'verification-obligation-pending'
      )
    ).toBe(true)
  })

  it('skips the verification rule when context is unavailable', async () => {
    mocks.retrieveRun.mockResolvedValue({
      data: runRow({ status: 'verifying' }),
      error: null,
    })
    mocks.getCompactRunContext.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found' },
    })
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: true,
      now: NOW,
    })
    expect(result.data?.skippedRules).toContain(
      'verification-obligation-pending: context unavailable'
    )
  })

  it('does not re-report a finding emitted within a day', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.listRunActivity.mockResolvedValue({
      data: {
        items: [
          {
            eventType: 'execution.reconciliation-finding',
            subjectId: 'agex_1',
            occurredAt: NOW - 3600,
            metadata: { finding: 'missing-binding' },
          },
        ],
        hasMore: false,
        totalCount: null,
      },
      error: null,
    })
    const result = await service.reconcileExecution('org_1', 'agex_1', {
      dryRun: false,
      now: NOW,
    })
    expect(result.data?.findings[0]).toMatchObject({
      code: 'missing-binding',
      healed: true,
      reported: false,
    })
    expect(mocks.recordDeliveryEvent).not.toHaveBeenCalled()
  })
})

describe('reconcileScope', () => {
  it('rejects an empty scope', async () => {
    const result = await service.reconcileScope('org_1', {})
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/reconcile-scope-required')
  })

  it('reconciles every execution of a run', async () => {
    mocks.listExecutions.mockResolvedValue({
      data: [{ id: 'agex_1' }, { id: 'agex_2' }],
      error: null,
    })
    mocks.findBindingByExecution.mockResolvedValue(null)
    const result = await service.reconcileScope('org_1', {
      runId: 'imprun_1',
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.executions).toHaveLength(2)
    expect(result.data?.findingCount).toBe(2)
    expect(result.data?.healedCount).toBe(0)
  })

  it('keeps one unreadable execution from aborting the scope', async () => {
    mocks.retrieveExecution
      .mockResolvedValueOnce({
        data: executionRow({ id: 'agex_1' }),
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/execution-not-found' },
      })
    const result = await service.reconcileScope('org_1', {
      executionIds: ['agex_1', 'agex_gone'],
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.executions[1]).toMatchObject({
      executionId: 'agex_gone',
      skippedRules: ['reconcile: projects/execution-not-found'],
    })
  })
})
