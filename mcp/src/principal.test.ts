import { beforeEach, describe, expect, it, vi } from 'vitest'

import { config, createClient } from './handlers.test-fixtures.js'
import {
  DELEGATION_TOKEN_ENV,
  DelegationError,
  resolveDelegationPrincipal,
} from './principal.js'

const { client } = createClient()

describe('resolveDelegationPrincipal', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('returns null when no delegation token is configured', async () => {
    const verify = vi.spyOn(client.delivery.delegation, 'verify')
    const principal = await resolveDelegationPrincipal(client, config, {})
    expect(principal).toBeNull()
    expect(verify).not.toHaveBeenCalled()
  })

  it('derives the worker grant from verified claims', async () => {
    vi.spyOn(client.delivery.delegation, 'verify').mockResolvedValue({
      data: {
        object: 'projects.delegation-claims',
        executionId: 'exec_own',
        parentExecutionId: 'exec_parent',
        projectId: 'prj_own',
        runId: 'run_own',
        issueIds: ['iss_1'],
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
      error: null,
    })
    const principal = await resolveDelegationPrincipal(client, config, {
      [DELEGATION_TOKEN_ENV]: 'pjdt_raw',
    })
    expect(principal).toEqual({
      role: 'worker',
      grant: {
        projectId: 'prj_own',
        runId: 'run_own',
        issueIds: ['iss_1'],
        executionId: 'exec_own',
      },
      capabilities: null,
      expiresAt: expect.any(Number),
    })
  })

  it('fails loudly when the token is rejected', async () => {
    vi.spyOn(client.delivery.delegation, 'verify').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/delegation-token-invalid',
        message: 'The delegation token is invalid, expired, or revoked.',
      },
    })
    await expect(
      resolveDelegationPrincipal(client, config, {
        [DELEGATION_TOKEN_ENV]: 'pjdt_bad',
      })
    ).rejects.toBeInstanceOf(DelegationError)
  })

  it('derives orchestrator authority only from versioned verified claims', async () => {
    const verify = vi.spyOn(client.delivery.delegation, 'verify')
    const claims = {
      object: 'projects.delegation-claims' as const,
      executionId: 'exec_own',
      parentExecutionId: 'exec_parent',
      projectId: 'prj_own',
      runId: 'run_own',
      issueIds: ['iss_1'],
      capabilities: null,
      expiresAt: 9999999999,
      scopeRole: 'orchestrator' as const,
    }
    verify.mockResolvedValue({
      data: { ...claims, scopeVersion: 2 },
      error: null,
    })
    expect(
      (
        await resolveDelegationPrincipal(client, config, {
          [DELEGATION_TOKEN_ENV]: 'pjdt_raw',
        })
      )?.role
    ).toBe('orchestrator')
    verify.mockResolvedValue({
      data: { ...claims, scopeVersion: 1 },
      error: null,
    })
    expect(
      (
        await resolveDelegationPrincipal(client, config, {
          [DELEGATION_TOKEN_ENV]: 'pjdt_raw',
        })
      )?.role
    ).toBe('worker')
  })
})
