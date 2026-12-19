import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config.js'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'

const principal: NonNullable<Config['principal']> = {
  role: 'worker',
  grant: { executionId: 'exec_own', runId: 'run_own', issueIds: ['iss_123'] },
  capabilities: null,
  expiresAt: 2_000_000_000,
}

afterEach(() => vi.useRealTimers())

async function connected(overrides: Partial<Config>) {
  const { client: operator } = createClient()
  const { registry } = buildProjectsMcpServerWithRegistry(
    { ...config, principal: { ...principal }, ...overrides },
    operator
  )
  vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
    data: { status: 'running' },
    error: null,
  } as never)
  return { operator, registry, close: async () => undefined }
}

describe('registered tool authority', () => {
  it('allows a scoped child to ask for access even when the requested capability is missing', async () => {
    const { operator, registry, close } = await connected({
      principal: { ...principal, capabilities: [] },
    })
    const requestAccess = vi
      .spyOn(operator.delivery.delegation, 'requestAccess')
      .mockResolvedValue({
        data: { id: 'request', status: 'pending' },
        error: null,
      })
    try {
      const result = await callOperation(registry, 'access_request.create', {
        issueId: 'PROJ-1',
        capability: 'issue.read',
        reason: 'Need context',
      })
      expect(result.isError).not.toBe(true)
      expect(requestAccess).toHaveBeenCalledWith('org_test_123', 'exec_own', {
        issueId: 'PROJ-1',
        capability: 'issue.read',
        reason: 'Need context',
      })
    } finally {
      await close()
    }
  })
  it('accepts a request for a Run capability while retaining the issue context', async () => {
    const { operator, registry, close } = await connected({
      principal: { ...principal, capabilities: [] },
    })
    const requestAccess = vi
      .spyOn(operator.delivery.delegation, 'requestAccess')
      .mockResolvedValue({
        data: { id: 'request', status: 'pending' },
        error: null,
      })
    try {
      const result = await callOperation(registry, 'access_request.create', {
        issueId: 'PROJ-1',
        capability: 'run.read',
        reason: 'Need Run context',
      })
      expect(result.isError).not.toBe(true)
      expect(requestAccess).toHaveBeenCalledWith('org_test_123', 'exec_own', {
        issueId: 'PROJ-1',
        capability: 'run.read',
        reason: 'Need Run context',
      })
    } finally {
      await close()
    }
  })
  it('rejects an expired credential when requesting access', async () => {
    const { operator, registry, close } = await connected({
      principal: { ...principal, capabilities: [] },
    })
    const requestAccess = vi.spyOn(
      operator.delivery.delegation,
      'requestAccess'
    )
    vi.spyOn(Date, 'now').mockReturnValue(principal.expiresAt * 1000)
    try {
      const result = await callOperation(registry, 'access_request.create', {
        issueId: 'PROJ-1',
        capability: 'issue.read',
        reason: 'Need context',
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/credential-expired')
      expect(requestAccess).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
      await close()
    }
  })
  it('denies full-surface tools without a delegated policy', async () => {
    const { operator, registry, close } = await connected({})
    const create = vi.spyOn(operator.projects, 'update')
    try {
      const result = await callOperation(registry, 'project.update', {
        project: 'PROJ',
        description: 'privileged',
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
      expect(create).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('enforces capability subsets on reads before accessing the API', async () => {
    const { operator, registry, close } = await connected({
      principal: { ...principal, capabilities: ['execution.self.read'] },
    })
    const retrieve = vi.spyOn(operator.issues, 'retrieve')
    try {
      const result = await callOperation(registry, 'issue.get', {
        issue: 'iss_123',
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('outside the delegated subset')
      expect(JSON.stringify(result)).toContain('missingScope')
      expect(JSON.stringify(result)).toContain('currentScope')
      expect(JSON.stringify(result)).toContain('access_request')
      expect(retrieve).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('rejects tokens at the exact expiry boundary', async () => {
    const { operator, registry, close } = await connected({})
    vi.spyOn(Date, 'now').mockReturnValue(principal.expiresAt * 1000)
    const retrieve = vi.spyOn(operator.issues, 'retrieve')
    try {
      const result = await callOperation(registry, 'issue.get', {
        issue: 'iss_123',
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/credential-expired')
      expect(retrieve).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
      await close()
    }
  })

  it('adds actionable scope context to handler-level forbidden errors', async () => {
    const { operator, registry, close } = await connected({})
    vi.spyOn(operator.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Denied by service' },
    })
    try {
      const result = await callOperation(registry, 'issue.get', {
        issue: 'iss_123',
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('missingScope')
      expect(JSON.stringify(result)).toContain('iss_123')
      expect(JSON.stringify(result)).toContain('access_request')
    } finally {
      await close()
    }
  })

  it('revalidates credentials and blocks the next call after revocation', async () => {
    const { operator, registry, close } = await connected({
      delegationToken: 'pjdt_worker',
    })
    const verify = vi
      .spyOn(operator.delivery.delegation, 'verify')
      .mockResolvedValueOnce({
        data: {
          object: 'projects.delegation-claims',
          executionId: 'exec_own',
          parentExecutionId: null,
          projectId: 'prj_own',
          runId: 'run_own',
          issueIds: ['iss_123'],
          capabilities: ['issue.read'],
          expiresAt: principal.expiresAt,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/delegation-token-invalid',
          message: 'Revoked',
        },
      })
    const retrieve = vi
      .spyOn(operator.issues, 'retrieve')
      .mockResolvedValue({ data: mockIssue, error: null })
    try {
      expect(
        (
          await callOperation(registry, 'issue.get', {
            issue: 'iss_123',
            includeComments: false,
          })
        ).isError
      ).toBeFalsy()
      const revoked = await callOperation(registry, 'issue.get', {
        issue: 'iss_123',
      })
      expect(revoked.isError).toBe(true)
      expect(JSON.stringify(revoked)).toContain('auth/credential-rejected')
      expect(verify).toHaveBeenCalledTimes(2)
      expect(retrieve).toHaveBeenCalledTimes(1)
    } finally {
      await close()
    }
  })

  it('exposes initiative and issue writes to a worker credential that holds the grants, not to plain workers', async () => {
    const granted = await connected({
      principal: {
        ...principal,
        capabilities: [
          'session.start',
          'goal.manage',
          'issue.update',
          'issue.transition',
          'issue.create',
        ],
      },
    })
    const { toolPolicyDenial } = await import('./tool-authorization.js')
    const grantedConfig = {
      ...config,
      principal: {
        ...principal,
        capabilities: ['goal.manage', 'issue.update', 'issue.transition'],
      },
    } as Config
    expect(toolPolicyDenial(grantedConfig, 'initiative.update')).toBeNull()
    expect(toolPolicyDenial(grantedConfig, 'issue.update')).toBeNull()
    expect(
      toolPolicyDenial({ ...config, principal } as Config, 'initiative.update')
    ).not.toBeNull()
    await granted.close()
  })
})

describe('docs.write authority for workers', () => {
  const worker = (
    overrides: Partial<NonNullable<Config['principal']>>
  ): Config =>
    ({
      ...config,
      principal: {
        ...principal,
        grant: { ...principal.grant, projectId: 'prj_1' },
        ...overrides,
      },
    }) as Config

  it('allows an implementation worker holding the default worker capabilities', async () => {
    const { policyPreview } = await import('./tool-authorization.js')
    const { workerDocsWriteCapability } = await import('./authorization.js')
    const implementation = worker({
      briefKind: 'implementation',
      capabilities: null,
    })
    expect(workerDocsWriteCapability(implementation)).toBe(
      'documentation.propose'
    )
    expect(policyPreview('docs.write', implementation).allowed).toBe(true)
  })

  it('allows an implementation worker with an explicit propose grant', async () => {
    const { policyPreview } = await import('./tool-authorization.js')
    expect(
      policyPreview(
        'docs.write',
        worker({
          briefKind: 'implementation',
          capabilities: ['documentation.propose'],
        })
      ).allowed
    ).toBe(true)
  })

  it('refuses a worker whose launcher removed documentation.propose', async () => {
    const { policyPreview } = await import('./tool-authorization.js')
    const { workerDocsWriteCapability } = await import('./authorization.js')
    const stripped = worker({
      briefKind: 'implementation',
      capabilities: ['issue.read'],
    })
    expect(workerDocsWriteCapability(stripped)).toBeNull()
    expect(policyPreview('docs.write', stripped).allowed).toBe(false)
  })

  it('keeps documentation.manage for a worker that holds only manage', async () => {
    const { workerDocsWriteCapability } = await import('./authorization.js')
    expect(
      workerDocsWriteCapability(
        worker({
          briefKind: 'implementation',
          capabilities: ['documentation.manage'],
        })
      )
    ).toBe('documentation.manage')
  })

  it('lets a worker that proposes docs annotate errors as drafts, and not one without it', async () => {
    const { policyPreview } = await import('./tool-authorization.js')
    expect(
      policyPreview(
        'docs.annotate_error',
        worker({ briefKind: 'implementation', capabilities: null })
      ).allowed
    ).toBe(true)
    expect(
      policyPreview(
        'docs.annotate_error',
        worker({ briefKind: 'implementation', capabilities: ['issue.read'] })
      ).allowed
    ).toBe(false)
  })

  it('leaves orchestrators on documentation.manage', async () => {
    const { policyPreview } = await import('./tool-authorization.js')
    const { workerDocsWriteCapability } = await import('./authorization.js')
    const orchestrator = {
      ...config,
      principal: { ...principal, role: 'orchestrator', capabilities: null },
    } as Config
    expect(workerDocsWriteCapability(orchestrator)).toBeNull()
    expect(policyPreview('docs.write', orchestrator).allowed).toBe(true)
    const withoutManage = {
      ...config,
      principal: {
        ...principal,
        role: 'orchestrator',
        capabilities: ['documentation.propose'],
      },
    } as Config
    expect(policyPreview('docs.write', withoutManage).allowed).toBe(false)
  })
})
