import { Client } from '@modelcontextprotocol/client'
import {
  InMemoryTransport,
  type CallToolResult,
  type ServerContext,
} from '@modelcontextprotocol/server'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import type { DocsPageDetail } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import legacyProfiles from '../__fixtures__/legacy-profiles.json' with { type: 'json' }
import {
  configFor,
  issueA,
  issueB,
  issueByKey,
  mockApiFor,
  principalNames,
  type PrincipalName,
} from '../__fixtures__/principals.js'
import { setCurrentSession } from '../agent-session-tools.js'
import { DEFAULT_FEATURES } from '../feature-policy.js'
import { createClient } from '../handlers.test-fixtures.js'
import { compactInputSchema, type Operation } from '../operations/index.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'
import { MCP_TOOL_POLICY } from '../tool-policy.js'
import { policyPreview } from '../tool-authorization.js'
import {
  assertNoLeakedDaemon,
  snapshotDaemonPids,
  type DaemonSnapshot,
} from '../test-support/no-leaked-daemon.js'
import { resetReportedSessionRole } from './session.js'

const extra = {} as ServerContext

/**
 * What the removed profiles let a delegated worker call. `agent` was the
 * default surface, `worker` and `minimal` the reduced ones; `orchestrator`
 * and `full` (an empty list) were never shown to a worker. A principal is
 * allowed to call an operation when the operation had a policy entry, its
 * capability is in the worker matrix, and one of those surfaces carried it.
 */
const DELEGATED_PROFILES = ['agent', 'worker', 'minimal']
const profilesOf = (id: string) =>
  (legacyProfiles as Record<string, string[]>)[id] ?? []

/**
 * Route `context` operations are composed by projects_context for every role
 * and reachable through no other tool, so they carry no role limit.
 */
const NEW_PROJECT_RECORD_OPERATIONS = new Set([
  'access_request.grant',
  'decision.get',
  'plan.get',
  'plan.list',
])

/** Doc writes a worker may call since the profiles went; its pages stay drafts. */
const WORKER_DOC_DRAFT_OPERATIONS = new Set([
  'docs.annotate_error',
  'docs.write',
])

const legacyAllowsWorker = (op: Operation): boolean => {
  if (WORKER_DOC_DRAFT_OPERATIONS.has(op.id)) return true
  const entry = MCP_TOOL_POLICY[op.registeredName]
  if (!entry) return false
  if (!ROLE_CAPABILITIES.worker.includes(entry.capability)) return false
  if (op.route === 'context') return true
  return (
    NEW_PROJECT_RECORD_OPERATIONS.has(op.id) ||
    profilesOf(op.id).some((p) => DELEGATED_PROFILES.includes(p))
  )
}

/**
 * The operations the profiles hid from workers and agents (by the inventory and
 * by the old policy's profiles field, taken together) and a capability alone
 * would let through. 46 before the union; ten of those (capture.create,
 * change_tour.get, context.docs, issue.get_delivery, issue_development_link.create,
 * issue_plan.get, plan_exhibit.get, planning_capability.get and
 * software_entity.get/list) were worker-visible in the old policy, so workers
 * keep them.
 */
const HIDDEN_FROM_DELEGATED = [
  'acceptance_criteria.get',
  'acceptance_criteria.list',
  'context.project',
  'context.work',
  'decision.history',
  'decision_impact.get',
  'development_reconciliation_candidate.list',
  'issue_dependency.list',
  'issue_development_link.list',
  'plan.export',
  'plan.history',
  'plan_artifact.get',
  'plan_artifact.resolve',
  'plan_document.get',
  'plan_document.list',
  'plan_feedback.list',
  'plan_phase.list',
  'preference.get',
  'project.get',
  'project.list',
  'release.assess_impact',
  'release.compare',
  'release_notes.get',
  'release_unit.list',
  'repository.get',
  'repository.list',
  'report.get_delivery',
  'report.get_shipped',
  'run.get',
  'run.list',
  'run.workflow_apply',
  'workspace.get',
]

const TOOL_LEVEL_DENIAL =
  /lacks capability|may not call|outside the delegated subset|no delegated authority policy|requires the '.+' scope/

const errorOf = (result: CallToolResult) =>
  (
    result.structuredContent as
      { error?: { code?: string; message?: string } } | undefined
  )?.error

/** The tool-level refusal the wrapped handler returns before it touches the target. */
const toolDenied = (result: CallToolResult): boolean =>
  result.isError === true &&
  TOOL_LEVEL_DENIAL.test(errorOf(result)?.message ?? '')

const textOf = (result: { content?: unknown }, index = 0): string =>
  (((result.content as { text?: string }[]) ?? [])[index]?.text ?? '') as string
/** The text after the gateway's first line. */
const bodyOf = (result: { content?: unknown }): string =>
  textOf(result).split('\n').slice(1).join('\n').trim()
const allText = (result: { content?: unknown }): string =>
  ((result.content as { text?: string }[]) ?? [])
    .map((block) => block.text ?? '')
    .join('\n')

