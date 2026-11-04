import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, service } = vi.hoisted(() => ({
  repository: {
    retrieveExecution: vi.fn(),
    bindExecutionRuntime: vi.fn(),
    updateExternalRuntime: vi.fn(),
  },
  service: { resolveEnabledTenant: vi.fn() },
}))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => service)
const { bindDelegationRuntime, updateDelegationRuntime } =
  await import('../delivery.runtime-service.js')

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
})
