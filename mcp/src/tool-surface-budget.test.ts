import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import {
  InMemoryTransport,
  type CallToolResult,
} from '@modelcontextprotocol/server'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { MCP_INSTRUCTIONS } from '@876/projects/guidance/agent-instructions'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setCurrentSession } from './agent-session-tools.js'
import { TOOL_SURFACE_BUDGET_CHARS, sizeOfTools } from './doctor.js'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'

let setFeatures: (features: AgentFeatures) => void = () => undefined

async function connect() {
  const operator = createClient()
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    config,
    operator.client,
    {
      initial: DEFAULT_FEATURES,
      onChange: (update) => {
        // The feature-cache hook: the refresh calls this with the new features.
        setFeatures = update
      },
    }
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'budget-test', version: '1.0.0' })
  await client.connect(clientTransport)
  return {
    operator: operator.client,
    server,
    registry,
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

let close: (() => Promise<void>) | undefined
let cleanCwd: string | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  cleanCwd = mkdtempSync(join(tmpdir(), 'mcp-budget-cwd-'))
  vi.spyOn(process, 'cwd').mockReturnValue(cleanCwd)
  for (const name of [
    'PROJECTS_BRIEF_ID',
    'PROJECTS_PROJECT_ID',
    'PROJECTS_EXECUTION_ID',
    'PROJECTS_CALLER_EXECUTION_ID',
  ])
    vi.stubEnv(name, '')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
  if (cleanCwd) {
    rmSync(cleanCwd, { recursive: true, force: true })
    cleanCwd = undefined
  }
})

const ok = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
})
const firstLine = (result: { content?: unknown }) =>
  ((result.content as { text?: string }[])[0]?.text ?? '').split('\n')[0]

describe('tool surface budget (D07)', () => {

  it(`keeps name, title, description and input schema within ${TOOL_SURFACE_BUDGET_CHARS} chars`, async () => {
    const g = await connect()
    close = g.close
    const size = sizeOfTools((await g.client.listTools()).tools)
    expect(size.toolCount).toBe(6)
    expect(size.definitionChars).toBeLessThanOrEqual(TOOL_SURFACE_BUDGET_CHARS)
    expect(size.outputSchemaChars).toBe(0)
  })

  it('declares no outputSchema and no $schema key on any tool', async () => {
    const g = await connect()
    close = g.close
    for (const tool of (await g.client.listTools()).tools) {
      expect(tool).not.toHaveProperty('outputSchema')
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"$schema"')
    }
  })

  it('keeps server instructions within 2,500 chars', async () => {
    const g = await connect()
    close = g.close
    const instructions = g.client.getInstructions() ?? ''
    expect(instructions.length).toBeGreaterThan(0)
    expect(instructions.length).toBeLessThanOrEqual(2500)
    expect(MCP_INSTRUCTIONS.length).toBeLessThanOrEqual(2500)
  })

  it('starts every gateway result with its first line', async () => {
    const g = await connect()
    close = g.close
    const call = (name: string, args: Record<string, unknown>) =>
      g.client.callTool({ name, arguments: args })

    expect(firstLine(await call('projects_describe', {}))).toBe('describe: all')

    vi.spyOn(g.operator.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/c',
      },
      error: null,
    })
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    expect(
      firstLine(
        await call('projects_read', { resource: 'issue', refs: ['PROJ-1'] })
      )
    ).toMatch(/^issue\.get: \S+/)

    vi.spyOn(g.operator.issues, 'update').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    expect(
      firstLine(
        await call('projects_write', {
          resource: 'issue',
          action: 'update',
          items: [{ ref: 'PROJ-1', input: { status: 'in_review' } }],
        })
      )
    ).toMatch(/^issue\.update: \S+ updated$/)

    expect(
      firstLine(await call('projects_workflow', { name: 'no.such_workflow' }))
    ).toBe('no.such_workflow: failed')

    vi.spyOn(
      g.registry.byRegisteredName('session.start')!,
      'handler'
    ).mockResolvedValue(ok('session: ses_1'))
    expect(
      firstLine(
        await call('projects_session', {
          action: 'start',
          title: 'Budget check',
        })
      )
    ).toBe('session.start: Budget check')

    expect(firstLine(await call('projects_context', {}))).toMatch(/^context: /)
  })

  it('keeps tools/list identical across a role change and a feature change, and sends no list_changed', async () => {
    const g = await connect()
    close = g.close
    const notified = vi.spyOn(g.server.server, 'notification')
    const before = (await g.client.listTools()).tools

    vi.spyOn(
      g.registry.byRegisteredName('session.start')!,
      'handler'
    ).mockResolvedValue(ok('session: ses_1'))
    const started = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Orchestrate',
        role: 'orchestrator',
      },
    })
    expect(started.isError).not.toBe(true)
    expect(JSON.stringify((await g.client.listTools()).tools)).toBe(
      JSON.stringify(before)
    )

    setFeatures({
      ...DEFAULT_FEATURES,
      goals: false,
      cycles: false,
      liveSessions: false,
    })
    expect((await g.client.listTools()).tools).toEqual(before)
    expect(
      notified.mock.calls.filter(
        ([notification]) =>
          notification.method === 'notifications/tools/list_changed'
      )
    ).toEqual([])
  })
})
