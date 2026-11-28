import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import { registerDelegationAccessTools } from './delegation-access-tools.js'
import { config, createClient } from './handlers.test-fixtures.js'

type ToolHandler = (args: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: Record<string, unknown>
}>

function registerTools() {
  const { client } = createClient()
  const handlers = new Map<string, ToolHandler>()
  const server = {
    registerTool: vi.fn(
      (name: string, _definition: unknown, handler: ToolHandler) => {
        handlers.set(name, handler)
      }
    ),
  } as unknown as McpServer
  registerDelegationAccessTools(server, client, {
    ...config,
    principal: {
      role: 'orchestrator',
      grant: { executionId: 'agex_parent' },
      capabilities: null,
      expiresAt: 9999999999,
    },
  })
  return { client, handlers }
}

describe('delegation access tools', () => {
  it('returns expired access requests from access_request.get', async () => {
    const { client, handlers } = registerTools()
    vi.spyOn(client.delivery.delegation, 'getAccessRequest').mockResolvedValue({
      data: {
        id: 'dlar_1',
        executionId: 'agex_child',
        parentExecutionId: 'agex_parent',
        issueId: 'iss_1',
        capability: 'issue.read',
        access: 'read',
        reason: 'Needed context',
        status: 'expired',
        decisionReason: null,
        createdAt: 1700000000,
        decidedAt: 1700000500,
      },
      error: null,
    })

    const result = await handlers.get('access_request.get')!({
      requestId: 'dlar_1',
    })

    expect(result.isError).toBeFalsy()
    expect(result.structuredContent).toEqual({
      request: expect.objectContaining({
        id: 'dlar_1',
        status: 'expired',
        decidedAt: 1700000500,
      }),
    })
  })

  it('surfaces the server error when access_request.grant decides a request from an ended worker', async () => {
    const { client, handlers } = registerTools()
    const decide = vi
      .spyOn(client.delivery.delegation, 'decideAccessRequest')
      .mockResolvedValue({
        data: null,
        error: {
          code: 'projects/invalid-request',
          message:
            'Access request is no longer pending or its credential is unavailable.',
          status: 400,
        },
      })

    const result = await handlers.get('access_request.grant')!({
      requestId: 'dlar_1',
      approve: true,
    })

    expect(decide).toHaveBeenCalledWith(config.organizationId, 'dlar_1', {
      parentExecutionId: 'agex_parent',
      approve: true,
      reason: undefined,
    })
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({
      error: expect.objectContaining({
        code: 'projects/invalid-request',
      }),
    })
  })
})
