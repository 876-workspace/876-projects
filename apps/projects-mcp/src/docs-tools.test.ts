import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { registerDocsTools } from './docs-tools'
import { config, createClient } from './handlers.test-fixtures'

async function connectedWorker() {
  const { client: operator } = createClient()
  const server = new McpServer({ name: 'docs-test', version: '1' })
  registerDocsTools(server, operator, {
    ...config,
    profile: 'worker',
    principal: {
      role: 'worker',
      grant: { projectId: 'prj_1', runId: 'run_1', executionId: 'exec_1' },
      capabilities: null,
      expiresAt: 9_999_999_999,
    },
  })
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  return { client, server, operator }
}

describe('Docs worker mutations', () => {
  it('rejects a claimed human waiver before calling the API', async () => {
    const { client, server, operator } = await connectedWorker()
    const apply = vi.spyOn(operator.docs, 'apply')
    try {
      const result = await client.callTool({
        name: 'docs_apply',
        arguments: {
          projectId: 'prj_1',
          operation: 'waive',
          runId: 'run_1',
          obligationId: 'obl_1',
          reason: 'Claimed approval.',
          grantedBy: { kind: 'user', id: 'usr_1' },
        },
      })
      expect(result.isError).toBe(true)
      expect(apply).not.toHaveBeenCalled()
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('forwards an assigned worker blocker with its execution provenance', async () => {
    const { client, server, operator } = await connectedWorker()
    const apply = vi.spyOn(operator.docs, 'apply').mockResolvedValue({
      data: {
        object: 'projects.docs-apply',
        operation: 'blocked',
        obligationId: 'obl_1',
        debtIssueId: 'iss_debt',
        state: 'blocked',
      },
      error: null,
    })
    const input = {
      operation: 'blocked',
      runId: 'run_1',
      obligationId: 'obl_1',
      actor: { kind: 'execution', id: 'exec_1' },
      blockReason: 'source-uncertain',
    }
    try {
      const result = await client.callTool({
        name: 'docs_apply',
        arguments: { projectId: 'prj_1', ...input },
      })
      expect(result.isError).toBeFalsy()
      expect(apply).toHaveBeenCalledWith(config.organizationId, 'prj_1', input)
    } finally {
      await client.close()
      await server.close()
    }
  })
})
