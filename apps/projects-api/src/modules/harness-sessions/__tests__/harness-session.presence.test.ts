import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  execution: vi.fn(),
  retrieve: vi.fn(),
  touch: vi.fn(),
  renew: vi.fn(),
  claim: vi.fn(),
  failure: vi.fn(),
  run: vi.fn(),
}))
vi.mock('../../delivery/index.js', async () => ({
  isTerminalRunStatus: (await import('../../delivery/delivery.lifecycle.js'))
    .isTerminalRunStatus,
  resolveEnabledTenant: mocks.tenant,
  retrieveExecution: mocks.execution,
  retrieveRun: mocks.run,
}))
vi.mock('../harness-session.repository.js', () => ({
  retrieveSession: mocks.retrieve,
  touchSession: mocks.touch,
  renewPresence: mocks.renew,
  claimPresence: mocks.claim,
  recordPresenceFailure: mocks.failure,
}))
import {
  beginPresence,
  renewPresence,
  recordPresenceFailure,
} from '../harness-session.presence.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ data: { id: 'tenant-1' }, error: null })
  mocks.retrieve.mockResolvedValue({
    id: 'session-1',
    projectId: 'project-1',
    status: 'active',
    metadata: null,
  })
  mocks.execution.mockResolvedValue({
    data: {
      id: 'execution-1',
      runId: 'run-1',
      status: 'running',
      harnessSessionId: 'session-1',
    },
    error: null,
  })
  mocks.run.mockResolvedValue({ data: { projectId: 'project-1' }, error: null })
  mocks.claim.mockResolvedValue(1)
  mocks.renew.mockResolvedValue(1)
})

