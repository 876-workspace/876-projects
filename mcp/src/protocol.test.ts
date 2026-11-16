import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  Client,
  StreamableHTTPClientTransport,
  type VersionNegotiationMode,
} from '@modelcontextprotocol/client'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  config,
  createClient,
  mockIssue,
  mockProject,
  mockTenant,
  mockWorkflowState,
} from './handlers.test-fixtures.js'
import { MCP_INSTRUCTIONS } from './agent-instructions.js'
const buildServerInstructions = () => MCP_INSTRUCTIONS
import { buildProjectsMcpServer } from './server.js'

const mcpPackageVersion = (
  JSON.parse(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'),
      'utf8'
    )
  ) as { version: string }
).version

describe('protocol era compatibility', () => {
  const { client: operatorClient } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()

    vi.spyOn(operatorClient.tenants, 'retrieve').mockResolvedValue({
      data: mockTenant,
      error: null,
    })
    vi.spyOn(operatorClient.projects, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/projects',
      },
      error: null,
    })
    vi.spyOn(operatorClient.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockWorkflowState],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/workflow-states',
      },
      error: null,
    })
    vi.spyOn(operatorClient.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockIssue],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/issues',
      },
      error: null,
    })
  })

  function createTransport(): StreamableHTTPClientTransport {
    const handler = createMcpHandler(() =>
      buildProjectsMcpServer(config, operatorClient)
    )

    return new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    })
  }

  function createProtocolClient(mode: VersionNegotiationMode): Client {
    return new Client(
      { name: 'projects-mcp-test-client', version: '1.0.0' },
      { versionNegotiation: { mode } }
    )
  }

  it('negotiates pinned MCP 2026-07-28 through server discovery', async () => {
    const client = createProtocolClient({ pin: '2026-07-28' })

    await client.connect(createTransport())

    expect(client.getProtocolEra()).toBe('modern')
    expect(client.getDiscoverResult()?.supportedVersions).toContain(
      '2026-07-28'
    )
    expect(client.getDiscoverResult()?.instructions).toBe(
      buildServerInstructions()
    )
    expect(client.getServerVersion()).toEqual({
      name: '876-projects',
      version: mcpPackageVersion,
    })

    await client.close()
  })

  it('serves legacy 2025-era clients from the same server factory', async () => {
    const client = createProtocolClient('legacy')

    await client.connect(createTransport())

    expect(client.getProtocolEra()).toBe('legacy')
    expect(client.getDiscoverResult()).toBeUndefined()
    expect(client.getInstructions()).toBe(buildServerInstructions())
    expect(client.getServerVersion()).toEqual({
      name: '876-projects',
      version: mcpPackageVersion,
    })

    await client.close()
  })

  it('auto-negotiates the modern era when the server offers it', async () => {
    const client = createProtocolClient('auto')

    await client.connect(createTransport())

    expect(client.getProtocolEra()).toBe('modern')
    expect(client.getDiscoverResult()?.supportedVersions).toContain(
      '2026-07-28'
    )

    await client.close()
  })

  it('returns gateway tool output on a modern request', async () => {
    const client = createProtocolClient({ pin: '2026-07-28' })
    await client.connect(createTransport())

    const result = await client.callTool({
      name: 'projects_read',
      arguments: { resource: 'workspace', action: 'get' },
    })

    expect(result.isError).toBeFalsy()
    expect(
      (result.content as { text?: string }[])[0]?.text?.split('\n')[0]
    ).toMatch(/^workspace\.get: /)
    expect(JSON.stringify(result)).toContain(mockTenant.id)

    await client.close()
  })

  it('returns actionable validation errors for gateway tools', async () => {
    const client = createProtocolClient({ pin: '2026-07-28' })
    await client.connect(createTransport())

    for (const [name, args, field] of [
      ['projects_read', { resource: 'issue', refs: 42 }, 'refs'],
      ['projects_session', { action: 'update', stage: 'unknown' }, 'stage'],
    ] as const) {
      const result = await client.callTool({ name, arguments: args })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.content)).toContain(field)
    }
    await client.close()
  })
})
