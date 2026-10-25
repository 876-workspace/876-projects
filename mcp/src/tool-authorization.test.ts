import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config.js'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'

const principal: NonNullable<Config['principal']> = {
  role: 'worker',
  grant: { executionId: 'exec_own', runId: 'run_own', issueIds: ['iss_123'] },
  capabilities: null,
  expiresAt: 2_000_000_000,
}

afterEach(() => vi.useRealTimers())

async function connected(overrides: Partial<Config>) {
  const { client: operator } = createClient()
  const server = buildProjectsMcpServer(
    { ...config, profile: 'full', principal: { ...principal }, ...overrides },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'authorization-test', version: '1' })
  await client.connect(clientTransport)
  return {
    operator,
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

describe('registered tool authority', () => {
  it('denies full-surface tools without a delegated policy', async () => {
    const { operator, client, close } = await connected({})
    const create = vi.spyOn(operator.labels, 'create')
    try {
      const result = await client.callTool({
        name: 'label_create',
        arguments: { name: 'privileged' },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
      expect(create).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('enforces capability subsets on reads before accessing the API', async () => {
    const { operator, client, close } = await connected({
      principal: { ...principal, capabilities: ['execution.self.read'] },
    })
    const retrieve = vi.spyOn(operator.issues, 'retrieve')
    try {
      const result = await client.callTool({
        name: 'issue_get',
        arguments: { issue: 'iss_123' },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('outside the delegated subset')
      expect(retrieve).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('rejects tokens at the exact expiry boundary', async () => {
    const { operator, client, close } = await connected({})
    vi.spyOn(Date, 'now').mockReturnValue(principal.expiresAt * 1000)
    const retrieve = vi.spyOn(operator.issues, 'retrieve')
    try {
      const result = await client.callTool({
        name: 'issue_get',
        arguments: { issue: 'iss_123' },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('auth/credential-expired')
      expect(retrieve).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
      await close()
    }
  })

  it('revalidates credentials and blocks the next call after revocation', async () => {
    const { operator, client, close } = await connected({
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
          await client.callTool({
            name: 'issue_get',
            arguments: { issue: 'iss_123', includeComments: false },
          })
        ).isError
      ).toBeFalsy()
      const revoked = await client.callTool({
        name: 'issue_get',
        arguments: { issue: 'iss_123' },
      })
      expect(revoked.isError).toBe(true)
      expect(JSON.stringify(revoked)).toContain('auth/credential-rejected')
      expect(verify).toHaveBeenCalledTimes(2)
      expect(retrieve).toHaveBeenCalledTimes(1)
    } finally {
      await close()
    }
  })
})
