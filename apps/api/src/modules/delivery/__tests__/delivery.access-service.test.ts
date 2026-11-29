import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  run: vi.fn(),
  issue: vi.fn(),
  execution: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  decide: vi.fn(),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.tenant,
  resolveRun: mocks.run,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.issue }))
vi.mock('../delivery.repository.js', () => ({
  retrieveExecution: mocks.execution,
  retrieveExecutionWithContext: mocks.execution,
  createAccessRequest: mocks.create,
  retrieveAccessRequest: mocks.retrieve,
  decideAccessRequest: mocks.decide,
  createExecutionNotice: vi.fn(),
}))
const service = await import('../delivery.access-service.js')

describe('delegated access requests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tenant.mockResolvedValue({ data: { id: 'tenant' }, error: null })
    mocks.run.mockResolvedValue({
      data: { id: 'run', projectId: 'project' },
      error: null,
    })
    mocks.execution.mockResolvedValue({
      id: 'child',
      runId: 'run',
      parentExecutionId: 'parent',
      role: 'implementer',
    })
    mocks.issue.mockResolvedValue({
      data: { id: 'issue', projectId: 'project' },
      error: null,
    })
    mocks.create.mockResolvedValue({ id: 'request', status: 'pending' })
  })
  it('records an issue-specific request for the verified credential', async () => {
    const result = await service.createAccessRequest('org', 'child', 'token', {
      issueId: 'PROJ-1',
      capability: 'issue.comment.write',
      reason: 'Need to comment',
    })
    expect(result.data).toEqual({ id: 'request', status: 'pending' })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenId: 'token',
        issueId: 'issue',
        executionId: 'child',
        parentExecutionId: 'parent',
        access: 'write',
      })
    )
  })
  it('records a capability request without widening the resource scope', async () => {
    await service.createAccessRequest('org', 'child', 'token', {
      issueId: 'PROJ-1',
      capability: 'run.read',
      reason: 'Need Run context',
    })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        issueId: 'issue',
        capability: 'run.read',
        access: 'capability',
      })
    )
  })
  it('rejects a request for an issue in another project', async () => {
    mocks.issue.mockResolvedValueOnce({
      data: { id: 'foreign', projectId: 'other' },
      error: null,
    })
    expect(
      (
        await service.createAccessRequest('org', 'child', 'token', {
          issueId: 'foreign',
          capability: 'issue.read',
          reason: 'Context',
        })
      ).error?.code
    ).toBe('projects/forbidden')
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it.each(['goal.manage', 'issue.update'] as const)(
    'accepts a worker request for %s',
    async (capability) => {
      const result = await service.createAccessRequest(
        'org',
        'child',
        'token',
        {
          issueId: 'issue',
          capability,
          reason: 'Update the record',
        }
      )
      expect(result).toEqual({
        data: { id: 'request', status: 'pending' },
        error: null,
      })
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          issueId: 'issue',
          capability,
          access: 'capability',
        })
      )
    }
  )
  it('allows a worker to request an explicit transition exception', async () => {
    const result = await service.createAccessRequest('org', 'child', 'token', {
      issueId: 'issue',
      capability: 'issue.transition',
      reason: 'Complete the work',
    })
    expect(result.error).toBeNull()
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        capability: 'issue.transition',
        access: 'write',
      })
    )
  })
  it('requires the recorded parent to decide and reports the decision', async () => {
    mocks.retrieve.mockResolvedValue({
      parentExecutionId: 'parent',
      executionId: 'child',
    })
    mocks.decide.mockResolvedValue('approved')
    expect(
      (
        await service.decideAccessRequest('org', 'request', {
          parentExecutionId: 'other',
          approve: true,
        })
      ).error?.code
    ).toBe('projects/forbidden')
    expect(
      (
        await service.decideAccessRequest('org', 'request', {
          parentExecutionId: 'parent',
          approve: true,
        })
      ).data
    ).toEqual({ status: 'approved' })
  })
})
