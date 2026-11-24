import { Client } from '@modelcontextprotocol/client'
import {
  InMemoryTransport,
  type CallToolResult,
} from '@modelcontextprotocol/server'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import toolSurface from '../__fixtures__/tool-surface.json' with { type: 'json' }
import {
  configFor,
  issueA,
  issueByKey,
  mockApiFor,
  principalNames,
  type PrincipalName,
} from '../__fixtures__/principals.js'
import { setCurrentSession } from '../agent-session-tools.js'
import { DEFAULT_FEATURES } from '../feature-policy.js'
import { createClient } from '../handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'
import { resetReportedSessionRole } from './session.js'

type Expected = {
  name: string
  title: string
  annotations: Record<string, unknown>
}
const expected = toolSurface as Expected[]

const ok = (data: unknown) => ({ data, error: null }) as never
const textOf = (result: { content?: unknown }): string =>
  (((result.content as { text?: string }[]) ?? [])[0]?.text ?? '') as string
const firstLine = (result: { content?: unknown }) =>
  textOf(result).split('\n')[0]

let closers: (() => Promise<void>)[] = []
beforeEach(() => {
  setCurrentSession(undefined)
  resetReportedSessionRole()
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
  for (const close of closers) await close()
  closers = []
})

async function connect(name: PrincipalName = 'agent') {
  const operator = createClient()
  let setFeatures: (features: AgentFeatures) => void = () => undefined
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    configFor(name),
    operator.client,
    {
      initial: DEFAULT_FEATURES,
      onChange: (update) => {
        // The feature-cache hook: the refresh calls this with the new features.
        setFeatures = update
      },
    },
    { getDaemonClient: async () => null }
  )
  mockApiFor(operator.client)
  operator.fetchMock.mockImplementation(async () =>
    Response.json(
      {
        data: null,
        error: { code: 'projects/not-found', message: 'Not found' },
      },
      { status: 404 }
    )
  )
  vi.spyOn(operator.client.issues, 'retrieve').mockImplementation(
    async (_organization, key) => {
      const issue = issueByKey(key)
      return issue
        ? ok(issue)
        : ({
            data: null,
            error: { code: 'projects/not-found', message: 'Not found' },
          } as never)
    }
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  const sent = vi.spyOn(serverTransport, 'send')
  await server.connect(serverTransport)
  const client = new Client({ name: 'protocol-test', version: '1.0.0' })
  await client.connect(clientTransport)
  closers.push(async () => {
    await client.close()
    await server.close()
  })
  const list = async () => JSON.stringify((await client.listTools()).tools)
  return {
    operator: operator.client,
    server,
    registry,
    client,
    sent,
    list,
    setFeatures: (features: AgentFeatures) => setFeatures(features),
    call: (name: string, args: Record<string, unknown>) =>
      client.callTool({ name, arguments: args }) as Promise<CallToolResult>,
  }
}

const quietSession = (g: Awaited<ReturnType<typeof connect>>) => {
  for (const id of ['session.start', 'session.update', 'session.end'])
    vi.spyOn(g.registry.get(id)!, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'session: ses_1' }],
      structuredContent: { sessionId: 'ses_1' },
    })
}

describe('tools/list is stable (D03)', () => {
  it('is byte-identical before and after a session start as orchestrator', async () => {
    const g = await connect()
    quietSession(g)
    const before = await g.list()
    const started = await g.call('projects_session', {
      action: 'start',
      title: 'Orchestrate',
      role: 'orchestrator',
    })
    expect(started.isError).not.toBe(true)
    expect(await g.list()).toBe(before)
  })

  it('is byte-identical after a feature-cache change', async () => {
    const g = await connect()
    const before = await g.list()
    g.setFeatures({
      ...DEFAULT_FEATURES,
      goals: false,
      cycles: false,
      captures: false,
      timeTracking: false,
      liveSessions: false,
    })
    expect(await g.list()).toBe(before)
  })

  it('is byte-identical for every principal', async () => {
    const lists = new Map<PrincipalName, string>()
    for (const name of principalNames)
      lists.set(name, await (await connect(name)).list())
    const [first, ...rest] = [...lists.values()]
    expect(first!.length).toBeGreaterThan(100)
    for (const [name, list] of lists) expect(list, name).toBe(first)
    expect(rest.length).toBe(principalNames.length - 1)
  })

  it('is byte-identical across two server instances', async () => {
    const one = await connect()
    const two = await connect()
    expect(await two.list()).toBe(await one.list())
  })
})

describe('no tools/list_changed', () => {
  it('is sent while a session starts, changes role, changes features and ends', async () => {
    const g = await connect()
    quietSession(g)
    await g.list()
    await g.call('projects_session', {
      action: 'start',
      title: 'Work',
      role: 'agent',
    })
    await g.list()
    await g.call('projects_session', {
      action: 'update',
      role: 'orchestrator',
      stage: 'implementing',
    })
    await g.list()
    g.setFeatures({ ...DEFAULT_FEATURES, goals: false, cycles: false })
    await g.call('projects_describe', {})
    await g.list()
    g.setFeatures({ ...DEFAULT_FEATURES })
    await g.call('projects_session', {
      action: 'end',
      outcome: 'completed',
      summary: 'Done',
    })
    await g.list()

    const messages = g.sent.mock.calls.map(([message]) => message) as {
      method?: string
    }[]
    // The spy saw the traffic, so an empty result is not a spy that missed it.
    expect(messages.length).toBeGreaterThan(8)
    expect(
      messages.filter((message) =>
        message.method?.startsWith('notifications/tools')
      )
    ).toEqual([])
    expect(
      messages.filter(
        (message) => message.method === 'notifications/tools/list_changed'
      )
    ).toEqual([])
  })
})