type JsonSchema = {
  type?: string
  enum?: unknown[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  anyOf?: JsonSchema[]
  minLength?: number
}

/** A value that satisfies a JSON Schema's type, for the properties an operation requires. */
function sampleValue(schema: JsonSchema): unknown {
  if (schema.enum?.length) return schema.enum[0]
  if (schema.anyOf?.length) return sampleValue(schema.anyOf[0]!)
  switch (schema.type) {
    case 'integer':
    case 'number':
      return 1
    case 'boolean':
      return true
    case 'array':
      return []
    case 'object':
      return Object.fromEntries(
        (schema.required ?? []).map((key) => [
          key,
          sampleValue(schema.properties?.[key] ?? {}),
        ])
      )
    default:
      return 'x'.repeat(Math.max(schema.minLength ?? 1, 1))
  }
}

/** Input that passes validation for an operation, so authorization is what answers. */
const sampleInput = (op: Operation): Record<string, unknown> =>
  sampleValue(JSON.parse(compactInputSchema(op)) as JsonSchema) as Record<
    string,
    unknown
  >

const ok = (data: unknown) => ({ data, error: null }) as never
const fail = (code: string, message = code) =>
  ({ data: null, error: { code, message } }) as never

let closers: (() => Promise<void>)[] = []
let daemonSnapshot: DaemonSnapshot | undefined
beforeEach(() => {
  daemonSnapshot = snapshotDaemonPids()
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
  if (daemonSnapshot) assertNoLeakedDaemon(daemonSnapshot)
  daemonSnapshot = undefined
})

async function serve(
  name: PrincipalName,
  options: {
    features?: AgentFeatures
    organizationId?: string
    principal?: ReturnType<typeof configFor>['principal']
  } = {}
) {
  const operator = createClient()
  const config = {
    ...configFor(name),
    ...(options.organizationId
      ? { organizationId: options.organizationId }
      : {}),
    ...(options.principal !== undefined
      ? { principal: options.principal }
      : {}),
  }
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    config,
    operator.client,
    options.features
      ? { initial: options.features, onChange: () => undefined }
      : undefined,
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
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'security-test', version: '1.0.0' })
  await client.connect(clientTransport)
  const close = async () => {
    await client.close()
    await server.close()
  }
  closers.push(close)
  const call = async (
    tool: string,
    args: Record<string, unknown>
  ): Promise<CallToolResult> => {
    try {
      return (await client.callTool({
        name: tool,
        arguments: args,
      })) as CallToolResult
    } catch (error) {
      // A protocol-level refusal is a refusal.
      return {
        isError: true,
        content: [{ type: 'text', text: String(error) }],
      }
    }
  }
  return {
    operator: operator.client,
    fetchMock: operator.fetchMock,
    config,
    server,
    registry,
    client,
    call,
    read: (args: Record<string, unknown>) => call('projects_read', args),
    write: (args: Record<string, unknown>) => call('projects_write', args),
    workflow: (args: Record<string, unknown>) =>
      call('projects_workflow', args),
    describe: (args: Record<string, unknown> = {}) =>
      call('projects_describe', args),
    close,
  }
}
type Served = Awaited<ReturnType<typeof serve>>

/** Stub the Issue lookups of the API for a set of keys, forbidding the rest of the visible ones. */
function stubIssues(g: Served, options: { forbidden?: string[] } = {}): void {
  vi.spyOn(g.operator.issues, 'retrieve').mockImplementation(
    async (_organization, key) => {
      if (options.forbidden?.includes(key))
        return fail('projects/forbidden', 'Forbidden')
      const issue = issueByKey(key)
      return issue ? ok(issue) : fail('projects/not-found', 'Not found')
    }
  )
}

/** Operations that reach the Issue update with a status the worker may set. */
const statusUpdate = (ref: string) => ({
  ref,
  input: { status: 'in_review' },
})

