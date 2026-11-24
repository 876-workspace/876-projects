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

import legacyOperationMap from './__fixtures__/legacy-operation-map.json' with { type: 'json' }
import legacyTools from './__fixtures__/legacy-tools.json' with { type: 'json' }
import toolSurface from './__fixtures__/tool-surface.json' with { type: 'json' }
import { sortKeys } from './gateway/test-support.js'
import { setCurrentSession } from './agent-session-tools.js'
import { TOOL_SURFACE_BUDGET_CHARS, sizeOfTools } from './doctor.js'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import { OPERATION_CATALOG } from './operations/catalog.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'

type Expected = {
  name: string
  title: string
  description: string
  annotations: Record<string, unknown>
  inputSchema: Record<string, unknown>
}
const expected = toolSurface as Expected[]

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
  it('registers exactly the six tools of guidance/tools.json', async () => {
    const g = await connect()
    close = g.close
    const { tools } = await g.client.listTools()
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      expected.map((tool) => tool.name).sort()
    )
    for (const want of expected) {
      const tool = tools.find((entry) => entry.name === want.name)!
      expect(tool.title).toBe(want.title)
      expect(tool.annotations).toEqual(want.annotations)
      expect(tool.annotations?.title).toBe(want.title)
      expect(tool.description).toBe(want.description)
      expect(sortKeys(tool.inputSchema)).toEqual(sortKeys(want.inputSchema))
    }
  })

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

  it('maps every legacy tool name to a registry operation or a CLI command', async () => {
    const g = await connect()
    close = g.close
    const map = legacyOperationMap as Record<string, string>
    expect(Object.keys(map).sort()).toEqual([...legacyTools].sort())
    const byLegacy = new Map(
      Object.entries(OPERATION_CATALOG).flatMap(([id, entry]) =>
        entry.legacy ? [[entry.legacy, { id, ...entry }] as const] : []
      )
    )
    for (const name of legacyTools) {
      const target = map[name]
      expect(target, name).toBeTruthy()
      const entry = byLegacy.get(name)!
      const operation = g.registry.get(entry.id)
      expect(operation, `${name} -> ${entry.id}`).toBeDefined()
      if (target!.startsWith('cli:')) {
        expect(entry.route, name).toBe('cli')
        expect(target).toBe(`cli:${entry.cli}`)
      } else {
        expect(target, name).toBe(entry.id)
      }
    }
  })
})
