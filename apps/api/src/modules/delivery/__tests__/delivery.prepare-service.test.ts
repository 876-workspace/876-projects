import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  create: vi.fn(),
  replace: vi.fn(),
  exchange: vi.fn(),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.tenant,
}))
vi.mock('../delivery.execution-service.js', () => ({
  createExecution: mocks.create,
}))
vi.mock('../delivery.repository.js', () => ({
  replaceDelegationClaim: mocks.replace,
  exchangeDelegationClaim: mocks.exchange,
}))
const service = await import('../delivery.prepare-service.js')
const input = {
  parentExecutionId: 'parent',
  taskId: 'task',
  briefId: 'brief',
  issueId: 'issue',
  sourceRef: 'attempt-1',
  role: 'implementer' as const,
  harness: 'codex',
  access: 'standard' as const,
  hostSupportsMcp: true,
}

describe('delegation preparation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tenant.mockResolvedValue({ data: { id: 'tenant' }, error: null })
    mocks.create.mockResolvedValue({
      data: { id: 'child', assignedIssueId: 'issue' },
      error: null,
    })
    mocks.replace.mockResolvedValue(true)
  })
  it('returns a short lived claim and records only its hash', async () => {
    const result = await service.prepareDelegation('org', 'run', input, null)
    expect(result.data?.claim).toMatch(/^pjdc_/)
    expect(result.data?.runtimeRequirements).toEqual({
      harness: 'codex',
      model: null,
      effort: null,
      role: 'implementer',
      access: 'standard',
      projectsMcp: true,
    })
    expect(mocks.create).toHaveBeenCalledWith(
      'org',
      'run',
      expect.objectContaining({ taskId: 'task', briefId: 'brief' }),
      expect.objectContaining({ exclusiveTask: true })
    )
    expect(mocks.replace.mock.calls[0][0].tokenHash).not.toContain(
      result.data?.claim
    )
  })
  it('rejects hosts that cannot deliver credentials before creating an execution', async () => {
    expect(
      (
        await service.prepareDelegation(
          'org',
          'run',
          { ...input, hostSupportsMcp: false },
          null
        )
      ).error?.code
    ).toBe('projects/delegation-mcp-unavailable')
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('rejects a requested capability outside the actual caller grant', async () => {
    const caller = {
      object: 'projects.delegation-claims' as const,
      executionId: 'parent',
      parentExecutionId: 'root',
      runId: 'run',
      projectId: 'project',
      issueIds: ['issue'],
      tokenId: 'token',
      capabilities: ['projects.read'],
      scopeVersion: 2,
      scopeRole: 'orchestrator' as const,
      expiresAt: 9999999999,
    }
    expect(
      (
        await service.prepareDelegation(
          'org',
          'run',
          { ...input, capabilities: ['issue.comment.write'] },
          caller
        )
      ).error?.code
    ).toBe('projects/delegation-capability-invalid')
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('exchanges only a valid one-use claim for a child token', async () => {
    mocks.exchange
      .mockResolvedValueOnce({
        executionId: 'child',
        runId: 'run',
        expiresAt: 100n,
      })
      .mockResolvedValueOnce(null)
    expect(
      (await service.exchangeDelegationClaim('org', 'pjdc_claim')).data?.token
    ).toMatch(/^pjdt_/)
    expect(
      (await service.exchangeDelegationClaim('org', 'pjdc_claim')).error?.code
    ).toBe('projects/delegation-token-invalid')
  })
})
