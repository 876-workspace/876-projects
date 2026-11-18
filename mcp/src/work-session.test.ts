import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import {
  guidanceSessionKey,
  nativeWorkSessionKey,
  requestClientInfo,
  withWorkSession,
} from './work-session.js'

afterEach(() => vi.unstubAllEnvs())

function clearNativeEnvironment() {
  for (const key of [
    'CODEX_THREAD_ID',
    'CODEX_SESSION_ID',
    'CLAUDE_SESSION_ID',
    'CLAUDE_CODE_SESSION_ID',
    'MUSE_SESSION_ID',
  ])
    vi.stubEnv(key, undefined)
}

describe('native work session identity', () => {
  it.each(['legacy', 'modern'] as const)(
    'reads host metadata through the %s SDK request context',
    async (mode) => {
      clearNativeEnvironment()
      const server = new McpServer({ name: 'identity-test', version: '1' })
      server.registerTool('identity', { inputSchema: z.object({}) }, (_, ctx) =>
        withWorkSession(ctx, async () => ({
          content: [
            { type: 'text', text: nativeWorkSessionKey() ?? 'unbound' },
          ],
        }))
      )
      const handler = createMcpHandler(() => server)
      const clientTransport = new StreamableHTTPClientTransport(
        new URL('http://identity.test/mcp'),
        {
          fetch: (url, init) => handler.fetch(new Request(url, init)),
        }
      )
      const client = new Client(
        { name: 'codex-test', version: '1' },
        {
          versionNegotiation: {
            mode: mode === 'legacy' ? 'legacy' : { pin: '2026-07-28' },
          },
        }
      )
      try {
        await client.connect(clientTransport)
        const result = await client.callTool({
          name: 'identity',
          arguments: {},
          _meta: { threadId: 'host-thread' },
        })
        expect(result.content).toEqual([{ type: 'text', text: 'host-thread' }])
      } finally {
        await client.close()
        await server.close()
      }
    }
  )

  it('binds request metadata on shared Codex hosts without thread env', () => {
    clearNativeEnvironment()
    const identity = withWorkSession(
      { mcpReq: { _meta: { threadId: 'native-thread' } } },
      () => [nativeWorkSessionKey(), guidanceSessionKey()],
      'org_1'
    )
    expect(identity).toEqual(['native-thread', 'org_1:native-thread'])
    expect(nativeWorkSessionKey()).toBeNull()
  })

  it('isolates overlapping requests and overrides stale process identity', async () => {
    vi.stubEnv('CODEX_THREAD_ID', 'stale-thread')
    const identities = await Promise.all(
      ['thread-a', 'thread-b'].map((threadId) =>
        withWorkSession({ mcpReq: { _meta: { threadId } } }, async () => {
          await Promise.resolve()
          return nativeWorkSessionKey()
        })
      )
    )
    expect(identities).toEqual(['thread-a', 'thread-b'])
    expect(nativeWorkSessionKey()).toBe('stale-thread')
  })

  it.each([
    undefined,
    { sessionId: 'shared-transport' },
    { threadId: 'tool-argument' },
    { mcpReq: { _meta: { threadId: 42 } } },
    { mcpReq: { _meta: { threadId: '  ' } } },
  ])('does not infer native identity from invalid context %j', (extra) => {
    clearNativeEnvironment()
    expect(withWorkSession(extra, nativeWorkSessionKey)).toBeNull()
  })

  it('preserves dedicated harness environment identity', () => {
    clearNativeEnvironment()
    vi.stubEnv('CLAUDE_SESSION_ID', 'claude-native')
    expect(withWorkSession(undefined, nativeWorkSessionKey)).toBe(
      'claude-native'
    )
  })

  it('binds the session id Claude Code exports to its MCP servers', () => {
    clearNativeEnvironment()
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'claude-code-native')
    expect(withWorkSession(undefined, nativeWorkSessionKey)).toBe(
      'claude-code-native'
    )
  })

  it('extracts per-request clientInfo from 2026-07-28 MCP transport envelopes', () => {
    clearNativeEnvironment()
    const info = withWorkSession(
      {
        mcpReq: {
          envelope: {
            'io.modelcontextprotocol/clientInfo': {
              name: 'claude-code',
              version: '2.1.4',
            },
          },
        },
      },
      requestClientInfo
    )
    expect(info).toEqual({ name: 'claude-code', version: '2.1.4' })
    expect(requestClientInfo()).toBeUndefined()
  })
})
