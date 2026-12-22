import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'

const { prisma, repository, service, eventWrite, aiCatalog } = vi.hoisted(
  () => ({
    prisma: {
      decisionReference: {
        findMany: vi.fn(),
      },
      decision: {
        findMany: vi.fn(),
      },
      run: {
        findFirst: vi.fn(),
      },
      runStep: {
        findFirst: vi.fn(),
      },
    },
    repository: {
      retrieveExecution: vi.fn(),
      retrieveExecutionBySourceRef: vi.fn(),
      findExternalExecutionReport: vi.fn(),
      findOpenExecutionByNativeRef: vi.fn(),
      retrieveBrief: vi.fn(),
      updateBrief: vi.fn(),
      listBriefExecutions: vi.fn(),
      hasLiveBriefAttemptInOtherRun: vi.fn(async () => false),
      hasBriefAttemptInRun: vi.fn(async () => false),
      isPlanCompleted: vi.fn(async () => false),
      createExecution: vi.fn(),
      updateExecutionSnapshot: vi.fn(),
      createDelegationToken: vi.fn(),
      listBriefPhaseIssueIds: vi.fn(
        async (..._args: unknown[]): Promise<string[]> => []
      ),
      retrieveDelegationTokenByHash: vi.fn(),
      retrieveDelegationTokenBySourceRef: vi.fn(),
      listLiveDelegationTokensByExecution: vi.fn(),
      releaseDelegationTokenSourceRef: vi.fn(),
      revokeDelegationToken: vi.fn(),
      purgeExpiredDelegationTokens: vi.fn(),
    },
    service: {
      resolveEnabledTenant: vi.fn(),
      resolveRun: vi.fn(),
      assertRunMutable: vi.fn(() => null),
    },
    eventWrite: {
      recordDeliveryEvent: vi.fn(),
      emitDeliveryEvent: vi.fn(),
      resolveEventActor: vi.fn(() => ({
        actorType: 'system',
        actorUserId: null,
        actorExecutionId: null,
      })),
    },
    aiCatalog: {
      attributeExecutionRuntime: vi.fn(),
      isKnownHarnessRoute: vi.fn(async () => true),
      listHarnesses: vi.fn(async () => ({ data: [], error: null })),
      listModels: vi.fn(async () => ({ data: [], error: null })),
      resolveExecutionDisplayAttribution: vi.fn(),
    },
  })
)

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => service)
vi.mock('../delivery.event-write.js', () => eventWrite)
vi.mock('../../ai-catalog/index.js', () => aiCatalog)
vi.mock('../../issues/index.js', () => ({
  retrieve: vi.fn(),
  resolveIssue: vi.fn(),
}))
vi.mock('../../harness-sessions/index.js', () => ({
  resolveTenantSession: vi.fn(async () => null),
}))
vi.mock('../../agent-capture/agent-capture.reconciliation-service.js', () => ({
  reconcileExecutionArtifacts: vi.fn(async () => undefined),
}))
vi.mock('../delivery.brief-snapshot.js', () => ({
  deliveredGuidance: vi.fn(async () => []),
  mergeSnapshotGuidance: vi.fn(() => []),
  parseBriefSnapshot: vi.fn(() => null),
  snapshotJson: vi.fn((s: unknown) => s),
}))
import { retrieve as retrieveIssue, resolveIssue } from '../../issues/index.js'

const delegationService = await import('../delivery.delegation-service.js')
const executionService = await import('../delivery.execution-service.js')

const CREATED_AT = 1791824000n

function executionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'agex_child',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    parentExecutionId: 'agex_parent',
    status: 'running',
    ...overrides,
  }
}

function runRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'imprun_1',
    projectId: 'prj_1',
    issueId: 'iss_1',
    ...overrides,
  }
}

function tokenRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'delt_1',
    tenantId: 'ten_1',
    executionId: 'agex_child',
    runId: 'imprun_1',
    projectId: 'prj_1',
    issueIds: ['iss_1'],
    capabilities: null,
    tokenHash: 'hash',
    createdByExecutionId: null,
    expiresAt: CREATED_AT + 14400n,
    revokedAt: null,
    createdAt: CREATED_AT,
    ...overrides,
  }
}

describe('delegation tokens', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Number(CREATED_AT) * 1000)
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    service.resolveRun.mockResolvedValue({ data: runRow(), error: null })
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([])
  })

  afterEach(() => vi.useRealTimers())

  it('grants a scoped documentation worker the default propose capability', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ briefId: 'brief_docs', role: 'documenter' })
    )
    repository.retrieveBrief.mockResolvedValue({
      kind: 'documentation',
      scopePaths: ['apps/api/**'],
    })
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: null,
        scopeRole: 'worker',
      })
    )
    expect(ROLE_CAPABILITIES.worker).toContain('documentation.propose')
  })

  it('refuses a documentation launch without scope or documentation authority', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ briefId: 'brief_docs' })
    )
    repository.retrieveBrief.mockResolvedValue({
      kind: 'documentation',
      scopePaths: [],
    })
    const unscoped = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(unscoped.error?.message).toContain('--scope')
    repository.retrieveBrief.mockResolvedValue({
      kind: 'documentation',
      scopePaths: ['apps/api'],
    })
    const narrowed = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { capabilities: ['documentation.read'] }
    )
    expect(narrowed.error?.message).toContain('--grant documentation.propose')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('issues a single-use raw token bound to the execution run scope', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.delegation-token',
      executionId: 'agex_child',
      runId: 'imprun_1',
    })
    expect(result.data?.token).toMatch(/^pjdt_/)
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_child',
        runId: 'imprun_1',
        projectId: 'prj_1',
        issueIds: ['iss_1'],
        tokenHash: expect.not.stringContaining('pjdt_'),
      })
    )
    // Raw token material never reaches the stored row.
    const stored = repository.createDelegationToken.mock.calls[0][0] as Record<
      string,
      unknown
    >
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    for (const value of Object.values(stored)) {
      if (typeof value === 'string') expect(value).not.toBe(result.data?.token)
    }
  })

  it('scopes the token to the child execution assignment', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ assignedIssueId: 'iss_child' })
    )
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'imprun_1', issueIds: ['iss_child'] })
    )
  })

  it('lets the worker read the Run Issue and the Issues its Brief phase lists, nothing else', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ assignedIssueId: 'iss_child', briefId: 'impbrf_1' })
    )
    repository.listBriefPhaseIssueIds.mockResolvedValue([
      'iss_child',
      'iss_listed',
    ])
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(result.error).toBeNull()
    expect(repository.listBriefPhaseIssueIds).toHaveBeenCalledWith(
      'ten_1',
      'impbrf_1'
    )
    const stored = repository.createDelegationToken.mock.calls[0][0] as {
      issueIds: string[]
      readIssueIds: string[]
    }
    expect(stored.issueIds).toEqual(['iss_child'])
    expect(stored.readIssueIds.sort()).toEqual(['iss_1', 'iss_listed'])
  })

  it('rejects unknown capability grants', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { capabilities: ['unknown.capability'] }
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it.each([
    ['implementer', ['issue.update', 'goal.manage']],
    ['orchestrator', []],
  ] as const)(
    'issues a %s token with the requested authority',
    async (role, additional) => {
      repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
        id === 'agex_parent'
          ? executionRow({ id, role: 'orchestrator', parentExecutionId: null })
          : executionRow({ role })
      )
      repository.createDelegationToken.mockImplementation(async (params) => ({
        ...tokenRow(),
        ...params,
      }))

      const result = await delegationService.issueDelegationToken(
        'org_1',
        'agex_child',
        {
          createdByExecutionId: 'agex_parent',
          additionalCapabilities: [...additional],
        }
      )

      expect(result.error).toBeNull()
      expect(result.data).toMatchObject({ executionId: 'agex_child' })
      expect(repository.createDelegationToken).toHaveBeenCalledWith(
        expect.objectContaining(
          role === 'orchestrator'
            ? { scopeRole: 'orchestrator', capabilities: null }
            : {
                scopeRole: 'worker',
                capabilities: expect.arrayContaining([
                  'issue.read',
                  'issue.update',
                  'goal.manage',
                ]),
              }
        )
      )
    }
  )

  it('refuses additional authority outside the worker launcher’s grant', async () => {
    repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
      executionRow(id === 'agex_parent' ? { id, parentExecutionId: null } : {})
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        executionId: 'agex_parent',
        capabilities: ['issue.read', 'execution.delegate'],
      }),
    ])

    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {
        createdByExecutionId: 'agex_parent',
        additionalCapabilities: ['issue.update'],
      }
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('narrows nested tokens to the creator grant union', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id: 'agex_parent', parentExecutionId: null })
        : executionRow()
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        id: 'delt_parent_a',
        executionId: 'agex_parent',
        capabilities: ['projects.read', 'session.start'],
      }),
      tokenRow({
        id: 'delt_parent_b',
        executionId: 'agex_parent',
        capabilities: ['session.start', 'issue.progress.write'],
      }),
    ])
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {
        createdByExecutionId: 'agex_parent',
        capabilities: ['session.start', 'issue.progress.write'],
      }
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: ['session.start', 'issue.progress.write'],
      })
    )
  })

  it('issues a token when the parent sits on another Run (D09 lineage)', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id, runId: 'imprun_new', parentExecutionId: null })
        : executionRow({ runId: 'imprun_old' })
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([])
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error).toBeNull()
  })

  it('refuses a creator that is not the parent', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_other' ? executionRow({ id }) : executionRow()
    )
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_other' }
    )
    expect(result.error?.code).toBe('projects/execution-not-found')
  })

  it('does not combine capabilities from a grant for another issue', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent' ? executionRow({ id }) : executionRow()
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({ issueIds: ['iss_1'], capabilities: ['projects.read'] }),
      tokenRow({ issueIds: ['iss_other'], capabilities: ['session.start'] }),
    ])
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {
        createdByExecutionId: 'agex_parent',
        capabilities: ['projects.read', 'session.start'],
      }
    )
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('does not widen a nested token to another issue', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id })
        : executionRow({ assignedIssueId: 'iss_other' })
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({ issueIds: ['iss_1'] }),
    ])
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('permits a descendant only under an orchestrator grant', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id })
        : executionRow({ assignedIssueId: 'iss_child' })
    )
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: {
            id: ref,
            projectId: 'prj_1',
            parentIssueId: ref === 'iss_child' ? 'iss_1' : null,
          },
          error: null,
        }) as never
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        executionId: 'agex_parent',
        issueIds: ['iss_1'],
        scopeRole: 'orchestrator',
      }),
    ])
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({
        issueIds: ['iss_child'],
        scopeRole: 'worker',
      })
    )
  })

  it('rejects an orchestrator capability when its parent has only worker authority', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id })
        : executionRow({ role: 'orchestrator' })
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        executionId: 'agex_parent',
        scopeRole: 'worker',
        capabilities: null,
      }),
    ])
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {
        createdByExecutionId: 'agex_parent',
        capabilities: ['issue.create'],
      }
    )
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('rejects nested tokens wider than the creator grant', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id: 'agex_parent', parentExecutionId: null })
        : executionRow()
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        id: 'delt_parent',
        executionId: 'agex_parent',
        capabilities: ['projects.read'],
      }),
    ])
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {
        createdByExecutionId: 'agex_parent',
        capabilities: ['projects.read', 'session.start'],
      }
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-capability-invalid')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('clamps a null nested request to the creator grant', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id: 'agex_parent', parentExecutionId: null })
        : executionRow()
    )
    repository.listLiveDelegationTokensByExecution.mockResolvedValue([
      tokenRow({
        id: 'delt_parent',
        executionId: 'agex_parent',
        capabilities: ['projects.read', 'session.start'],
      }),
    ])
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: ['projects.read', 'session.start'],
      })
    )
    expect(eventWrite.recordDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        metadata: expect.objectContaining({ nestedNarrowed: true }),
      })
    )
  })

  it('keeps the full worker default when the creator has no live token', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({ id: 'agex_parent', parentExecutionId: null })
        : executionRow()
    )
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledWith(
      expect.objectContaining({ capabilities: null })
    )
  })

  it('refuses issuance for terminal executions', async () => {
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'completed' })
    )
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      {}
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-execution-terminal')
  })

  it('returns a clear terminal error naming the ended launcher session when the creator is terminal', async () => {
    repository.retrieveExecution.mockImplementation(async (_t, id) =>
      id === 'agex_parent'
        ? executionRow({
            id: 'agex_parent',
            parentExecutionId: null,
            role: 'orchestrator',
            status: 'cancelled',
            sessionOutcome: 'cancelled',
          })
        : executionRow()
    )
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-execution-terminal')
    expect(result.error?.message).toContain('agex_parent')
    expect(result.error?.message).toContain('cancelled')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('verifies live tokens into scoped claims', async () => {
    repository.retrieveDelegationTokenByHash.mockResolvedValue(tokenRow())
    repository.retrieveExecution.mockResolvedValue(executionRow())
    const result = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.delegation-claims',
      executionId: 'agex_child',
      parentExecutionId: 'agex_parent',
      projectId: 'prj_1',
      runId: 'imprun_1',
      issueIds: ['iss_1'],
    })
  })

  it('includes brief kind and path scope on verified claims when the execution has a Brief', async () => {
    repository.retrieveDelegationTokenByHash.mockResolvedValue(tokenRow())
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ briefId: 'impbrf_doc_1' })
    )
    repository.retrieveBrief.mockResolvedValue({
      id: 'impbrf_doc_1',
      kind: 'documentation',
      scopePaths: ['apps/api/src/modules/docs/**'],
      forbiddenPaths: ['apps/api/src/modules/docs/secret.ts'],
    })
    const result = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      briefKind: 'documentation',
      briefScopePaths: ['apps/api/src/modules/docs/**'],
      briefForbiddenPaths: ['apps/api/src/modules/docs/secret.ts'],
    })
  })

  it.each([
    ['unknown token', tokenRow({ id: 'missing' }), null],
    ['revoked token', tokenRow({ revokedAt: CREATED_AT }), 'revoked'],
    ['expired token', tokenRow({ expiresAt: 1n }), 'expired'],
  ])('rejects %s', async (_label, row, mode) => {
    repository.retrieveDelegationTokenByHash.mockResolvedValue(
      mode === null ? null : row
    )
    repository.retrieveExecution.mockResolvedValue(executionRow())
    const result = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-token-invalid')
  })

  it('rejects tokens whose execution went terminal', async () => {
    repository.retrieveDelegationTokenByHash.mockResolvedValue(tokenRow())
    repository.retrieveExecution.mockResolvedValue(
      executionRow({ status: 'failed' })
    )
    const result = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-token-invalid')
  })

  it('accepts the token of a worker that was only marked lost and reopens it', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 })
    Object.assign(prisma, {
      execution: { updateMany },
      executionRuntimeBinding: { updateMany },
    })
    repository.retrieveDelegationTokenByHash.mockResolvedValue(tokenRow())
    repository.retrieveExecution
      .mockResolvedValueOnce(
        executionRow({
          status: 'cancelled',
          terminationReason:
            'lost: No process and no heartbeat for 15 minutes.',
        })
      )
      .mockResolvedValue(executionRow())
    const result = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ executionId: 'agex_child' })
    expect(updateMany.mock.calls[0]![0].data).toMatchObject({
      status: 'running',
      finishedAt: null,
      terminationReason: null,
    })
  })

  it('revokes tokens idempotently and reports missing ones', async () => {
    repository.revokeDelegationToken
      .mockResolvedValueOnce(tokenRow({ revokedAt: CREATED_AT }))
      .mockResolvedValueOnce(null)
    const revoked = await delegationService.revokeDelegationToken(
      'org_1',
      'delt_1'
    )
    expect(revoked).toEqual({ data: { revoked: true }, error: null })
    expect(eventWrite.recordDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        subjectType: 'delegation-token',
        subjectId: 'delt_1',
        eventType: 'delegation-token.revoked',
      })
    )
    const missing = await delegationService.revokeDelegationToken(
      'org_1',
      'delt_missing'
    )
    expect(missing.data).toBeNull()
    expect(missing.error?.code).toBe('projects/delegation-token-not-found')
  })

  it('emits an audit event on issuance', async () => {
    repository.retrieveExecution.mockImplementation(async (_tenant, id) =>
      executionRow(
        id === 'agex_parent' ? { id, parentExecutionId: null } : { id }
      )
    )
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { createdByExecutionId: 'agex_parent' }
    )
    expect(result.error).toBeNull()
    expect(eventWrite.recordDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        subjectType: 'delegation-token',
        eventType: 'delegation-token.issued',
        actorType: 'execution',
        actorExecutionId: 'agex_parent',
      })
    )
  })

  it('rotates the previous token on a repeated sourceRef', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveDelegationTokenBySourceRef.mockResolvedValue(
      tokenRow({ id: 'delt_old' })
    )
    repository.revokeDelegationToken.mockResolvedValue(
      tokenRow({ id: 'delt_old', revokedAt: CREATED_AT })
    )
    repository.createDelegationToken.mockImplementation(async (params) => ({
      ...tokenRow(),
      ...params,
      id: 'delt_new',
    }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { sourceRef: 'launch:unique' }
    )
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('delt_new')
    expect(repository.revokeDelegationToken).toHaveBeenCalledWith(
      'ten_1',
      'delt_old',
      expect.any(BigInt)
    )
    expect(repository.releaseDelegationTokenSourceRef).toHaveBeenCalledWith(
      'ten_1',
      'delt_old'
    )
    expect(eventWrite.recordDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({
        eventType: 'delegation-token.rotated',
        metadata: expect.objectContaining({ rotatedTokenId: 'delt_old' }),
      })
    )
  })

  it('rejects a sourceRef owned by another execution', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveDelegationTokenBySourceRef.mockResolvedValue(
      tokenRow({ executionId: 'agex_other' })
    )
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { sourceRef: 'launch:unique' }
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/delegation-source-conflict')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('converges a lost sourceRef race onto one live token', async () => {
    repository.retrieveExecution.mockResolvedValue(executionRow())
    repository.retrieveDelegationTokenBySourceRef
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(tokenRow({ id: 'delt_winner' }))
    repository.revokeDelegationToken.mockResolvedValue(
      tokenRow({ id: 'delt_winner', revokedAt: CREATED_AT })
    )
    const raceError = Object.assign(new Error('unique'), { code: 'P2002' })
    repository.createDelegationToken
      .mockRejectedValueOnce(raceError)
      .mockImplementationOnce(async (params) => ({
        ...tokenRow(),
        ...params,
        id: 'delt_retry',
      }))
    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_child',
      { sourceRef: 'launch:race' }
    )
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('delt_retry')
    expect(repository.createDelegationToken).toHaveBeenCalledTimes(2)
    expect(repository.createDelegationToken.mock.calls[1]?.[0]).toMatchObject({
      sourceRef: 'launch:race',
    })
  })

  it('purges expired tokens for retention', async () => {
    repository.purgeExpiredDelegationTokens.mockResolvedValue(3)
    const result = await delegationService.purgeExpiredDelegationTokens(
      'org_1',
      1791825000
    )
    expect(result).toEqual({ data: { purged: 3 }, error: null })
    expect(repository.purgeExpiredDelegationTokens).toHaveBeenCalledWith(
      'ten_1',
      expect.any(BigInt)
    )
  })
})