describe('tool definitions', () => {
  it('registers exactly the six tools of guidance/tools.json', async () => {
    const g = await connect()
    const { tools } = await g.client.listTools()
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      expected.map((tool) => tool.name).sort()
    )
  })

  it('gives every inputSchema valid JSON Schema 2020-12, no $schema key and no extra top-level properties', async () => {
    const g = await connect()
    const validator = new AjvJsonSchemaValidator()
    for (const tool of (await g.client.listTools()).tools) {
      const schema = tool.inputSchema as Record<string, unknown>
      expect(schema, tool.name).not.toHaveProperty('$schema')
      expect(JSON.stringify(schema), tool.name).not.toContain('"$schema"')
      expect(schema.type, tool.name).toBe('object')
      expect(schema.additionalProperties, tool.name).toBe(false)
      // Compiles under the 2020-12 engine, and is valid against its metaschema.
      expect(() => validator.getValidator(schema), tool.name).not.toThrow()
      // The class types its 2020-12 engine as private; the engine is what checks the schema.
      const engine = (
        validator as unknown as {
          ajv: {
            validateSchema(schema: unknown): boolean
            errors?: unknown
          }
        }
      ).ajv
      expect(
        engine.validateSchema(schema),
        `${tool.name}: ${JSON.stringify(engine.errors)}`
      ).toBe(true)
      expect(tool, tool.name).not.toHaveProperty('outputSchema')
    }
  })

  it('keeps the initialize instructions within 2,500 characters', async () => {
    const g = await connect()
    const instructions = g.client.getInstructions() ?? ''
    expect(instructions.length).toBeGreaterThan(0)
    expect(instructions.length).toBeLessThanOrEqual(2500)
  })

  it('gives every tool the title of guidance/tools.json as title and annotations.title', async () => {
    const g = await connect()
    const { tools } = await g.client.listTools()
    for (const want of expected) {
      const tool = tools.find((entry) => entry.name === want.name)!
      expect(tool.title, want.name).toBe(want.title)
      expect(tool.annotations?.title, want.name).toBe(want.title)
    }
  })

  it('marks projects_read and projects_describe read-only and projects_write and projects_workflow destructive', async () => {
    const g = await connect()
    const { tools } = await g.client.listTools()
    const annotations = (name: string) =>
      tools.find((tool) => tool.name === name)!.annotations
    for (const name of ['projects_read', 'projects_describe'])
      expect(annotations(name)?.readOnlyHint, name).toBe(true)
    for (const name of ['projects_write', 'projects_workflow'])
      expect(annotations(name)?.destructiveHint, name).toBe(true)
    for (const want of expected)
      expect(annotations(want.name), want.name).toEqual(want.annotations)
  })
})

describe('first line of every result (§5.1)', () => {
  it('names what ran on success and on error, for every tool', async () => {
    const g = await connect()
    quietSession(g)
    vi.spyOn(g.operator.comments, 'list').mockResolvedValue(
      ok({
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/c',
      })
    )
    vi.spyOn(g.operator.issues, 'update').mockResolvedValue(ok(issueA))
    const cases: [string, Record<string, unknown>, RegExp][] = [
      ['projects_describe', {}, /^describe: all$/],
      ['projects_describe', { resource: 'issue' }, /^describe: issue$/],
      [
        'projects_describe',
        { resource: 'issue', action: 'update' },
        /^describe: issue\.update$/,
      ],
      [
        'projects_describe',
        { resource: 'no_such_resource' },
        /^describe: no_such_resource$/,
      ],
      [
        'projects_read',
        { resource: 'issue', refs: ['PROJ-1'] },
        /^issue\.get: PROJ-1$/,
      ],
      [
        'projects_read',
        { resource: 'issue', refs: ['PROJ-9'] },
        /^issue\.get: PROJ-9$/,
      ],
      [
        'projects_read',
        { resource: 'no_such_resource' },
        /^no_such_resource\.get: 0 record\(s\)$/,
      ],
      [
        'projects_write',
        {
          resource: 'issue',
          action: 'update',
          items: [{ ref: 'PROJ-1', input: { status: 'in_review' } }],
        },
        /^issue\.update: \S+ updated$/,
      ],
      [
        'projects_write',
        {
          resource: 'no_such_resource',
          action: 'create',
          items: [{ input: {} }],
        },
        /^no_such_resource\.create: 0 of 1 succeeded$/,
      ],
      [
        'projects_workflow',
        { name: 'no.such_workflow' },
        /^no\.such_workflow: failed$/,
      ],
      ['projects_context', {}, /^context: /],
      [
        'projects_session',
        { action: 'start', title: 'Protocol check' },
        /^session\.start: Protocol check$/,
      ],
      [
        'projects_session',
        { action: 'update', title: 'Protocol check', stage: 'verifying' },
        /^session\.update: Protocol check$/,
      ],
      [
        'projects_session',
        { action: 'end', title: 'Protocol check', outcome: 'completed' },
        /^session\.end: Protocol check$/,
      ],
    ]
    for (const [tool, args, pattern] of cases) {
      const result = await g.call(tool, args)
      expect(firstLine(result), `${tool} ${JSON.stringify(args)}`).toMatch(
        pattern
      )
      // A blank line, then the body.
      if (textOf(result).includes('\n'))
        expect(textOf(result).split('\n')[1], tool).toBe('')
    }
  })
})