describe('process presence capabilities', () => {
  it('records adapter failures without touching session lifecycle or lease state', async () => {
    mocks.failure.mockResolvedValue(1)
    expect(await recordPresenceFailure('org', 'session-1', 'lookup')).toEqual({
      data: { recorded: true },
      error: null,
    })
    expect(mocks.failure).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      'lookup',
      expect.any(BigInt)
    )
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.touch).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
    expect(mocks.renew).not.toHaveBeenCalled()
  })
  it('binds a random token to the linked session and stores only its hash', async () => {
    const started = await beginPresence('org', 'session-1', 'execution-1')
    expect(started.error).toBeNull()
    const metadata = {
      leaseTokenHash: mocks.claim.mock.calls[0]![3],
      leaseExecutionId: 'execution-1',
      leaseObservedAt: Number(mocks.claim.mock.calls[0]![4]),
    }
    expect(metadata.leaseTokenHash).not.toBe(started.data?.token)
    expect(metadata.leaseObservedAt).toEqual(expect.any(Number))
    mocks.retrieve.mockResolvedValue({
      id: 'session-1',
      status: 'active',
      metadata,
    })
    expect(
      (await renewPresence('org', 'session-1', started.data!.token)).error
    ).toBeNull()
    expect(mocks.renew).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      metadata.leaseTokenHash,
      expect.any(BigInt)
    )
  })
  it('rejects a token belonging to another session', async () => {
    const started = await beginPresence('org', 'session-1', 'execution-1')
    mocks.retrieve.mockResolvedValue({
      id: 'session-2',
      status: 'active',
      metadata: { leaseTokenHash: '0'.repeat(64) },
    })
    expect(
      (await renewPresence('org', 'session-2', started.data!.token)).error?.code
    ).toBe('projects/execution-session-invalid')
    expect(mocks.renew).not.toHaveBeenCalled()
  })
  it('cannot mint a lease for an unrelated execution or completed session', async () => {
    mocks.execution.mockResolvedValue({
      data: { status: 'running', harnessSessionId: 'other-session' },
      error: null,
    })
    expect(
      (await beginPresence('org', 'session-1', 'execution-1')).error
    ).not.toBeNull()
    expect(mocks.touch).not.toHaveBeenCalled()
  })
  it('refuses a second holder without replacing the live capability', async () => {
    mocks.claim.mockResolvedValue(0)
    expect(
      (await beginPresence('org', 'session-1', 'execution-1')).error?.code
    ).toBe('projects/execution-session-invalid')
    expect(mocks.failure).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      'lease-owned',
      expect.any(BigInt)
    )
    expect(mocks.touch).not.toHaveBeenCalled()
  })
  it('records why a session without a Project cannot acquire presence', async () => {
    mocks.retrieve.mockResolvedValue({
      id: 'session-1',
      status: 'active',
      projectId: null,
    })
    expect(
      (await beginPresence('org', 'session-1', 'execution-1')).error?.code
    ).toBe('projects/execution-session-invalid')
    expect(mocks.failure).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      'identity',
      expect.any(BigInt)
    )
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it('rejects cross-Project presence even for a linked running execution', async () => {
    mocks.run.mockResolvedValue({
      data: { projectId: 'other-project' },
      error: null,
    })
    expect(
      (await beginPresence('org', 'session-1', 'execution-1')).error?.code
    ).toBe('projects/execution-session-invalid')
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it('stops renewals when the owning execution ends', async () => {
    const started = await beginPresence('org', 'session-1', 'execution-1')
    mocks.retrieve.mockResolvedValue({
      id: 'session-1',
      status: 'active',
      metadata: {
        leaseTokenHash: mocks.claim.mock.calls[0]![3],
        leaseExecutionId: 'execution-1',
      },
    })
    mocks.execution.mockResolvedValue({
      data: { status: 'completed', harnessSessionId: 'session-1' },
      error: null,
    })
    expect(
      (await renewPresence('org', 'session-1', started.data!.token)).error?.code
    ).toBe('projects/execution-terminal')
    expect(mocks.renew).not.toHaveBeenCalled()
    expect(mocks.failure).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      'execution-ended',
      expect.any(BigInt)
    )
  })
  it('returns a terminal signal when finalization races the renewal write', async () => {
    const started = await beginPresence('org', 'session-1', 'execution-1')
    mocks.retrieve.mockResolvedValue({
      id: 'session-1',
      status: 'active',
      metadata: {
        leaseTokenHash: mocks.claim.mock.calls[0]![3],
        leaseExecutionId: 'execution-1',
      },
    })
    mocks.execution
      .mockResolvedValueOnce({
        data: {
          id: 'execution-1',
          runId: 'run-1',
          status: 'running',
          harnessSessionId: 'session-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'execution-1',
          runId: 'run-1',
          status: 'completed',
          harnessSessionId: 'session-1',
        },
        error: null,
      })
    mocks.run.mockResolvedValue({
      data: { id: 'run-1', status: 'completed' },
      error: null,
    })
    mocks.renew.mockResolvedValue(0)
    expect(
      (await renewPresence('org', 'session-1', started.data!.token)).error?.code
    ).toBe('projects/execution-terminal')
  })
  it('permits a new execution to replace a definitively ended holder using a compare-and-set hash', async () => {
    mocks.retrieve.mockResolvedValue({
      id: 'session-1',
      status: 'active',
      projectId: 'project-1',
      metadata: {
        leaseExecutionId: 'old-execution',
        leaseTokenHash: 'old-hash',
      },
    })
    mocks.execution.mockImplementation(async (_org, id) => ({
      data: {
        id,
        status: id === 'old-execution' ? 'completed' : 'running',
        harnessSessionId: 'session-1',
        runId: 'run-1',
      },
      error: null,
    }))
    expect(
      (await beginPresence('org', 'session-1', 'execution-1')).error
    ).toBeNull()
    expect(mocks.claim).toHaveBeenCalledWith(
      'tenant-1',
      'session-1',
      'execution-1',
      expect.any(String),
      expect.any(BigInt),
      'old-hash'
    )
  })
})