describe('authorization equivalence with the removed profiles (D03)', () => {
  const ids = (ops: Operation[]) => ops.map((op) => op.id).sort()

  const isLegacyOperation = (id: string) =>
    Object.prototype.hasOwnProperty.call(legacyProfiles, id)

  it('covers every operation that still needs a role gate beyond its capability', async () => {
    const g = await serve('workerA')
    const derived = g.registry
      .list()
      .filter((op) => op.route !== 'cli' && isLegacyOperation(op.id))
      .filter((op) => {
        const entry = MCP_TOOL_POLICY[op.registeredName]
        return (
          entry !== undefined &&
          ROLE_CAPABILITIES.worker.includes(entry.capability) &&
          !NEW_PROJECT_RECORD_OPERATIONS.has(op.id) &&
          !profilesOf(op.id).some((p) => DELEGATED_PROFILES.includes(p))
        )
      })
    expect(ids(derived)).toEqual([...HIDDEN_FROM_DELEGATED].sort())
  })

  describe.each(['read', 'write', 'workflow', 'context', 'session'] as const)(
    'route %s',
    (route) => {
      it('lets Worker A call an operation iff the profiles did, and the tool-level check agrees', async () => {
        const g = await serve('workerA')
        const mismatches: string[] = []
        for (const op of g.registry
          .list()
          .filter((o) => o.route === route && isLegacyOperation(o.id))) {
          const legacy = legacyAllowsWorker(op)
          const preview = policyPreview(op.registeredName, g.config).allowed
          const dispatched = !toolDenied(await op.handler({}, extra))
          if (legacy !== preview || legacy !== dispatched)
            mismatches.push(
              `${op.id}: profiles ${String(legacy)}, preview ${String(preview)}, dispatch ${String(dispatched)}`
            )
        }
        expect(mismatches).toEqual([])
      })
    }
  )

  it('refuses hidden gateway operations to Worker A without calling the API', async () => {
    const g = await serve('workerA')
    const routed = HIDDEN_FROM_DELEGATED.map((id) =>
      g.registry.get(id)!
    ).filter((op) => op.route !== 'context')
    const invalid: string[] = []
    for (const op of routed) {
      const input = sampleInput(op)
      if (op.refParam) delete input[op.refParam]
      const ref = op.refParam ? 'X-1' : undefined
      const result =
        op.route === 'read'
          ? await g.read({
              resource: op.resource,
              action: op.action,
              ...(ref ? { refs: [ref] } : {}),
              filter: input,
            })
          : op.route === 'write'
            ? await g.write({
                resource: op.resource,
                action: op.action,
                confirm: true,
                items: [{ ...(ref ? { ref } : {}), input }],
              })
            : await g.workflow({ name: op.id, confirm: true, input })
      expect(result.isError, op.id).toBe(true)
      if (op.route === 'read' && ref)
        // A read by ref hides a refusal behind the text of a missing record.
        expect(bodyOf(result), op.id).toBe(`${ref}: not found.`)
      else if (
        allText(result).startsWith(`${op.id}`) &&
        /Invalid input for/.test(allText(result))
      )
        // Input is validated before authorization (see the report), so an
        // input the sample cannot satisfy is refused as invalid; it still
        // never reaches the API.
        invalid.push(op.id)
      else {
        // A workflow id is `<resource>.<action>`, as in the Not authorized text.
        const [resource, ...action] =
          op.route === 'workflow' ? op.id.split('.') : [op.resource, op.action]
        expect(allText(result), op.id).toContain(
          `You may not ${action.join('.')} ${resource}`
        )
        expect(allText(result), op.id).toContain(
          'To ask for access, create an access_request.'
        )
      }
    }
    expect(invalid).toEqual([])
    expect(g.fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a hidden operation before validating its input, so its schema never leaks', async () => {
    const g = await serve('workerA')
    for (const [resource, action] of [
      ['acceptance_criteria', 'list'],
      ['run', 'get'],
    ]) {
      const result = await g.read({ resource, action, filter: {} })
      expect(result.isError, resource).toBe(true)
      expect(allText(result), resource).toContain(
        `You may not ${action} ${resource}`
      )
      expect(allText(result), resource).not.toContain('Input schema')
      expect(allText(result), resource).not.toContain('Invalid input')
    }
    const write = await g.write({
      resource: 'run',
      action: 'create',
      items: [{ input: { bogusField: true } }],
    })
    expect(allText(write)).not.toContain('Input schema')
    expect(g.fetchMock).not.toHaveBeenCalled()
  })

  it('allows the orchestrator and service key to use the hidden operations', async () => {
    for (const name of ['orchestrator', 'agent'] as const) {
      const g = await serve(name)
      for (const id of HIDDEN_FROM_DELEGATED) {
        const op = g.registry.get(id)!
        expect(toolDenied(await op.handler({}, extra)), `${name} ${id}`).toBe(
          false
        )
      }
    }
  })

  it('keeps the route-context operations out of every direct tool and inside projects_context', async () => {
    const g = await serve('workerA')
    for (const id of ['context.docs', 'context.project', 'context.work']) {
      const op = g.registry.get(id)!
      expect(op.route).toBe('context')
      const direct = await g.read({ resource: op.resource, action: op.action })
      expect(allText(direct)).toContain('call projects_context instead')
      expect(policyPreview(op.registeredName, g.config).allowed).toBe(true)
    }
  })

  it('keeps the ten operations the old worker policy listed callable by Worker A', async () => {
    const g = await serve('workerA')
    for (const id of [
      'capture.create',
      'change_tour.get',
      'context.docs',
      'issue.get_delivery',
      'issue_development_link.create',
      'issue_plan.get',
      'plan_exhibit.get',
      'planning_capability.get',
      'software_entity.get',
      'software_entity.list',
    ]) {
      const op = g.registry.get(id)!
      expect(HIDDEN_FROM_DELEGATED, id).not.toContain(id)
      expect(policyPreview(op.registeredName, g.config).allowed, id).toBe(true)
      expect(toolDenied(await op.handler({}, extra)), id).toBe(false)
    }
  })

  it('never lets Worker B, the revoked principal or another org widen what Worker A may call', async () => {
    const reference = await serve('workerA')
    const wanted = ids(
      reference.registry
        .list()
        .filter(
          (op) => policyPreview(op.registeredName, reference.config).allowed
        )
    )
    for (const name of ['workerB', 'otherOrg', 'revoked'] as const) {
      const g = await serve(name)
      expect(
        ids(
          g.registry
            .list()
            .filter((op) => policyPreview(op.registeredName, g.config).allowed)
        ),
        name
      ).toEqual(wanted)
    }
  })
})

describe('worker scope', () => {
  it('forwards a project issue rename when the worker holds issue.update', async () => {
    const principal = configFor('workerA').principal!
    const g = await serve('workerA', {
      principal: {
        ...principal,
        capabilities: [...ROLE_CAPABILITIES.worker, 'issue.update'],
      },
    })
    const title = 'Updated customer export'
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue(ok({ ...issueB, title }))

    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [{ ref: 'PROJ-2', input: { title } }],
    })

    expect(result.isError).toBeFalsy()
    expect(update).toHaveBeenCalledWith(g.config.organizationId, 'PROJ-2', {
      title,
    })
  })

  it('refuses Worker A writing PROJ-2 and writes nothing', async () => {
    const g = await serve('workerA')
    stubIssues(g)
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue(ok(issueA))
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [statusUpdate('PROJ-2')],
    })
    expect(result.isError).toBe(true)
    expect(update).not.toHaveBeenCalled()
    expect(allText(result)).toContain('You may not update issue for PROJ-2')
    expect(allText(result)).not.toContain(issueB.title)
    expect(allText(result)).not.toContain(issueB.description!)
  })

  it('lets PROJ-1 succeed and PROJ-2 fail in one batch, with no PROJ-2 data in the result', async () => {
    const g = await serve('workerA')
    stubIssues(g)
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue(ok(issueA))
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [statusUpdate('PROJ-1'), statusUpdate('PROJ-2')],
    })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]![1]).toBe('PROJ-1')
    const lines = textOf(result).split('\n')
    expect(lines[0]).toBe('issue.update: 1 of 2 succeeded')
    expect(lines.find((l) => l.startsWith('0 PROJ-1: ok'))).toBeDefined()
    expect(lines.find((l) => l.startsWith('1 PROJ-2: failed:'))).toContain(
      'You may not update issue for PROJ-2'
    )
    const everything = JSON.stringify(result)
    for (const secret of [issueB.title, issueB.description!, issueB.id])
      expect(everything).not.toContain(secret)
  })

  it('answers a read of PROJ-2 with the text of a nonexistent key', async () => {
    const g = await serve('workerA')
    stubIssues(g, { forbidden: ['PROJ-2'] })
    const read = (ref: string) =>
      g.read({
        resource: 'issue',
        refs: [ref],
        filter: { includeComments: false },
      })
    const forbidden = await read('PROJ-2')
    const missing = await read('PROJ-9')
    expect(bodyOf(forbidden)).toBe('PROJ-2: not found.')
    expect(bodyOf(missing)).toBe('PROJ-9: not found.')
    expect(bodyOf(forbidden).replace('PROJ-2', 'KEY')).toBe(
      bodyOf(missing).replace('PROJ-9', 'KEY')
    )
    expect(forbidden.isError).toBe(missing.isError)
    expect(JSON.stringify(forbidden)).not.toContain(issueB.title)
  })

  it('reads PROJ-1 for Worker A', async () => {
    const g = await serve('workerA')
    stubIssues(g)
    const result = await g.read({
      resource: 'issue',
      refs: ['PROJ-1'],
      filter: { includeComments: false },
    })
    expect(result.isError).not.toBe(true)
    expect(allText(result)).toContain(issueA.title)
  })

  it("does not let Worker B write to Worker A's issue", async () => {
    const g = await serve('workerB')
    stubIssues(g)
    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue(ok(issueB))
    const result = await g.write({
      resource: 'issue',
      action: 'update',
      items: [statusUpdate('PROJ-1')],
    })
    expect(result.isError).toBe(true)
    expect(update).not.toHaveBeenCalled()
  })
})

