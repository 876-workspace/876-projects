import type { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { config, createClient } from './handlers.test-fixtures'
import { withToolAuthorization } from './tool-authorization'
import type { ToolResult } from './format'

describe('tracking response recovery', () => {
  it('preserves a successful read and repeats the missing-compliance instruction when guidance is unavailable', async () => {
    const { client } = createClient()
    const resolve = vi
      .spyOn(client.delivery.executions, 'retrieve')
      .mockRejectedValue(new Error('offline'))
    let invoke!: (input: unknown) => Promise<ToolResult>
    const server = {
      registerTool(
        _name: string,
        _definition: unknown,
        handler: typeof invoke
      ) {
        invoke = handler
      },
    }
    const wrapped = withToolAuthorization(
      server as unknown as McpServer,
      client,
      {
        ...config,
        principal: {
          role: 'worker',
          grant: {
            executionId: 'exec_own',
            runId: 'run_own',
            issueIds: ['iss_123'],
          },
          capabilities: null,
          expiresAt: 2_000_000_000,
        },
      }
    )
    const body = { issue: { id: 'iss_123' } }
    wrapped.registerTool('issue_get', {}, async () => ({
      content: [{ type: 'text', text: 'Issue found' }],
      structuredContent: body,
    }))
    for (let n = 0; n < 2; n++) {
      const result = await invoke({ issue: 'iss_123' })
      expect(result.isError).not.toBe(true)
      expect(result.structuredContent).toEqual(body)
      expect(result.content[0]).toEqual({ type: 'text', text: 'Issue found' })
      expect(JSON.stringify(result)).toContain('GUIDANCE_NOT_RESOLVED')
      expect(JSON.stringify(result)).toContain('adapter observation')
      expect(JSON.stringify(result)).toContain('observed out-of-band')
    }
    expect(resolve).toHaveBeenCalledTimes(2)
  })
})