describe('launching onto a Brief blocked by open Decisions (joinBriefAttempt & createExecution)', () => {
  const blockedBrief = {
    id: 'impbrf_blocked',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    stepId: null,
    phaseId: 'pphase_auth',
    key: '02-auth',
    kind: 'implementation',
    title: 'Implement auth timeout',
    objective: 'Add idle timeout',
    bodyMarkdown: 'Body',
    status: 'ready',
    scopePaths: [],
    forbiddenPaths: [],
    recommendedCapability: null,
    position: 1,
    size: null,
    dataLevel: null,
    parentBriefId: null,
    parentSections: [],
    currentRevision: 1,
    authorExecutionId: null,
    snapshot: null,
    issuedAt: CREATED_AT,
    closedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  }
  const openDecision = {
    id: 'impdec_open_2',
    phaseId: 'pphase_auth',
    stepId: null,
    number: 3,
    title: 'OPEN: Session TTL',
    kind: 'open-question',
    status: 'proposed',
    bodyMarkdown: 'OPEN: Default to 7 days.',
  }
  const createdExecutionRow = {
    id: 'agex_new',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    assignedIssueId: 'iss_1',
    stepId: null,
    briefId: 'impbrf_blocked',
    parentExecutionId: null,
    delegationDepth: 0,
    harnessSessionId: null,
    nativeRef: null,
    taskId: null,
    sourceRef: null,
    sessionTitle: 'Implement auth timeout',
    sessionStage: 'implementing',
    sessionNote: null,
    sessionOutcome: null,
    continuationOfExecutionId: null,
    continuationNote: null,
    briefSnapshot: null,
    briefRevisionId: null,
    role: 'implementer',
    harnessKey: null,
    harnessVersion: null,
    controllerHarnessKey: null,
    routeKey: null,
    modelKey: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    reasoningCanonical: null,
    canonicalModelKey: null,
    modelFamily: null,
    modelDeveloperOrgKey: null,
    harnessOrgKey: null,
    runtimeConfiguration: null,
    status: 'running',
    reportMarkdown: null,
    reportSummary: null,
    reportResult: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    exitCode: null,
    terminationReason: null,
    lastServerActivityAt: CREATED_AT,
    startedAt: CREATED_AT,
    finishedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Number(CREATED_AT) * 1000)
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    service.resolveRun.mockResolvedValue({
      data: runRow({ status: 'implementing', delegationMaxDepth: 2 }),
      error: null,
    })
    service.assertRunMutable.mockReturnValue(null)
    prisma.decisionReference.findMany.mockResolvedValue([])
    prisma.decision.findMany.mockResolvedValue([])
    prisma.run.findFirst.mockResolvedValue(null)
    repository.retrieveBrief.mockResolvedValue(blockedBrief)
    repository.updateBrief.mockResolvedValue(blockedBrief)
    repository.listBriefExecutions.mockResolvedValue([])
    repository.hasLiveBriefAttemptInOtherRun.mockResolvedValue(false)
    repository.hasBriefAttemptInRun.mockResolvedValue(false)
    repository.isPlanCompleted.mockResolvedValue(false)
    repository.createExecution.mockResolvedValue(createdExecutionRow)
    repository.updateExecutionSnapshot.mockResolvedValue(createdExecutionRow)
    aiCatalog.attributeExecutionRuntime.mockResolvedValue({
      harnessKey: null,
      harnessVersion: null,
      controllerHarnessKey: null,
      routeKey: null,
      modelKey: null,
      modelProviderKey: null,
      gatewayProviderKey: null,
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      reasoningCanonical: null,
      canonicalModelKey: null,
      modelFamily: null,
      modelDeveloperOrgKey: null,
      harnessOrgKey: null,
      runtimeConfiguration: null,
    })
  })

  afterEach(() => vi.useRealTimers())

  it('refuses joinBriefAttempt on a blocked Brief without allowOpenDecisions and names the Decision and default', async () => {
    prisma.decision.findMany.mockResolvedValue([openDecision])

    const res = await executionService.joinBriefAttempt(
      'org_1',
      'impbrf_blocked',
      {}
    )

    expect(res.data).toBeNull()
    expect(res.error?.code).toBe('projects/brief-blocked-by-decision')
    expect(res.error?.httpStatus).toBe(409)
    expect(res.error?.message).toContain('02-auth')
    expect(res.error?.message).toContain('#0003 (impdec_open_2)')
    expect(res.error?.message).toContain('Default to 7 days.')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('allows joinBriefAttempt on a blocked Brief with allowOpenDecisions: true', async () => {
    prisma.decision.findMany.mockResolvedValue([openDecision])

    const res = await executionService.joinBriefAttempt(
      'org_1',
      'impbrf_blocked',
      { allowOpenDecisions: true }
    )

    expect(res.error).toBeNull()
    expect(res.data?.created).toBe(true)
    expect(repository.createExecution).toHaveBeenCalledTimes(1)
  })

  it('allows joinBriefAttempt without the flag once the Decision is accepted, and lets an already-bound worker rejoin', async () => {
    prisma.decision.findMany.mockResolvedValue([
      { ...openDecision, status: 'accepted' },
    ])

    const res = await executionService.joinBriefAttempt(
      'org_1',
      'impbrf_blocked',
      {}
    )

    expect(res.error).toBeNull()
    expect(res.data?.created).toBe(true)

    // Worker already bound to the Brief (e.g. via delegate.start override) can rejoin even while Decision is open.
    repository.retrieveExecution.mockResolvedValueOnce(createdExecutionRow)
    repository.listBriefExecutions.mockResolvedValueOnce([createdExecutionRow])
    prisma.decision.findMany.mockResolvedValue([openDecision])

    const rejoin = await executionService.joinBriefAttempt(
      'org_1',
      'impbrf_blocked',
      { sessionId: 'agex_new' }
    )
    expect(rejoin.error).toBeNull()
    expect(rejoin.data?.created).toBe(false)
  })

  it('records an outside PR as review evidence and rejects a conflicting replay without another write', async () => {
    vi.mocked(resolveIssue).mockResolvedValue({
      id: 'iss_1',
      projectId: 'prj_1',
    } as Awaited<ReturnType<typeof resolveIssue>>)
    prisma.decision.findMany.mockResolvedValue([])
    repository.retrieveExecutionBySourceRef.mockResolvedValue(null)
    const reportCreate = vi.fn()
    let saved: Record<string, unknown> | null = null
    repository.createExecution.mockImplementationOnce(async (params) => {
      await params.afterCreate({
        brief: { findFirst: async () => ({ id: 'impbrf_blocked' }) },
        executionReport: { create: reportCreate },
      })
      saved = { ...createdExecutionRow, ...params, accepted: false }
      return saved
    })
    const input = {
      harness: 'codex-cloud' as const,
      model: 'Exact reported model',
      briefId: 'impbrf_blocked',
      issueId: 'iss_1',
      pullRequestUrl: 'https://github.com/Org/Repo/pull/123?query=ignored',
      reportMarkdown: 'Details provided by the worker.',
    }
    const auth = {
      recordedByUserId: 'user_a',
      canReadIssue: vi.fn(async () => true),
    }
    const result = await executionService.recordExternalExecution(
      'org_1',
      'imprun_1',
      input,
      auth
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      status: 'completed',
      accepted: false,
      harnessSessionId: null,
      reportResult: 'partial',
      externalWork: {
        pullRequestUrl: 'https://github.com/org/repo/pull/123',
        model: input.model,
      },
    })
    expect(reportCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'final',
        result: 'partial',
        bodyMarkdown: input.reportMarkdown,
      }),
    })
    repository.retrieveExecutionBySourceRef.mockResolvedValue(saved)
    repository.findExternalExecutionReport.mockResolvedValue({
      bodyMarkdown: input.reportMarkdown,
    })
    expect(
      (
        await executionService.recordExternalExecution(
          'org_1',
          'imprun_1',
          input,
          auth
        )
      ).error
    ).toBeNull()
    expect(
      (
        await executionService.recordExternalExecution(
          'org_1',
          'imprun_1',
          {
            ...input,
            reportMarkdown: 'Changed report',
          },
          auth
        )
      ).error?.code
    ).toBe('projects/execution-source-conflict')
    expect(repository.createExecution).toHaveBeenCalledTimes(1)
    expect(reportCreate).toHaveBeenCalledTimes(1)
  })

  it('refuses to record evidence about an unreadable Issue', async () => {
    const result = await executionService.recordExternalExecution(
      'org_1',
      'imprun_1',
      {
        harness: 'claude-duet',
        model: 'Model',
        issueId: 'hidden',
        pullRequestUrl: 'https://github.com/org/repo/pull/123',
        reportMarkdown: 'Report',
      },
      { recordedByUserId: 'user_a', canReadIssue: vi.fn(async () => false) }
    )
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(repository.createExecution).not.toHaveBeenCalled()
  })

  it('refuses to launch a held Brief, even with allowOpenDecisions', async () => {
    prisma.decision.findMany.mockResolvedValue([])
    prisma.runStep.findFirst.mockResolvedValue({ id: 'impstp_held' })

    const refused = await executionService.createExecution(
      'org_1',
      'imprun_1',
      {
        role: 'implementer',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      }
    )

    expect(refused.error?.code).toBe('projects/brief-held')
    expect(refused.error?.message).toContain('on hold')
    expect(repository.createExecution).not.toHaveBeenCalled()

    // A report that records work already done is not a launch.
    const recorded = await executionService.createExecution(
      'org_1',
      'imprun_1',
      { role: 'implementer', briefId: 'impbrf_blocked' },
      { recordsPastWork: true }
    )
    expect(recorded.error).toBeNull()
    prisma.runStep.findFirst.mockReset()
  })

  it('enforces open Decision blockers on createExecution with briefId (refused without flag, allowed with flag or after accept)', async () => {
    prisma.decision.findMany.mockResolvedValue([openDecision])

    const refused = await executionService.createExecution(
      'org_1',
      'imprun_1',
      {
        role: 'implementer',
        briefId: 'impbrf_blocked',
      }
    )
    expect(refused.data).toBeNull()
    expect(refused.error?.code).toBe('projects/brief-blocked-by-decision')
    expect(refused.error?.message).toContain('#0003 (impdec_open_2)')
    expect(refused.error?.message).toContain('Default to 7 days.')
    expect(repository.createExecution).not.toHaveBeenCalled()

    prisma.decision.findMany.mockResolvedValue([openDecision])
    const overridden = await executionService.createExecution(
      'org_1',
      'imprun_1',
      {
        role: 'implementer',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      }
    )
    expect(overridden.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledTimes(1)

    prisma.decision.findMany.mockResolvedValue([
      { ...openDecision, status: 'accepted' },
    ])
    const accepted = await executionService.createExecution(
      'org_1',
      'imprun_1',
      {
        role: 'implementer',
        briefId: 'impbrf_blocked',
      }
    )
    expect(accepted.error).toBeNull()
    expect(repository.createExecution).toHaveBeenCalledTimes(2)
  })
})