describe('other organization', () => {
  /** An API holding PROJ-1 and PROJ-2 for org_test_123 only; every other organization sees nothing. */
  function fakeApi(g: Served) {
    g.fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      const match = /\/v1\/organizations\/([^/]+)\/issues\/([^/?]+)$/.exec(url)
      const issue = match && issueByKey(decodeURIComponent(match[2]!))
      if (match?.[1] === 'org_test_123' && issue)
        return Response.json({ data: issue, error: null })
      return Response.json(
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
        { status: 404 }
      )
    })
  }
  const urlsOf = (g: Served) => g.fetchMock.mock.calls.map((c) => String(c[0]))

  it('never finds a ref through read, write, workflow or context', async () => {
    const g = await serve('otherOrg')
    fakeApi(g)
    const read = await g.read({
      resource: 'issue',
      refs: ['PROJ-1'],
      filter: { includeComments: false },
    })
    expect(bodyOf(read)).toBe('PROJ-1: not found.')

    const write = await g.write({
      resource: 'issue',
      action: 'update',
      items: [statusUpdate('PROJ-1')],
    })
    expect(write.isError).toBe(true)
    expect(allText(write)).not.toContain(issueA.title)

    const workflow = await g.workflow({
      name: 'delegate.start',
      input: { issue: 'PROJ-1', task: 'Do the work' },
    })
    expect(workflow.isError).toBe(true)
    const context = await g.call('projects_context', {})
    const everything = [read, write, workflow, context].map(allText).join('\n')
    for (const secret of [issueA.title, issueB.title, issueA.id, issueB.id])
      expect(everything).not.toContain(secret)

    const urls = urlsOf(g)
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) {
      expect(url).toContain('/organizations/org_other/')
      expect(url).not.toContain('org_test_123')
    }
  })

  it('takes the organization from the credential, never from the input', async () => {
    const g = await serve('otherOrg')
    fakeApi(g)
    const read = await g.read({
      resource: 'issue',
      refs: ['PROJ-1'],
      filter: { includeComments: false, organizationId: 'org_test_123' },
    })
    expect(allText(read)).not.toContain(issueA.title)
    for (const url of urlsOf(g)) expect(url).not.toContain('org_test_123')
  })
})

describe('revoked credential', () => {
  const calls: Record<string, [string, Record<string, unknown>]> = {
    projects_read: [
      'projects_read',
      {
        resource: 'issue',
        refs: ['PROJ-1'],
        filter: { includeComments: false },
      },
    ],
    projects_write: [
      'projects_write',
      {
        resource: 'issue',
        action: 'update',
        items: [statusUpdate('PROJ-1')],
      },
    ],
    projects_workflow: [
      'projects_workflow',
      { name: 'docs.check', input: { paths: ['a.ts'] } },
    ],
    projects_session: [
      'projects_session',
      { action: 'update', stage: 'implementing' },
    ],
    projects_context: ['projects_context', {}],
    projects_describe: ['projects_describe', {}],
  }
  const refusal = async (name: string) => {
    const g = await serve('revoked')
    const data = vi.spyOn(g.operator.issues, 'retrieve')
    const update = vi.spyOn(g.operator.issues, 'update')
    const result = await g.call(...calls[name]!)
    expect(data).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    return result
  }
  const refused = (result: CallToolResult) =>
    result.isError === true &&
    /auth\/credential-rejected|no longer valid|not found/.test(
      JSON.stringify(result)
    )

  it.each([
    'projects_read',
    'projects_write',
    'projects_workflow',
    'projects_session',
  ])('refuses %s and calls no data endpoint', async (name) => {
    expect(refused(await refusal(name))).toBe(true)
  })

  it.each(['projects_context', 'projects_describe'])(
    'refuses %s with the Not authorized text',
    async (name) => {
      const result = await refusal(name)
      expect(refused(result)).toBe(true)
      expect(allText(result)).toContain('You may not ')
      expect(allText(result)).toContain(
        'The delegation credential is no longer valid.'
      )
      expect(allText(result)).toContain(
        'To ask for access, create an access_request.'
      )
    }
  )
})

describe('rejected input never reaches a handler', () => {
  it('rejects an unknown resource, action, workflow and extra fields before any handler runs', async () => {
    const g = await serve('agent')
    const handlers = g.registry.list().map((op) => vi.spyOn(op, 'handler'))
    const results = await Promise.all([
      g.read({ resource: 'no_such_resource' }),
      g.read({ resource: 'issue', action: 'explode', refs: ['PROJ-1'] }),
      g.write({
        resource: 'no_such_resource',
        action: 'create',
        items: [{ input: {} }],
      }),
      g.write({
        resource: 'issue',
        action: 'explode',
        items: [{ input: {} }],
      }),
      g.workflow({ name: 'no.such_workflow' }),
      g.read({ resource: 'issue', refs: ['PROJ-1'], additional: true }),
      g.write({
        resource: 'issue',
        action: 'update',
        items: [{ ref: 'PROJ-1', input: {}, additional: true }],
      }),
      g.write({
        resource: 'issue',
        action: 'update',
        items: [{ ref: 'PROJ-1', input: {} }],
        additional: true,
      }),
      g.workflow({ name: 'docs.check', additional: true }),
      g.call('projects_context', { additional: true }),
      g.call('projects_session', { action: 'start', additional: true }),
      g.describe({ additional: true }),
    ])
    for (const [index, result] of results.entries())
      expect(result.isError, `case ${index}`).toBe(true)
    expect(handlers.filter((spy) => spy.mock.calls.length > 0)).toEqual([])
  })

  it('names the unknown resource, action and workflow with the §5 text', async () => {
    const g = await serve('agent')
    expect(textOf(await g.read({ resource: 'no_such_resource' }))).toContain(
      'Unknown resource "no_such_resource".'
    )
    expect(
      textOf(
        await g.read({ resource: 'issue', action: 'explode', refs: ['PROJ-1'] })
      )
    ).toContain('"issue" has no action "explode".')
    expect(textOf(await g.workflow({ name: 'no.such_workflow' }))).toContain(
      'Unknown workflow "no.such_workflow".'
    )
  })
})

