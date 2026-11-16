import { Client } from '@modelcontextprotocol/client'
import {
  InMemoryTransport,
  type ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'
import { afterEach, describe, expect, it, vi } from 'vitest'

import legacyTools from '../__fixtures__/legacy-tools.json' with { type: 'json' }
import type { Config } from '../config.js'
import { DEFAULT_FEATURES } from '../feature-policy.js'
import { config, createClient, mockIssue } from '../handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'
import { OPERATION_CATALOG } from './catalog.js'
import { deriveOperationId, refParamFor } from './registrar.js'
import { createOperationRegistry } from './registry.js'

const extra = {} as ServerContext

async function connected(overrides: Partial<Config> = {}) {
  const { client: operator } = createClient()
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    { ...config, ...overrides },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'registry-test', version: '1.0.0' })
  await client.connect(clientTransport)
  return {
    operator,
    client,
    registry,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

const text = (result: { content?: unknown }) =>
  JSON.stringify((result.content as unknown[]) ?? [])

afterEach(() => vi.restoreAllMocks())

describe('operation registry', () => {
  it('captures every tool under the worker profile while tools/list stays bounded', async () => {
    const { client, registry, close } = await connected({ profile: 'worker' })
    try {
      // 22 worker tools plus the six gateway tools (the legacy ones go in Phase 3a).
      expect((await client.listTools()).tools).toHaveLength(22 + 6)
      expect(registry.list()).toHaveLength(legacyTools.length)
      expect(registry.list().filter((op) => op.pack)).toHaveLength(0)
    } finally {
      await close()
    }
  })

  it('matches the catalog and the legacy tool inventory exactly', async () => {
    const { registry, close } = await connected()
    try {
      const registered = registry.list().map((op) => op.registeredName)
      expect([...registered].sort()).toEqual(Object.keys(OPERATION_CATALOG))
      expect([...registered].sort()).toEqual([...legacyTools].sort())
      for (const op of registry.list()) {
        expect(op.id).toBe(OPERATION_CATALOG[op.registeredName]!.id)
        expect(op.route).toBe(OPERATION_CATALOG[op.registeredName]!.route)
      }
    } finally {
      await close()
    }
  })

  it('dispatches issue.get with the same content as a direct tool call', async () => {
    const { operator, client, registry, close } = await connected()
    vi.spyOn(operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    vi.spyOn(operator.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/comments',
      },
      error: null,
    })
    try {
      // The first reply on a connection carries one-time notices; skip them.
      await client.callTool({
        name: 'issue_get',
        arguments: { issue: 'PROJ-1' },
      })
      const direct = await client.callTool({
        name: 'issue_get',
        arguments: { issue: 'PROJ-1' },
      })
      const dispatched = await registry.dispatch(
        'issue.get',
        { issue: 'PROJ-1' },
        extra
      )
      expect(direct.isError).not.toBe(true)
      expect(dispatched.isError).not.toBe(true)
      expect(dispatched.content).toEqual(direct.content)
    } finally {
      await close()
    }
  })

  it('returns the same authorization error a direct call gets for a worker-forbidden write', async () => {
    const principal: NonNullable<Config['principal']> = {
      role: 'worker',
      grant: {
        executionId: 'exec_own',
        runId: 'run_own',
        issueIds: ['iss_123'],
      },
      capabilities: ['execution.self.read'],
      expiresAt: 2_000_000_000,
    }
    const { operator, client, registry, close } = await connected({
      principal,
    })
    const update = vi.spyOn(operator.issues, 'update')
    try {
      const args = { issue: 'iss_123', priority: 'high' }
      const direct = await client.callTool({
        name: 'issue_update',
        arguments: args,
      })
      const dispatched = await registry.dispatch('issue.update', args, extra)
      expect(direct.isError).toBe(true)
      expect(dispatched.isError).toBe(true)
      expect(text(dispatched)).toBe(text(direct))
      expect(JSON.stringify(dispatched.structuredContent)).toContain(
        'auth/forbidden-capability'
      )
      expect(update).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('shows the schema on the first invalid input only', async () => {
    const { registry, close } = await connected()
    try {
      const first = await registry.dispatch('issue.get', { nope: 1 }, extra)
      const second = await registry.dispatch('issue.get', { nope: 1 }, extra)
      expect(first.isError).toBe(true)
      expect(text(first)).toContain('Invalid input for issue.get')
      expect(text(first)).toContain('Input schema:')
      expect(text(first)).toContain('properties')
      expect(text(first)).not.toContain('$schema')
      expect(second.isError).toBe(true)
      expect(text(second)).toContain('Invalid input for issue.get')
      expect(text(second)).not.toContain('Input schema:')
      expect(text(second)).toContain('projects_describe')
    } finally {
      await close()
    }
  })

  it('refuses a route cli operation with the operator-only text', async () => {
    const { registry, close } = await connected()
    try {
      const cli = registry.list().find((op) => op.route === 'cli')!
      const result = await registry.dispatch(cli.id, {}, extra)
      expect(result.isError).toBe(true)
      expect(text(result)).toContain('is an operator action')
      expect(text(result)).toContain(`A person can run: ${cli.cli}.`)
    } finally {
      await close()
    }
  })

  it('rejects an unknown id and honours feature flags', async () => {
    const { registry, close } = await connected()
    try {
      const unknown = await registry.dispatch('nothing.here', {}, extra)
      expect(unknown.isError).toBe(true)
      expect(text(unknown)).toContain('Unknown operation')
      const off = createOperationRegistry({
        features: () => ({ ...DEFAULT_FEATURES, goals: false }),
      })
      off.add({ ...registry.get('goal.get')!, handler: vi.fn() })
      const result = await off.dispatch('goal.get', {}, extra)
      expect(result.isError).toBe(true)
      expect(text(result)).toContain(
        'goal.get is turned off for this organization (goals).'
      )
    } finally {
      await close()
    }
  })

  it('previews authority and features in allowedFor', async () => {
    const { registry, close } = await connected({
      profile: 'worker',
      principal: {
        role: 'worker',
        grant: { executionId: 'exec_own' },
        capabilities: ['execution.self.read'],
        expiresAt: 2_000_000_000,
      },
    })
    try {
      const names = registry
        .allowedFor(
          {
            ...config,
            principal: {
              role: 'worker',
              grant: { executionId: 'exec_own' },
              capabilities: ['execution.self.read'],
              expiresAt: 2_000_000_000,
            },
          },
          { ...DEFAULT_FEATURES, goals: false }
        )
        .map((op) => op.registeredName)
      expect(names).not.toContain('goal_get')
      expect(names).not.toContain('issue_update')
      expect(
        registry.allowedFor(config, DEFAULT_FEATURES).length
      ).toBeGreaterThan(names.length)
    } finally {
      await close()
    }
  })

  it('rejects duplicate ids except for route context', async () => {
    const { registry, close } = await connected()
    try {
      const issueGet = registry.get('issue.get')!
      const copy = createOperationRegistry()
      copy.add(issueGet)
      expect(() =>
        copy.add({ ...issueGet, registeredName: 'other_name' })
      ).toThrow(/registered twice/)
      const context = registry.list().find((op) => op.route === 'context')!
      copy.add(context)
      expect(() =>
        copy.add({ ...context, registeredName: 'second_context' })
      ).not.toThrow()
      expect(copy.byRegisteredName('second_context')).toBeDefined()
    } finally {
      await close()
    }
  })
})

describe('registrar helpers', () => {
  it('derives pack operation ids', () => {
    expect(deriveOperationId('invoice_create')).toBe('invoice.create')
    expect(deriveOperationId('invoices_list')).toBe('invoice.list')
    expect(deriveOperationId('policies_list')).toBe('policy.list')
  })

  it('picks the first required string ref parameter', async () => {
    const { registry, close } = await connected()
    try {
      // `issue` is optional there (one of several aliases of `ref`), so the
      // catalog names it.
      expect(registry.get('issue.get')!.refParam).toBe('issue')
      expect(registry.get('run_step.update')!.refParam).toBe('step')
      expect(registry.get('goal.get')!.refParam).toBe('goal')
      expect(registry.get('plan.get')!.refParam).toBe('planId')
      expect(registry.get('guidance.get')!.refParam).toBe('slug')
      const missing = registry
        .list()
        .filter(
          (op) =>
            ['get', 'update', 'delete'].includes(op.action) && !op.refParam
        )
        .map((op) => op.id)
      // Two identifying fields, or none: a ref cannot fill them.
      expect(
        missing.filter((id) => registry.get(id)!.route !== 'cli').sort()
      ).toEqual([
        'change_tour.get',
        'code_attribution.get',
        'code_pull_request.get',
        'github_issue.get',
        'github_issue.update',
        'plan_exhibit.get',
        'planning_capability.get',
        'preference.get',
        'review_quality.get',
        'software_entity.update',
        'time_summary.get',
        'workspace.get',
      ])
      for (const op of registry.list().filter((o) => o.refParam)) {
        const json = z.toJSONSchema(op.inputSchema, {
          io: 'input',
          unrepresentable: 'any',
        }) as { properties?: Record<string, { type?: unknown }> }
        expect(json.properties?.[op.refParam!]?.type, op.id).toBe('string')
      }
      expect(refParamFor('issue', z.object({ ref: z.string() }))).toBe('ref')
      expect(
        refParamFor(
          'run_step',
          z.object({ runStepId: z.string(), id: z.number() })
        )
      ).toBe('runStepId')
    } finally {
      await close()
    }
  })
})

describe('dispatchOperation', () => {
  it('runs the operation it is given when several share an id', async () => {
    const { registry, close } = await connected()
    try {
      const brief = registry.byRegisteredName('brief_context')!
      const execution = registry.byRegisteredName('execution_context')!
      expect(brief.id).toBe(execution.id)
      const first = vi
        .spyOn(brief, 'handler')
        .mockResolvedValue({ content: [{ type: 'text', text: 'brief' }] })
      const second = vi
        .spyOn(execution, 'handler')
        .mockResolvedValue({ content: [{ type: 'text', text: 'execution' }] })
      const result = await registry.dispatchOperation(execution, {}, extra)
      expect(text(result)).toContain('execution')
      expect(second).toHaveBeenCalledTimes(1)
      expect(first).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })
})
