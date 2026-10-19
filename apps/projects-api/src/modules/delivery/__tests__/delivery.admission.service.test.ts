import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  retrieveSession: vi.fn(),
  findBindingByExecution: vi.fn(),
  retrieveObserver: vi.fn(),
  resolveEvidence: vi.fn(),
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveExecution: mocks.retrieveExecution,
  retrieveRun: mocks.retrieveRun,
}))
vi.mock('../../harness-sessions/harness-session.service.js', () => ({
  retrieveSessionRow: mocks.retrieveSession,
}))
vi.mock('../../runtime/runtime.binding.service.js', () => ({
  findBindingByExecution: mocks.findBindingByExecution,
}))
vi.mock('../../runtime/runtime.observer.service.js', () => ({
  retrieveObserver: mocks.retrieveObserver,
}))
vi.mock('../../runtime/runtime.evidence.service.js', () => ({
  resolveRuntimeAdmissionEvidence: mocks.resolveEvidence,
}))
const service = await import('../delivery.admission.service.js')

const NOW = 1_792_123_456

function executionRow(overrides = {}) {
  return {
    id: 'agex_1',
    runId: 'imprun_1',
    harnessSessionId: 'hses_1',
    status: 'running',
    ...overrides,
  }
}

function sessionRow(overrides = {}) {
  return {
    id: 'hses_1',
    projectId: 'prj_1',
    status: 'active',
    externalSessionId: 'native_1',
    metadata: {},
    ...overrides,
  }
}

function bindingRow(overrides = {}) {
  return {
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    externalSessionId: 'native_1',
    observerInstanceId: 'rtobs_1',
    endedAt: null,
    ...overrides,
  }
}

function observerRow(overrides = {}) {
  return {
    id: 'rtobs_1',
    lastHeartbeatAt: BigInt(NOW - 5),
    stoppedAt: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  delete process.env.PROJECTS_ADMISSION_ENFORCEMENT
  mocks.retrieveExecution.mockResolvedValue(executionRow())
  mocks.retrieveRun.mockResolvedValue({ id: 'imprun_1', projectId: 'prj_1' })
  mocks.retrieveSession.mockResolvedValue(sessionRow())
  mocks.findBindingByExecution.mockResolvedValue(bindingRow())
  mocks.retrieveObserver.mockResolvedValue(observerRow())
  mocks.resolveEvidence.mockResolvedValue({
    guardProven: false,
    guardBypassDetected: false,
    enforcementLevel: 'L1',
    harnessVersionCertified: false,
    processAlive: null,
    credentialsUsable: null,
    hookState: null,
    admissionSegmentId: 'aseg_1',
  })
})

describe('resolveAdmissionFacts', () => {
  it('proves a healthy observed execution', async () => {
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.error).toBeNull()
    expect(facts.data).toMatchObject({
      executionStatus: 'running',
      bindingMismatch: null,
      observerAttached: true,
      observerHeartbeatAt: NOW - 5,
      observerIncarnationRetired: false,
      enforcementLevel: 'L1',
    })
  })

  it('detects a live legacy lease without an observer row', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.retrieveObserver.mockResolvedValue(null)
    mocks.retrieveSession.mockResolvedValue(
      sessionRow({
        metadata: { leaseExecutionId: 'agex_1', leaseObservedAt: NOW - 10 },
      })
    )
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.error).toBeNull()
    expect(facts.data).toMatchObject({
      observerAttached: false,
      legacyLeaseLive: true,
    })
  })

  it('detects an ended binding as a retired incarnation', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ endedAt: BigInt(NOW - 60) })
    )
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.data).toMatchObject({
      observerAttached: false,
      observerIncarnationRetired: true,
    })
  })

  it('detects session divergence between binding and execution', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ harnessSessionId: 'hses_other' })
    )
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.data?.bindingMismatch).toBe('execution-session-mismatch')
  })

  it('detects native session divergence between binding and session', async () => {
    mocks.findBindingByExecution.mockResolvedValue(
      bindingRow({ externalSessionId: 'native_other' })
    )
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.data?.bindingMismatch).toBe('native-session-mismatch')
  })

  it('detects a cross-project session', async () => {
    mocks.retrieveRun.mockResolvedValue({
      id: 'imprun_1',
      projectId: 'prj_other',
    })
    const facts = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(facts.data?.bindingMismatch).toBe('execution-session-mismatch')
  })

  it('maps terminal and queued execution lifecycles', async () => {
    mocks.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'failed' })
    )
    const terminal = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(terminal.data?.executionStatus).toBe('terminal')
    mocks.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'queued' })
    )
    const queued = await service.resolveAdmissionFacts('ten_1', 'agex_1', NOW)
    expect(queued.data?.executionStatus).toBe('queued')
  })

  it('passes missing executions through as not-found', async () => {
    mocks.retrieveExecution.mockResolvedValue(null)
    const facts = await service.resolveAdmissionFacts(
      'ten_1',
      'agex_missing',
      NOW
    )
    expect(facts.data).toBeNull()
    expect(facts.error?.code).toBe('projects/execution-not-found')
  })
})

describe('deriveExecutionAdmission', () => {
  it('admits a healthy observed execution at L1', async () => {
    const verdict = await service.deriveExecutionAdmission(
      'ten_1',
      'agex_1',
      NOW
    )
    expect(verdict.error).toBeNull()
    expect(verdict.data).toEqual({
      state: 'admitted',
      reasonCode: 'harness-version-uncertified',
      level: 'L1',
      executionId: 'agex_1',
      observedAt: NOW,
      presenceObservedAt: NOW - 5,
      admissionSegmentId: 'aseg_1',
    })
  })

  it('repairs when nothing observes a running execution', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.retrieveObserver.mockResolvedValue(null)
    const verdict = await service.deriveExecutionAdmission(
      'ten_1',
      'agex_1',
      NOW
    )
    expect(verdict.data).toMatchObject({
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
    })
  })

  it('repairs on a stale observer heartbeat', async () => {
    mocks.retrieveObserver.mockResolvedValue(
      observerRow({ lastHeartbeatAt: BigInt(NOW - 60) })
    )
    const verdict = await service.deriveExecutionAdmission(
      'ten_1',
      'agex_1',
      NOW
    )
    expect(verdict.data).toMatchObject({
      state: 'repair_required',
      reasonCode: 'observer-degraded',
    })
  })
})

describe('requireExecutionAdmission', () => {
  it('passes admitted executions', async () => {
    await expect(
      service.requireExecutionAdmission('ten_1', 'agex_1', NOW)
    ).resolves.toBeNull()
  })

  it('denies unadmitted executions with the exact state and reason', async () => {
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.retrieveObserver.mockResolvedValue(null)
    const error = await service.requireExecutionAdmission(
      'ten_1',
      'agex_1',
      NOW
    )
    expect(error?.code).toBe('projects/admission-required')
    expect(error?.details).toEqual({
      executionId: 'agex_1',
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
      level: 'L1',
    })
  })

  it('is bypassed only by the explicit emergency breaker', async () => {
    process.env.PROJECTS_ADMISSION_ENFORCEMENT = 'off'
    mocks.findBindingByExecution.mockResolvedValue(null)
    mocks.retrieveObserver.mockResolvedValue(null)
    await expect(
      service.requireExecutionAdmission('ten_1', 'agex_1', NOW)
    ).resolves.toBeNull()
  })
})
