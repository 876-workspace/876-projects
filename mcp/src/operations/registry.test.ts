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
  it('dispatches a hosted Customers action through the current read gateway', async () => {
    const { operator, client, registry, close } = await connected()
    const list = vi.spyOn(operator.documentRegister, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/documents',
      },
      error: null,
    })
    try {
      const result = await client.callTool({
        name: 'projects_read',
        arguments: {
          resource: 'customers',
          action: 'document_register_list',
          filter: { subjectType: 'engagement', subjectId: 'eng_1' },
        },
      })
      expect(result.isError).not.toBe(true)
      expect(list).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          subjectType: 'engagement',
          subjectId: 'eng_1',
        })
      )
      expect(registry.get('customers.document_register_list')).toBe(
        registry.get('document_register.list')
      )
    } finally {
      await close()
    }
  })

  it('enforces the canonical Customers policy on a hosted write action', async () => {
    const { operator, registry, close } = await connected({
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
    })
    const create = vi.spyOn(operator.documentRegister, 'create')
    try {
      const result = await registry.dispatch(
        'customers.document_register_create',
        {},
        extra
      )
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.structuredContent)).toContain(
        'auth/forbidden-capability'
      )
      expect(create).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('captures every tool while tools/list stays at the six gateway tools', async () => {
    const { client, registry, close } = await connected()
    try {
      expect((await client.listTools()).tools).toHaveLength(6)
      expect(registry.list()).toHaveLength(
        Object.keys(OPERATION_CATALOG).length
      )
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
      expect(
        Object.values(OPERATION_CATALOG)
          .flatMap((entry) => (entry.legacy ? [entry.legacy] : []))
          .sort()
      ).toEqual([...legacyTools].sort())
      expect(
        Object.entries(OPERATION_CATALOG)
          .filter(([, entry]) => !entry.legacy)
          .map(([name]) => name)
          .sort()
      ).toEqual([
        'ai_catalog.search',
        'ai_catalog_developer.get',
        'ai_catalog_developer.list',
        'ai_catalog_family.get',
        'ai_catalog_family.list',
        'automation_rule.create',
        'automation_rule.delete',
        'automation_rule.disable',
        'automation_rule.enable',
        'automation_rule.get',
        'automation_rule.list',
        'automation_rule.update',
        'behaviour_change.create',
        'behaviour_change.get',
        'behaviour_change.list',
        'behaviour_change.update',
        'brief_note.resolve',
        'change_order.draft_impact',
        'change_order.get_estimate_context',
        'client_request.draft_triage',
        'client_request.get_triage_context',
        'custom_field.create',
        'custom_field.delete',
        'custom_field.list',
        'custom_field.update',
        'custom_module.create',
        'custom_module_field.create',
        'custom_module_field.list',
        'custom_record.create',
        'custom_record.update',
        'cycle.create',
        'cycle.delete',
        'cycle.update',
        'delivery_library.generate_discovery',
        'delivery_library.generate_selection',
        'delivery_library.get_catalog',
        'delivery_library.get_project_pins',
        'delivery_library.list_resources',
        'delivery_library.list_selections',
        'delivery_library.preview_selection',
        'delivery_library.sync',
        'docs.archive',
        'docs.delete',
        'docs.restore',
        'docs_coverage.get',
        'docs_error.get',
        'docs_error.list',
        'docs_page.get',
        'docs_page.search',
        'docs_policy.get',
        'docs_publication.get',
        'docs_publication.list',
        'docs_reference.get',
        'docs_reference.list',
        'document_register.create',
        'document_register.delete',
        'document_register.get',
        'document_register.list',
        'document_register.update',
        'example.create',
        'example.get',
        'example.list',
        'example.update',
        'execution.get',
        'execution.record_external',
        'glossary_term.create',
        'glossary_term.get',
        'glossary_term.list',
        'glossary_term.update',
        'goal.delete',
        'goal_comment.create',
        'goal_comment.list',
        'issue.check_client_delegation',
        'issue.claim_or_create',
        'issue.delete',
        'issue_template.create',
        'issue_template.delete',
        'issue_template.get',
        'issue_template.list',
        'issue_template.update',
        'knowledge_source.get',
        'knowledge_source.list',
        'knowledge_source.update',
        'label.delete',
        'label.update',
        'lifecycle.get',
        'lifecycle.list',
        'lifecycle.update',
        'member.list',
        'metric.get',
        'metric.list',
        'phase_note.resolve',
        'plan.reconcile',
        'project_budget.get',
        'project_budget.set',
        'project_rate.get',
        'project_rate.set',
        'session.live',
        'setting.get',
        'setting.list',
        'setting.update',
        'statement.create',
        'statement.get',
        'statement.history',
        'statement.list',
        'statement.update',
        'team.create',
        'team.get',
        'team.list',
        'team.retire',
        'team.update',
        'team_member.add',
        'team_member.list',
        'team_member.remove',
        'template.create',
        'template.delete',
        'template.update',
        'time_entry.delete',
        'time_entry.update',
        'webhook_delivery.list',
        'webhook_endpoint.create',
        'webhook_endpoint.delete',
        'webhook_endpoint.get',
        'webhook_endpoint.list',
        'webhook_endpoint.update',
        'work_handoff.create',
        'work_handoff.get',
        'work_handoff.list',
        'work_handoff.update',
        'work_item_type.archive',
        'work_item_type.create',
        'work_item_type.update',
        'workflow_state.archive',
        'workflow_state.create',
        'workflow_state.reorder',
        'workflow_state.update',
      ])
      for (const op of registry.list()) {
        expect(op.id).toBe(op.registeredName)
        expect(op.route).toBe(OPERATION_CATALOG[op.registeredName]!.route)
      }
    } finally {
      await close()
    }
  })

  it('dispatches issue.get and returns the issue', async () => {
    const { operator, registry, close } = await connected()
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
      const dispatched = await registry.dispatch(
        'issue.get',
        { issue: 'PROJ-1' },
        extra
      )
      expect(dispatched.isError).not.toBe(true)
      expect(text(dispatched)).toContain(mockIssue.title)
    } finally {
      await close()
    }
  })

  it('returns the authorization error for a worker-forbidden write', async () => {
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
    const { operator, registry, close } = await connected({
      principal,
    })
    const update = vi.spyOn(operator.issues, 'update')
    try {
      const args = { issue: 'iss_123', priority: 'high' }
      const dispatched = await registry.dispatch('issue.update', args, extra)
      expect(dispatched.isError).toBe(true)
      expect(JSON.stringify(dispatched.structuredContent)).toContain(
        'auth/forbidden-capability'
      )
      expect(update).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('refuses an unauthorized caller before validating, so no input schema leaks', async () => {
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
    const { registry, close } = await connected({ principal })
    try {
      const dispatched = await registry.dispatch(
        'issue.update',
        { priority: 12345 },
        extra
      )
      expect(dispatched.isError).toBe(true)
      expect(JSON.stringify(dispatched.structuredContent)).toContain(
        'auth/forbidden-capability'
      )
      expect(text(dispatched)).not.toContain('Input schema')
      expect(text(dispatched)).not.toContain('Invalid input')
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
      expect(names).not.toContain('goal.get')
      expect(names).not.toContain('issue.update')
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
      expect(registry.get('plan.get')!.refParam).toBe('plan')
      expect(registry.get('guidance.get')!.refParam).toBe('slug')
      const missing = registry
        .list()
        .filter(
          (op) =>
            ['get', 'update', 'delete'].includes(op.action) && !op.refParam
        )
        .map((op) => op.id)
      // Two identifying fields, none, or a list of keys (`metric.get`): a single
      // ref cannot fill them.
      expect(
        missing.filter((id) => registry.get(id)!.route !== 'cli').sort()
      ).toEqual([
        'change_tour.get',
        'code_attribution.get',
        'code_pull_request.get',
        'docs_coverage.get',
        'docs_error.get',
        'docs_policy.get',
        'docs_publication.get',
        'docs_reference.get',
        'github_issue.get',
        'github_issue.update',
        'knowledge_source.update',
        'metric.get',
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
  it('runs the operation it is given, not another context operation', async () => {
    const { registry, close } = await connected()
    try {
      const brief = registry.byRegisteredName('context.assignment')!
      const execution = registry.byRegisteredName('context.execution')!
      expect(brief.id).not.toBe(execution.id)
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
