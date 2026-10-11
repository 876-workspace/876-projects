import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  execution: vi.fn(),
  retrieve: vi.fn(),
  touch: vi.fn(),
  renew: vi.fn(),
}))
vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.tenant,
  retrieveExecution: mocks.execution,
}))
vi.mock('../harness-session.repository.js', () => ({
  retrieveSession: mocks.retrieve,
  touchSession: mocks.touch,
  renewPresence: mocks.renew,
}))
import { beginPresence, renewPresence } from '../harness-session.presence.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ data: { id: 'tenant-1' }, error: null })
  mocks.retrieve.mockResolvedValue({
    id: 'session-1',
    status: 'active',
    metadata: null,
  })
  mocks.execution.mockResolvedValue({
    data: {
      id: 'execution-1',
      status: 'running',
      harnessSessionId: 'session-1',
    },
    error: null,
  })
})

describe('process presence capabilities', () => {
  it('binds a random token to the linked session and stores only its hash', async () => {
    const started = await beginPresence('org', 'session-1', 'execution-1')
    expect(started.error).toBeNull()
    const metadata = mocks.touch.mock.calls[0]![1].metadata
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
})
