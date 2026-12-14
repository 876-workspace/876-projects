import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'
import { McpServer } from '@modelcontextprotocol/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createProjectsMcpHttpHandler,
  type RemoteMcpProvider,
  type VerifiedMcpCaller,
} from './http.js'

const resource = 'https://projects.example.test/mcp'
const issuer = 'https://identity.example.test'
const now = 1800000000000
const read: VerifiedMcpCaller = {
  subject: 'person',
  organizationId: 'workspace',
  issuer,
  audience: resource,
  expiresAt: now / 1000 + 60,
  scopes: ['projects:read'],
}
const verify = vi.fn<RemoteMcpProvider['verifyBearer']>()
const allowTool = vi.fn<RemoteMcpProvider['allowTool']>()
const create = vi.fn<RemoteMcpProvider['createServer']>()

function build(caller: VerifiedMcpCaller = read) {
  verify.mockResolvedValue(caller)
  return createProjectsMcpHttpHandler({
    resourceUrl: resource,
    issuerUrl: issuer,
    now: () => now,
    provider: { verifyBearer: verify, allowTool, createServer: create },
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  allowTool.mockReturnValue(true)
  create.mockImplementation((caller) => {
    const server = new McpServer({ name: 'scope-test', version: '1' })
    for (const name of ['projects_read', 'projects_write']) {
      server.registerTool(name, {}, async () => ({
        content: [{ type: 'text', text: caller.organizationId }],
      }))
    }
    return server
  })
})

function rpc(method: string, params?: unknown, token = 'stub_token') {
  return new Request(resource, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      ...(params ? { params } : {}),
    }),
  })
}

describe('Projects MCP protected HTTP', () => {
  it('issues a real bearer 401 and serves identical protected resource metadata at both discovery paths', async () => {
    const serve = build()
    const noToken = await serve(new Request(resource))
    expect(noToken.status).toBe(401)
    expect(noToken.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://projects.example.test/.well-known/oauth-protected-resource/mcp", scope="projects:read projects:write"'
    )
    for (const suffix of ['', '/mcp']) {
      const advertised = await serve(
        new Request(
          `https://projects.example.test/.well-known/oauth-protected-resource${suffix}`
        )
      )
      expect(advertised.status).toBe(200)
      expect(await advertised.json()).toEqual({
        resource,
        authorization_servers: [issuer],
        scopes_supported: ['projects:read', 'projects:write'],
        bearer_methods_supported: ['header'],
      })
    }
    expect(verify).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects malformed, other-audience, expired and unverified credentials before instantiating any tool server', async () => {
    const serve = build()
    const invalidHeader = new Request(resource, {
      headers: { authorization: 'Bearer one, Bearer two' },
    })
    expect((await serve(invalidHeader)).status).toBe(401)
    verify
      .mockResolvedValueOnce({
        ...read,
        audience: 'https://another.example.test/mcp',
      })
      .mockResolvedValueOnce({ ...read, expiresAt: now / 1000 })
      .mockResolvedValueOnce({ ...read, issuer: 'https://another-issuer.test' })
      .mockResolvedValueOnce(null)
    for (let i = 0; i < 4; i++)
      expect((await serve(rpc('initialize'))).status).toBe(401)
    expect(verify).toHaveBeenLastCalledWith('stub_token', { resource, issuer })
    expect(create).not.toHaveBeenCalled()
  })

  it('returns insufficient_scope for a write and blocks unavailable surfaces even with write permission', async () => {
    const params = { name: 'projects_write', arguments: {} }
    const denied = await build()(rpc('tools/call', params))
    expect(denied.status).toBe(403)
    expect(denied.headers.get('www-authenticate')).toContain(
      'scope="projects:write", error="insufficient_scope"'
    )
    const write = build({
      ...read,
      scopes: ['projects:read', 'projects:write'],
    })
    expect(
      (await write(rpc('tools/call', { name: 'projects_workflow' }))).status
    ).toBe(403)
    allowTool.mockReturnValueOnce(false)
    expect((await write(rpc('tools/call', params))).status).toBe(403)
    expect(create).not.toHaveBeenCalled()
  })

  it('does not treat browser Origin, session IDs or an identity outage as authentication', async () => {
    const serve = build()
    const crossOrigin = rpc('tools/list')
    crossOrigin.headers.set('origin', 'https://different.example.test')
    expect((await serve(crossOrigin)).status).toBe(403)
    expect(verify).not.toHaveBeenCalled()
    verify.mockRejectedValueOnce(new Error('private verifier message'))
    const unavailable = await serve(rpc('tools/list'))
    expect(unavailable.status).toBe(503)
    expect(await unavailable.text()).not.toContain('private verifier')
    expect(
      (
        await serve(
          new Request(resource, {
            headers: { 'mcp-session-id': 'prior_session' },
          })
        )
      ).status
    ).toBe(401)
  })

  it('rejects batch payloads and oversized bodies before serving', async () => {
    const serve = build()
    for (const [body, status] of [
      [JSON.stringify([{ jsonrpc: '2.0', method: 'tools/list' }]), 400],
      [' '.repeat(272000), 413],
    ] as const) {
      const response = await serve(
        new Request(resource, {
          method: 'POST',
          headers: {
            authorization: 'Bearer stub_token',
            'content-type': 'application/json',
          },
          body,
        })
      )
      expect(response.status).toBe(status)
    }
    expect(create).not.toHaveBeenCalled()
  })

  it.each(['auto', 'legacy'] as const)(
    'serves SDK %s negotiation without sharing identity between requests or returning session IDs',
    async (mode) => {
      const serve = build()
      verify.mockImplementation(async (token) => ({
        ...read,
        organizationId: token === 'workspace_a' ? 'a' : 'b',
      }))
      const responses: string[] = []
      function transport(token: string) {
        return new StreamableHTTPClientTransport(new URL(resource), {
          fetch: async (url, init) => {
            const req = new Request(url, init)
            req.headers.set('authorization', `Bearer ${token}`)
            const response = await serve(req)
            if (response.headers.has('mcp-session-id'))
              responses.push('stateful')
            return response
          },
        })
      }
      const a = new Client(
        { name: 'test-a', version: '1' },
        { versionNegotiation: { mode } }
      )
      const b = new Client(
        { name: 'test-b', version: '1' },
        { versionNegotiation: { mode } }
      )
      await Promise.all([
        a.connect(transport('workspace_a')),
        b.connect(transport('workspace_b')),
      ])
      const [first, second] = await Promise.all([
        a.callTool({ name: 'projects_read' }),
        b.callTool({ name: 'projects_read' }),
      ])
      expect(first.content).toEqual([{ type: 'text', text: 'a' }])
      expect(second.content).toEqual([{ type: 'text', text: 'b' }])
      expect(responses).toEqual([])
      await Promise.all([a.close(), b.close()])
    }
  )
})