describe('irreversible actions', () => {
  const CONFIRM_ACTIONS = new Set([
    'delete',
    'archive',
    'unlink',
    'supersede',
    'mark_duplicate',
    'cancel',
    'complete',
  ])

  it('call no handler without confirm', async () => {
    const g = await serve('agent')
    const writes = g.registry
      .list()
      .filter((op) => op.route === 'write' && CONFIRM_ACTIONS.has(op.action))
    const workflows = [
      'delegate.cancel',
      'docs.delete',
      'plan.supersede',
      'run.complete',
    ]
      .map((id) => g.registry.get(id))
      .filter(
        (op): op is Operation => op !== undefined && op.route === 'workflow'
      )
    expect(writes.length).toBeGreaterThan(3)
    expect(workflows.length).toBeGreaterThan(0)
    const spies = [...writes, ...workflows].map((op) => vi.spyOn(op, 'handler'))
    for (const op of writes) {
      const result = await g.write({
        resource: op.resource,
        action: op.action,
        items: [{ ref: 'X-1', input: {} }],
      })
      expect(result.isError, op.id).toBe(true)
      expect(textOf(result), op.id).toContain(
        `${op.id} cannot be undone. Repeat the call with confirm: true if that is intended.`
      )
    }
    for (const op of workflows) {
      const result = await g.workflow({ name: op.id })
      expect(result.isError, op.id).toBe(true)
      expect(textOf(result), op.id).toContain('cannot be undone')
    }
    expect(spies.filter((spy) => spy.mock.calls.length > 0)).toEqual([])
  })
})

describe('operator-only operations', () => {
  it('call no handler through any tool and return the operator-only text', async () => {
    const g = await serve('agent')
    const cli = g.registry.list().filter((op) => op.route === 'cli')
    expect(cli.length).toBeGreaterThan(10)
    const spies = g.registry.list().map((op) => vi.spyOn(op, 'handler'))
    for (const op of cli) {
      for (const result of [
        await g.read({ resource: op.resource, action: op.action }),
        await g.write({
          resource: op.resource,
          action: op.action,
          confirm: true,
          items: [{ input: {} }],
        }),
        await g.describe({ resource: op.resource, action: op.action }),
      ]) {
        expect(result.isError, op.id).toBe(true)
        expect(allText(result), op.id).toContain(
          'is an operator action and is not available to agents. A person can run: '
        )
        expect(allText(result), op.id).toContain(op.cli!)
      }
    }
    expect(spies.filter((spy) => spy.mock.calls.length > 0)).toEqual([])
  })
})

