import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'

import { withConformingOutput } from './tool-output.js'

function capture() {
  const registerTool = vi.fn()
  const server = withConformingOutput({ registerTool } as unknown as McpServer)
  return { server, registerTool }
}

describe('withConformingOutput', () => {
  const outputSchema = z.object({ issue: z.object({ id: z.string() }) })

  it('drops fields the advertised schema does not declare', async () => {
    const { server, registerTool } = capture()
    server.registerTool('issue.create', { outputSchema }, async () => ({
      content: [],
      structuredContent: { issue: { id: 'i1', extra: 1 }, lints: [] },
    }))
    const handler = registerTool.mock.calls[0]![2] as () => Promise<unknown>
    expect(await handler()).toEqual({
      content: [],
      structuredContent: { issue: { id: 'i1' } },
    })
  })

  it('leaves existing errors untouched', async () => {
    const { server, registerTool } = capture()
    const error = {
      content: [],
      isError: true,
      structuredContent: { error: { code: 'x' } },
    }
    server.registerTool('a', { outputSchema }, async () => error)
    const handler = registerTool.mock.calls[0]![2] as () => Promise<unknown>
    expect(await handler()).toBe(error)
  })

  it('does not expose an invalid response or its textual content', async () => {
    const { server, registerTool } = capture()
    server.registerTool(
      'development_policy.get',
      { outputSchema },
      async () => ({
        content: [{ type: 'text', text: 'transcript and archive settings' }],
        structuredContent: { issue: { id: 42 }, archive: 'secret' },
      })
    )
    const handler = registerTool.mock.calls[0]![2] as () => Promise<unknown>
    const result = await handler()
    expect(JSON.stringify(result)).not.toMatch(/transcript|archive|secret/)
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: 'projects/invalid-tool-output' } },
    })
  })

  it('names the failing field paths, never the values, and logs them', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { server, registerTool } = capture()
    server.registerTool(
      'context.execution',
      {
        outputSchema: z.object({
          context: z.object({
            issue: z.object({ id: z.string() }),
            run: z.object({ id: z.string() }),
          }),
        }),
      },
      async () => ({
        content: [],
        structuredContent: {
          context: { issue: null, run: { id: 987654 } },
        },
      })
    )
    const handler = registerTool.mock.calls[0]![2] as () => Promise<unknown>
    const result = JSON.stringify(await handler())
    expect(result).toContain('projects/invalid-tool-output')
    expect(result).toContain('context.issue')
    expect(result).toContain('context.run.id')
    expect(result).not.toContain('987654')
    expect(log).toHaveBeenCalledOnce()
    const logged = String(log.mock.calls[0]![0])
    expect(logged).toContain('context.execution')
    expect(logged).toContain('context.issue')
    expect(logged).not.toContain('987654')
    log.mockRestore()
  })
})
