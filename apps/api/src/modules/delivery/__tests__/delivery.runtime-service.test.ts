import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, service } = vi.hoisted(() => ({
  repository: {
    retrieveExecution: vi.fn(),
    bindExecutionRuntime: vi.fn(),
    updateExternalRuntime: vi.fn(),
    updateProcessRuntime: vi.fn(),
  },
  service: { resolveEnabledTenant: vi.fn() },
}))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => service)
const {
  bindDelegationRuntime,
  updateDelegationRuntime,
  canTransitionRuntimeStatus,
  isTerminalRuntimeStatus,
  VALID_RUNTIME_STATUS_TRANSITIONS,
} = await import('../delivery.runtime-service.js')

describe('runtime binding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tenant' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue({
      id: 'child',
      runId: 'run',
      parentExecutionId: 'parent',
    })
  })
  it('binds only the named parent child pair and normalizes optional references', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('bound')
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.data).toEqual({ bound: true })
    expect(repository.bindExecutionRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        executionId: 'child',
        parentExecutionId: 'parent',
        binding: expect.objectContaining({
          provider: 'remote',
          authority: 'external',
          taskRef: null,
        }),
      })
    )
  })
  it('rejects another parent without writing', async () => {
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'other',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.error?.code).toBe('projects/execution-not-found')
    expect(repository.bindExecutionRuntime).not.toHaveBeenCalled()
  })
  it('reports a conflicting binding', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('conflict')
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'projects',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
  })
  it('accepts external updates and reports ignored terminal or final-report observations', async () => {
    repository.updateExternalRuntime
      .mockResolvedValueOnce('updated')
      .mockResolvedValueOnce('ignored')
    const input = {
      parentExecutionId: 'parent',
      status: 'completed' as const,
      exitCode: 0,
    }
    expect((await updateDelegationRuntime('org', 'child', input)).data).toEqual(
      { updated: true }
    )
    expect((await updateDelegationRuntime('org', 'child', input)).data).toEqual(
      { updated: false }
    )
    expect(repository.updateExternalRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        status: 'completed',
        exitCode: 0,
      })
    )
  })
  it('rejects updates for Projects-owned bindings', async () => {
    repository.updateExternalRuntime.mockResolvedValue('conflict')
    expect(
      (
        await updateDelegationRuntime('org', 'child', {
          parentExecutionId: 'parent',
          status: 'running',
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })

  it('enforces the runtimeStatus transition table and rejects transitions out of terminal states', async () => {
    expect(VALID_RUNTIME_STATUS_TRANSITIONS.pending).toEqual([
      'starting',
      'connected',
      'running',
      'exited',
      'lost',
      'startup_failed',
      'cancelled',
    ])
    expect(canTransitionRuntimeStatus('pending', 'starting')).toBe('valid')
    expect(canTransitionRuntimeStatus('starting', 'running')).toBe('valid')
    expect(canTransitionRuntimeStatus('connected', 'exited')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'lost')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'running')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'starting')).toBe('invalid')
    expect(canTransitionRuntimeStatus('exited', 'exited')).toBe(
      'idempotent-terminal'
    )
    expect(canTransitionRuntimeStatus('exited', 'running')).toBe('terminal')
    expect(canTransitionRuntimeStatus('lost', 'running')).toBe('terminal')
    expect(isTerminalRuntimeStatus('exited')).toBe(true)
    expect(isTerminalRuntimeStatus('lost')).toBe(true)
    expect(isTerminalRuntimeStatus('running')).toBe(false)

    repository.updateProcessRuntime.mockResolvedValue({
      kind: 'terminal',
      currentStatus: 'exited',
    })
    const res = await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'running',
      heartbeat: true,
    })
    expect(res.error?.code).toBe('projects/runtime-status-terminal')
    expect(res.error?.message).toBe(
      'Execution child already ended as exited; its process status cannot change.'
    )
  })

  it('binds observed authority with pid and machineId without requiring parentExecutionId', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('bound')
    const result = await bindDelegationRuntime('org', 'child', {
      provider: 'daemon',
      authority: 'observed',
      pid: 4242,
      machineId: 'host-1',
    })
    expect(result.data).toEqual({ bound: true })
    expect(repository.bindExecutionRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        executionId: 'child',
        binding: expect.objectContaining({
          provider: 'daemon',
          authority: 'observed',
          pid: 4242,
          machineId: 'host-1',
        }),
      })
    )
  })
})