describe('idempotency', () => {
  it('calls the write handler once for a repeated idempotencyKey', async () => {
    const g = await serve('agent')
    const handler = vi
      .spyOn(g.registry.get('issue_comment.create')!, 'handler')
      .mockResolvedValue({ content: [{ type: 'text', text: 'comment: c_1' }] })
    const args = {
      resource: 'issue_comment',
      action: 'create',
      idempotencyKey: `security-write-${Math.random()}`,
      items: [{ input: { issue: 'PROJ-1', body: 'hello' } }],
    }
    await g.write(args)
    const repeat = await g.write(args)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(textOf(repeat)).toContain(
      'Already applied with this idempotencyKey; returning the earlier result.'
    )
  })

  it('calls the workflow handler once for a repeated idempotencyKey', async () => {
    const g = await serve('agent')
    const handler = vi
      .spyOn(g.registry.get('docs.check')!, 'handler')
      .mockResolvedValue({ content: [{ type: 'text', text: 'docs: ok' }] })
    const args = {
      name: 'docs.check',
      idempotencyKey: `security-workflow-${Math.random()}`,
      input: { paths: ['a.ts'] },
    }
    await g.workflow(args)
    await g.workflow(args)
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

describe('projects_describe', () => {
  type Described = {
    resources: Record<string, { read?: string; write?: string }>
    workflows: string[]
  }
  const listed = (result: CallToolResult): Set<string> => {
    const data = result.structuredContent as Described
    return new Set([
      ...Object.entries(data.resources).flatMap(([resource, routes]) =>
        `${routes.read ?? ''} ${routes.write ?? ''}`
          .split(' ')
          .filter(Boolean)
          .map((action) => `${resource}.${action}`)
      ),
      ...data.workflows,
    ])
  }

  it.each(principalNames.filter((name) => name !== 'revoked'))(
    'lists for %s exactly the operations whose dispatch passes authorization',
    async (name) => {
      const g = await serve(name)
      const described = listed(await g.describe())
      const mismatches: string[] = []
      for (const op of g.registry
        .list()
        .filter((o) => ['read', 'write', 'workflow'].includes(o.route))) {
        const passes = !toolDenied(await op.handler({}, extra))
        if (passes !== described.has(op.id))
          mismatches.push(
            `${op.id}: dispatch ${passes ? 'allowed' : 'denied'}, describe ${described.has(op.id) ? 'lists' : 'omits'}`
          )
      }
      expect(mismatches).toEqual([])
      // Nothing listed is unknown to the registry.
      for (const id of described) expect(g.registry.get(id), id).toBeDefined()
    }
  )

  it('lists gateway operations according to the caller’s role', async () => {
    const worker = listed(await (await serve('workerA')).describe())
    const orchestrator = listed(await (await serve('orchestrator')).describe())
    const gatewayRouted = HIDDEN_FROM_DELEGATED.filter(
      (id) => !id.startsWith('context.')
    )
    for (const id of gatewayRouted) {
      expect(worker.has(id), `Worker A ${id}`).toBe(false)
      expect(orchestrator.has(id), `orchestrator ${id}`).toBe(true)
    }
  })

  it('lists no Cloud pack operation in a Community build', async () => {
    const g = await serve('agent')
    expect(g.registry.list().filter((op) => op.pack)).toEqual([])
    const text = allText(await g.describe())
    expect(text.toLowerCase()).not.toContain('hosted')
  })
})

describe('feature-off operations', () => {
  const OFF: AgentFeatures = {
    ...DEFAULT_FEATURES,
    goals: false,
    cycles: false,
    captures: false,
    timeTracking: false,
    liveSessions: false,
  }

  it('are absent from describe', async () => {
    const g = await serve('agent', { features: OFF })
    const text = allText(await g.describe())
    for (const resource of ['goal', 'cycle', 'capture', 'time_entry'])
      expect(text, resource).not.toMatch(new RegExp(`^${resource}:`, 'm'))
    expect(
      (await g.describe({ resource: 'goal' })).isError,
      'describe goal'
    ).toBe(true)
  })

  it('are refused by dispatch before the handler runs', async () => {
    const g = await serve('agent', { features: OFF })
    const off = ['goal.get', 'goal.list', 'capture.create', 'cycle.list']
    const spies = off.map((id) => vi.spyOn(g.registry.get(id)!, 'handler'))
    const goal = await g.read({ resource: 'goal', action: 'list' })
    expect(goal.isError).toBe(true)
    expect(textOf(goal)).toContain(
      'goal.list is turned off for this organization (goals).'
    )
    const cycle = await g.read({ resource: 'cycle', action: 'list' })
    expect(textOf(cycle)).toContain(
      'cycle.list is turned off for this organization (cycles).'
    )
    const capture = await g.write({
      resource: 'capture',
      action: 'create',
      items: [{ input: { body: 'later' } }],
    })
    expect(capture.isError).toBe(true)
    expect(textOf(capture)).toContain('turned off for this organization')
    expect(spies.filter((spy) => spy.mock.calls.length > 0)).toEqual([])
  })
})

describe('session isolation (PROJ-158)', () => {
  it('refuses a worker acting on another session via projects_session', async () => {
    const g = await serve('workerA')
    const update = vi.spyOn(g.operator.agentSessions, 'update')
    const end = vi.spyOn(g.operator.agentSessions, 'end')

    const badUpdate = await g.call('projects_session', {
      action: 'update',
      session: 'exec_b',
      stage: 'verifying',
    })
    expect(badUpdate.isError).toBe(true)
    expect(allText(badUpdate)).toContain('auth/forbidden-capability')

    const badEnd = await g.call('projects_session', {
      action: 'end',
      session: 'exec_b',
      outcome: 'completed',
      summary: 'Spoofed',
    })
    expect(badEnd.isError).toBe(true)
    expect(allText(badEnd)).toContain('auth/forbidden-capability')

    expect(update).not.toHaveBeenCalled()
    expect(end).not.toHaveBeenCalled()
  })

  it('refuses an orchestrator acting on an unrelated session and blocks cross-org reuse', async () => {
    const g1 = await serve('orchestrator')
    setCurrentSession('exec_orch')
    const update1 = vi.spyOn(g1.operator.agentSessions, 'update')
    const foreign = await g1.call('projects_session', {
      action: 'update',
      session: 'exec_stranger',
      stage: 'implementing',
    })
    expect(foreign.isError).toBe(true)
    expect(allText(foreign)).toContain('does not match the bound session')
    expect(update1).not.toHaveBeenCalled()

    // A second organization cannot act on a session in org_test_123.
    const g2 = await serve('otherOrg')
    const update2 = vi.spyOn(g2.operator.agentSessions, 'update')
    const crossOrg = await g2.call('projects_session', {
      action: 'update',
      session: 'exec_orch',
      stage: 'implementing',
    })
    expect(crossOrg.isError).toBe(true)
    expect(update2).not.toHaveBeenCalled()
  })
})

describe('documentation page reads', () => {
  const pageDetail = {
    object: 'projects.docs-page-detail',
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    placement: null,
    page: {
      object: 'projects.docs-page',
      id: 'dpg_1',
      tenantId: 'tnt_1',
      projectId: 'prj_1',
      key: 'guides/subscriptions',
      title: 'Subscriptions',
      summary: null,
      entityId: null,
      unitKind: 'concept',
      unitKey: 'concept:guides/subscriptions',
      unitStatus: 'verified',
      mode: 'overview',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: 0,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      createdAt: 1,
      updatedAt: 1,
    },
    sections: [],
    parents: [],
  } satisfies DocsPageDetail

  it('gives docs_page.get the same documentation.read rights as docs_page.search', async () => {
    expect(MCP_TOOL_POLICY['docs_page.get']).toEqual(
      MCP_TOOL_POLICY['docs_page.search']
    )

    const worker = await serve('workerA')
    const search = vi.spyOn(worker.operator.docs, 'search').mockResolvedValue({
      data: { object: 'projects.docs-search-results', items: [] },
      error: null,
    })
    const page = vi
      .spyOn(worker.operator.docs, 'page')
      .mockResolvedValue({ data: pageDetail, error: null })
    const got = await worker.read({
      resource: 'docs_page',
      refs: ['prj_1/guides/subscriptions'],
      view: 'detail',
    })
    expect(got.isError).not.toBe(true)
    expect(page).toHaveBeenCalledWith(
      'org_test_123',
      'prj_1',
      'guides/subscriptions',
      { includePending: true }
    )
    const searched = await worker.read({
      resource: 'docs_page',
      action: 'search',
      filter: { project: 'prj_1', query: 'subscriptions' },
    })
    expect(searched.isError).not.toBe(true)
    expect(search).toHaveBeenCalledWith(
      'org_test_123',
      'prj_1',
      'subscriptions'
    )

    const principal = configFor('workerA').principal!
    const denied = await serve('workerA', {
      principal: { ...principal, capabilities: ['issue.read'] },
    })
    const deniedPage = vi.spyOn(denied.operator.docs, 'page')
    const deniedSearch = vi.spyOn(denied.operator.docs, 'search')
    const deniedGet = await denied.read({
      resource: 'docs_page',
      refs: ['prj_1/guides/subscriptions'],
    })
    const deniedSearchResult = await denied.read({
      resource: 'docs_page',
      action: 'search',
      filter: { project: 'prj_1', query: 'subscriptions' },
    })
    expect(toolDenied(deniedGet)).toBe(true)
    expect(toolDenied(deniedSearchResult)).toBe(true)
    expect(errorOf(deniedGet)?.code).toBe('auth/forbidden-capability')
    expect(errorOf(deniedSearchResult)?.code).toBe('auth/forbidden-capability')
    expect(errorOf(deniedGet)?.message).toContain(
      "capability 'documentation.read' is outside the delegated subset"
    )
    expect(errorOf(deniedSearchResult)?.message).toContain(
      "capability 'documentation.read' is outside the delegated subset"
    )
    expect(deniedPage).not.toHaveBeenCalled()
    expect(deniedSearch).not.toHaveBeenCalled()
  })
})

describe('knowledge resource authorization (Phase 3)', () => {
  it('enforces project scope for workers and denies writes to reader', async () => {
    const worker = await serve('workerA')
    const listStatements = vi
      .spyOn(worker.operator.knowledge.statements, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: null,
          url: '/projects/proj_b/statements',
        },
        error: null,
      })
    const createStatement = vi
      .spyOn(worker.operator.knowledge.statements, 'create')
      .mockResolvedValue({
        data: {
          id: 'swstmt_1',
          key: 'rule',
          title: 'Rule',
          revision: 1,
        } as never,
        error: null,
      })
    const updateSource = vi
      .spyOn(worker.operator.knowledge.knowledgeSources, 'upsert')
      .mockResolvedValue({
        data: {
          id: 'ksrc_1',
          kind: 'adr',
          path: 'docs/rules.md',
          state: 'current',
        } as never,
        error: null,
      })

    // Worker A is bound to proj_a: foreign project reads/writes are refused before API call.
    const foreignRead = await worker.read({
      resource: 'statement',
      action: 'list',
      filter: { projectId: 'proj_b', entity: 'billing' },
    })
    expect(foreignRead.isError).toBe(true)
    expect(listStatements).not.toHaveBeenCalled()

    const foreignWrite = await worker.write({
      resource: 'statement',
      action: 'create',
      items: [
        {
          input: {
            projectId: 'proj_b',
            entity: 'billing',
            kind: 'rule',
            title: 'Rule',
            statement: 'Rule body.',
          },
        },
      ],
    })
    expect(foreignWrite.isError).toBe(true)
    expect(createStatement).not.toHaveBeenCalled()

    // Worker A lacks software.manage so knowledge_source.update is refused.
    const workerSourceUpdate = await worker.write({
      resource: 'knowledge_source',
      action: 'update',
      items: [
        {
          input: {
            repositoryId: 'repo_1',
            path: 'docs/rules.md',
            kind: 'adr',
            contentHash: 'sha256:abc',
            state: 'current',
          },
        },
      ],
    })
    expect(workerSourceUpdate.isError).toBe(true)
    expect(updateSource).not.toHaveBeenCalled()

    // Worker A cannot create a shared (unscoped) glossary term or a foreign-project term.
    const createTerm = vi
      .spyOn(worker.operator.knowledge.glossaryTerms, 'create')
      .mockResolvedValue({
        data: { id: 'gterm_w', term: 'Term', revision: 1 } as never,
        error: null,
      })
    const workerSharedTerm = await worker.write({
      resource: 'glossary_term',
      action: 'create',
      items: [
        {
          input: {
            term: 'Shared',
            definition: 'Shared definition.',
          },
        },
      ],
    })
    expect(workerSharedTerm.isError).toBe(true)
    expect(createTerm).not.toHaveBeenCalled()

    const workerForeignTerm = await worker.write({
      resource: 'glossary_term',
      action: 'create',
      items: [
        {
          input: {
            project: 'proj_b',
            term: 'Foreign',
            definition: 'Foreign definition.',
          },
        },
      ],
    })
    expect(workerForeignTerm.isError).toBe(true)
    expect(createTerm).not.toHaveBeenCalled()

    // Reader cannot create statements or glossary terms.
    const reader = await serve('workerA', {
      principal: {
        role: 'reader',
        grant: {
          executionId: 'exec_reader',
          projectId: 'prj_1',
          runId: 'run_1',
          issueIds: ['iss_a'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      } as unknown as ReturnType<typeof configFor>['principal'],
    })
    const readerCreate = vi
      .spyOn(reader.operator.knowledge.statements, 'create')
      .mockResolvedValue({
        data: {
          id: 'swstmt_r',
          key: 'rule',
          title: 'Rule',
          revision: 1,
        } as never,
        error: null,
      })
    const readerTermCreate = vi
      .spyOn(reader.operator.knowledge.glossaryTerms, 'create')
      .mockResolvedValue({
        data: { id: 'gterm_r', term: 'Term', revision: 1 } as never,
        error: null,
      })
    const denied = await reader.write({
      resource: 'statement',
      action: 'create',
      items: [
        {
          input: {
            projectId: 'prj_1',
            entity: 'billing',
            kind: 'rule',
            title: 'Rule',
            statement: 'Rule body.',
          },
        },
      ],
    })
    expect(denied.isError).toBe(true)
    expect(readerCreate).not.toHaveBeenCalled()

    const deniedTerm = await reader.write({
      resource: 'glossary_term',
      action: 'create',
      items: [
        {
          input: {
            project: 'prj_1',
            term: 'Term',
            definition: 'Definition.',
          },
        },
      ],
    })
    expect(deniedTerm.isError).toBe(true)
    expect(readerTermCreate).not.toHaveBeenCalled()

    // Orchestrator can update a knowledge source in its granted project's repository; otherOrg is isolated to its own orgId.
    const orch = await serve('orchestrator')
    vi.spyOn(
      orch.operator.delivery.repositories,
      'listByProject'
    ).mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.project-repository',
            id: 'prepo_1',
            tenantId: 'ten_1',
            projectId: 'prj_1',
            repositoryId: 'repo_1',
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/projects/prj_1/repositories',
      },
      error: null,
    })
    const orchUpdate = vi
      .spyOn(orch.operator.knowledge.knowledgeSources, 'upsert')
      .mockResolvedValue({
        data: {
          object: 'projects.knowledge-source',
          id: 'ksrc_1',
          repositoryId: 'repo_1',
          path: 'docs/rules.md',
          kind: 'adr',
          recordType: null,
          recordId: null,
          contentHash: 'sha256:abc',
          commit: null,
          state: 'current',
          lastSeenAt: 1000,
          createdAt: 1000,
          updatedAt: 1000,
        },
        error: null,
      })
    const allowed = await orch.write({
      resource: 'knowledge_source',
      action: 'update',
      items: [
        {
          input: {
            repositoryId: 'repo_1',
            path: 'docs/rules.md',
            kind: 'adr',
            contentHash: 'sha256:abc',
            state: 'current',
          },
        },
      ],
    })
    expect(allowed.isError).not.toBe(true)
    expect(orchUpdate).toHaveBeenCalledWith('org_test_123', {
      repositoryId: 'repo_1',
      path: 'docs/rules.md',
      kind: 'adr',
      contentHash: 'sha256:abc',
      state: 'current',
    })

    const otherOrg = await serve('otherOrg')
    const otherList = vi
      .spyOn(otherOrg.operator.knowledge.glossaryTerms, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: null,
          url: '/glossary-terms',
        },
        error: null,
      })
    const unscopedOther = await otherOrg.read({
      resource: 'glossary_term',
      action: 'list',
    })
    expect(unscopedOther.isError).toBe(true)
    expect(otherList).not.toHaveBeenCalled()
    await otherOrg.read({
      resource: 'glossary_term',
      action: 'list',
      filter: { shared: true },
    })
    expect(otherList).toHaveBeenCalledWith(
      'org_other',
      expect.objectContaining({ shared: true, limit: 10 })
    )
  })

  it('sweeps every new Phase 3 operation for policy agreement, cross-project isolation, and reader write denial (Finding 12)', async () => {
    const worker = await serve('workerA')
    const reader = await serve('workerA', {
      principal: {
        role: 'reader',
        grant: {
          executionId: 'exec_reader',
          projectId: 'proj_a',
          runId: 'run_a',
          issueIds: ['iss_a'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      } as unknown as ReturnType<typeof configFor>['principal'],
    })
    const isLegacyOp = (id: string) =>
      Object.prototype.hasOwnProperty.call(legacyProfiles, id)
    const phase3Ops = worker.registry
      .list()
      .filter((op) => op.route !== 'cli' && !isLegacyOp(op.id))
    expect(phase3Ops.length).toBeGreaterThanOrEqual(25)

    // Every new Phase 3 operation must declare a policy entry and agree with policyPreview.
    const missingPolicy: string[] = []
    for (const op of phase3Ops) {
      if (!MCP_TOOL_POLICY[op.registeredName]) missingPolicy.push(op.id)
    }
    expect(missingPolicy).toEqual([])

    // Reader is denied every Phase 3 write and every orchestrator-only read (knowledge_source.*),
    // before any API call is made.
    const readerFetchCallsBefore = reader.fetchMock.mock.calls.length
    for (const op of phase3Ops) {
      const preview = policyPreview(op.registeredName, reader.config).allowed
      if (!preview) {
        const readerOp = reader.registry.get(op.id)!
        const res = await readerOp.handler(sampleInput(readerOp), extra)
        expect(toolDenied(res), `reader should be denied ${op.id}`).toBe(true)
      }
    }
    expect(reader.fetchMock.mock.calls.length).toBe(readerFetchCallsBefore)

    // Worker A is denied every policy-disallowed Phase 3 op (including knowledge_source.list/get/update)
    // and every project-scoped op targeting foreign project proj_b, before any API call.
    const workerFetchBefore = worker.fetchMock.mock.calls.length
    for (const op of phase3Ops) {
      const preview = policyPreview(op.registeredName, worker.config).allowed
      if (!preview) {
        const res = await op.handler(sampleInput(op), extra)
        expect(toolDenied(res), `workerA should be denied ${op.id}`).toBe(true)
        continue
      }
      const input = sampleInput(op)
      if ('projectId' in input) {
        const foreign = await op.handler(
          { ...input, projectId: 'proj_b' },
          extra
        )
        expect(
          foreign.isError,
          `workerA should be denied foreign project on ${op.id}`
        ).toBe(true)
        expect(
          errorOf(foreign)?.code,
          `workerA foreign project error code on ${op.id}`
        ).toBe('auth/forbidden-capability')
      }
    }
    // Unscoped glossary_term.list and foreign glossary_term.list are denied for workers.
    const unscopedGlossary = await worker.read({
      resource: 'glossary_term',
      action: 'list',
    })
    expect(unscopedGlossary.isError).toBe(true)
    const foreignGlossary = await worker.read({
      resource: 'glossary_term',
      action: 'list',
      filter: { project: 'proj_b' },
    })
    expect(foreignGlossary.isError).toBe(true)
    const workerDataUrls = worker.fetchMock.mock.calls
      .slice(workerFetchBefore)
      .map((call) => String(call[0]))
      .filter((url) => !/\/(guidance|notices)\b/.test(url))
    expect(workerDataUrls).toEqual([])

    // glossary_term.get denies a term belonging to foreign project proj_b.
    vi.spyOn(
      worker.operator.knowledge.glossaryTerms,
      'retrieve'
    ).mockResolvedValueOnce({
      data: {
        object: 'projects.glossary-term',
        id: 'glos_foreign',
        projectId: 'proj_b',
        context: '',
        term: 'Secret',
        definition: 'Foreign project term.',
        avoid: [],
        status: 'agreed',
        source: 'manual',
        knowledgeSourceId: null,
        revision: 1,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    const foreignTermGet = await worker.read({
      resource: 'glossary_term',
      action: 'get',
      refs: ['glos_foreign'],
    })
    expect(foreignTermGet.isError).toBe(true)

    // glossary_term.update denies updating a foreign project's term.
    vi.spyOn(
      worker.operator.knowledge.glossaryTerms,
      'retrieve'
    ).mockResolvedValueOnce({
      data: {
        object: 'projects.glossary-term',
        id: 'glos_foreign',
        projectId: 'proj_b',
        context: '',
        term: 'Secret',
        definition: 'Foreign project term.',
        avoid: [],
        status: 'proposed',
        source: 'manual',
        knowledgeSourceId: null,
        revision: 1,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    const updateTermSpy = vi.spyOn(
      worker.operator.knowledge.glossaryTerms,
      'update'
    )
    const foreignTermUpdate = await worker.write({
      resource: 'glossary_term',
      action: 'update',
      items: [
        {
          ref: 'glos_foreign',
          input: { expectedRevision: 1, definition: 'Tampered' },
        },
      ],
    })
    expect(foreignTermUpdate.isError).toBe(true)
    expect(updateTermSpy).not.toHaveBeenCalled()
  })
})
