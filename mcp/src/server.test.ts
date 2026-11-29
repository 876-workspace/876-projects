import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  config,
  createClient,
  mockProject,
  mockIssue,
  mockTenant,
  mockWorkflowState,
} from './handlers.test-fixtures.js'
import { MCP_INSTRUCTIONS } from './agent-instructions.js'
const buildServerInstructions = () => MCP_INSTRUCTIONS
import {
  OPERATION_CATALOG,
  type OperationRegistry,
} from './operations/index.js'
import {
  buildProjectsMcpServerWithRegistry,
  buildProjectsOperatorClient,
} from './server.js'
import { withSessionActivity } from './agent-session-tools.js'
import { callOperation } from './test-support/operations.js'

/**
 * The operations behind the gateway, shaped like a `tools/list` result: the
 * name, description, input schema and annotations each operation registers.
 */
function listOperations(registry: OperationRegistry) {
  return {
    tools: registry.list().map((op) => ({
      name: op.registeredName,
      description: op.description,
      inputSchema: (
        op.inputSchema['~standard'] as unknown as {
          jsonSchema: { input(options: unknown): unknown }
        }
      ).jsonSchema.input({ target: 'draft-2020-12' }) as {
        type: string
        properties?: Record<string, unknown>
        required?: string[]
      },
      annotations: op.annotations,
    })),
  }
}

describe('server', () => {
  const { client: operatorClient } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the Projects API URL and recovery command when token exchange returns 402', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response('hosting quota', { status: 402 })
    )
    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      buildProjectsOperatorClient(config)
    )
    const result = await callOperation(registry, 'project.list', {})
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({
      error: {
        code: 'projects/api-unavailable',
        message: expect.stringContaining(
          `876 Projects API at ${config.apiUrl} is unavailable (402 payment/quota)`
        ),
      },
    })
    expect(result.content[0]).toMatchObject({
      text: expect.stringContaining('eight76 login --url <url>'),
    })
  })

  it('does not advertise archive settings in policy tools by default', async () => {
    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )
    const tools = listOperations(registry).tools.filter((tool) =>
      tool.name.startsWith('development_policy.')
    )
    expect(tools).not.toHaveLength(0)
    expect(JSON.stringify(tools)).not.toMatch(/transcript|trace/i)
  })

  it('attests agent identity for Issue mutations instead of impersonating the sponsoring human', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: mockIssue, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = buildProjectsOperatorClient({
      ...config,
      delegationToken: 'pjdt_test',
      principal: {
        role: 'worker',
        grant: { executionId: 'aiexec_test' },
        capabilities: null,
        expiresAt: 9999999999,
      },
    })
    await client.issues.update(config.organizationId, mockIssue.identifier, {
      priority: 'high',
    })
    const headers = new Headers(fetch.mock.calls[0][1]?.headers)
    expect(headers.get('x-issue-actor-type')).toBe('agent')
    expect(headers.get('x-issue-actor-id')).toBe('aiexec_test')
  })

  it('attributes agent writes to the calling agent session when no worker principal is bound', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: mockIssue, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = buildProjectsOperatorClient({
      ...config,
      connectCredential: {
        headersFor: async () => ({
          data: { authorization: 'Bearer connect_test' },
          error: null,
        }),
      },
    })
    await withSessionActivity('agex_session', () =>
      client.issues.update(config.organizationId, mockIssue.identifier, {
        priority: 'high',
      })
    )
    const issueCall = fetch.mock.calls.find(([url]) =>
      String(url).includes(`/issues/${mockIssue.identifier}`)
    )
    const headers = new Headers(issueCall?.[1]?.headers)
    expect(headers.get('x-issue-actor-type')).toBe('agent')
    expect(headers.get('x-issue-actor-id')).toBe('agex_session')
  })

  it('builds server with instructions, six gateway tools and all catalog operations', async () => {
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    expect(client.getInstructions()).toBe(buildServerInstructions())
    expect(
      (await client.listTools()).tools.map((tool) => tool.name).sort()
    ).toEqual([
      'projects_context',
      'projects_describe',
      'projects_read',
      'projects_session',
      'projects_workflow',
      'projects_write',
    ])
    const expectedOperations = Object.keys(OPERATION_CATALOG).sort()
    const toolsRes = listOperations(registry)
    expect(toolsRes.tools.length).toBe(expectedOperations.length)
    expect(toolsRes.tools.map((tool) => tool.name).sort()).toEqual(
      expectedOperations
    )

    await client.close()
    await server.close()
  })

  it('registers accurate annotations on each operation', async () => {
    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )
    const toolsRes = listOperations(registry)
    const toolMap = new Map(toolsRes.tools.map((tool) => [tool.name, tool]))

    const readOnlyTools = [
      'github_issue.preview',
      'github_issue.get',
      'workspace.get',
      'project.list',
      'project.get',
      'context.project',
      'issue.list',
      'issue.get',
      'issue_dependency.list',
      'issue.get_brief',
      'issue_development_link.list',
      'issue_comment.list',
      'issue.history',
      'label.list',
      'work_item_type.list',
      'workflow_state.list',
      'goal.list',
      'goal.list',
      'goal.get',
      'cycle.list',
      'cycle.get',
      'task_list.list',
      'time_entry.list',
      'time_summary.get',
      'report.get_work',
      'report.get_health',
      'report.get_time',
      'report.get_budget_variance',
      'report.get_workload',
      'template.list',
      'template.get',
      'custom_module.list',
      'custom_record.list',
      'custom_record.get',
      'activity.list',
      'repository.list',
      'repository.get',
      'run.list',
      'run.get',
      'context.run',
      'context.handoff',
      'run_step.list',
      'run_step.get',
      'brief.list',
      'brief.get',
      'decision.list',
      'decision.get',
      'acceptance_criteria.list',
      'acceptance_criteria.get',
    ]

    for (const name of readOnlyTools) {
      const tool = toolMap.get(name)
      expect(tool, `tool ${name} should exist`).toBeDefined()
      expect(tool?.annotations?.readOnlyHint, `${name} readOnlyHint`).toBe(true)
      expect(
        tool?.annotations?.destructiveHint,
        `${name} destructiveHint`
      ).toBe(false)
      expect(tool?.annotations?.idempotentHint, `${name} idempotentHint`).toBe(
        true
      )
      expect(tool?.annotations?.openWorldHint, `${name} openWorldHint`).toBe(
        name.startsWith('github_')
      )
    }

    const briefContext = toolMap.get('context.assignment')
    expect(briefContext?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    })

    const creationTools = [
      'project.create',
      'issue.create',
      'issue_comment.create',
      'label.create',
      'capture.create',
      'capture.promote',
      'issue_development_link.create',
      'time_entry.create',
      'repositories.create',
      'run.create',
      'run_step.create',
      'brief.create',
      'decision.create',
      'execution.create',
      'execution.report',
      'verification.create',
      'acceptance_criteria.create',
    ]
    for (const name of creationTools) {
      const tool = toolMap.get(name)
      expect(tool, `tool ${name} should exist`).toBeDefined()
      expect(tool?.annotations?.readOnlyHint, `${name} readOnlyHint`).toBe(
        false
      )
      expect(
        tool?.annotations?.destructiveHint,
        `${name} destructiveHint`
      ).toBe(false)
      expect(tool?.annotations?.idempotentHint, `${name} idempotentHint`).toBe(
        false
      )
      expect(tool?.annotations?.openWorldHint, `${name} openWorldHint`).toBe(
        false
      )
    }

    const updateTools = [
      'project.update',
      'issue.update',
      'repositories.update',
      'run.update',
      'run.complete',
      'run_step.update',
      'run_step.delete',
      'brief.update',
      'brief.delete',
      'decision.update',
      'execution.update',
      'execution_report.create',
      'verification.update',
      'acceptance_criteria.update',
      'acceptance_criteria.delete',
      'goal.delete',
    ]
    for (const name of updateTools) {
      const tool = toolMap.get(name)
      expect(tool, `tool ${name} should exist`).toBeDefined()
      expect(tool?.annotations?.readOnlyHint, `${name} readOnlyHint`).toBe(
        false
      )
      expect(
        tool?.annotations?.destructiveHint,
        `${name} destructiveHint`
      ).toBe(true)
      expect(tool?.annotations?.idempotentHint, `${name} idempotentHint`).toBe(
        false
      )
      expect(tool?.annotations?.openWorldHint, `${name} openWorldHint`).toBe(
        false
      )
    }

    for (const name of [
      'github_issue.publish',
      'github_issue.link',
      'github_issue.refresh',
      'github_issue.update',
      'github_issue.unlink',
    ]) {
      expect(toolMap.get(name)?.annotations?.readOnlyHint).toBe(false)
      expect(toolMap.get(name)?.annotations?.openWorldHint).toBe(true)
    }
  })

  it('registers an inputSchema for every operation with rich metadata', async () => {
    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )
    const toolsRes = listOperations(registry)
    const expectedCount = Object.keys(OPERATION_CATALOG).length

    expect(toolsRes.tools.length).toBe(expectedCount)
    expect(new Set(toolsRes.tools.map((tool) => tool.name)).size).toBe(
      expectedCount
    )

    for (const tool of toolsRes.tools) {
      expect(tool.inputSchema, `${tool.name} inputSchema`).toBeDefined()
      expect(tool.inputSchema.type, `${tool.name} inputSchema.type`).toBe(
        'object'
      )
      expect(
        tool.description?.trim().length,
        `${tool.name} description`
      ).toBeGreaterThan(40)

      const properties = (tool.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >
      const propNames = Object.keys(properties)
      expect(propNames).not.toContain('organizationId')
      expect(propNames).not.toContain('organization_id')
      expect(propNames).not.toContain('orgId')

      for (const [paramName, paramSchema] of Object.entries(properties)) {
        expect(paramName.length).toBeGreaterThan(0)
        expect(
          paramSchema.description,
          `${tool.name}.${paramName} description`
        ).toBeDefined()
        expect(String(paramSchema.description).trim().length).toBeGreaterThan(0)
      }

      for (const required of tool.inputSchema.required ?? []) {
        expect(propNames).toContain(required)
      }
    }

    const toolMap = new Map(toolsRes.tools.map((tool) => [tool.name, tool]))

    const issuesList = toolMap.get('issue.list')
    const issuesListProps = (issuesList?.inputSchema.properties ??
      {}) as Record<string, Record<string, unknown>>
    expect(issuesListProps.status?.enum).toBeUndefined()
    expect(issuesListProps.status?.description).toContain(
      'configured workflow-state key'
    )
    expect(issuesListProps.status?.description).toContain(
      'resource workflow_state action list'
    )

    const issueCreate = toolMap.get('issue.create')
    const issueCreateProps = (issueCreate?.inputSchema.properties ??
      {}) as Record<string, Record<string, unknown>>
    expect(issueCreateProps.priority?.enum).toEqual([
      'urgent',
      'high',
      'medium',
      'low',
      'none',
    ])
    expect(issueCreate?.description).toContain('configured WorkItemTypes')

    expect(buildServerInstructions()).toContain('it never blocks your work')

    for (const name of ['issue.create', 'issue.update']) {
      const tool = toolMap.get(name)
      const props = (tool?.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >
      expect(props.status?.enum).toBeUndefined()
      expect(props.typeKey?.type).toBe('string')
      expect(props.goalId).toBeDefined()
      expect(props.customFields?.type).toBe('array')
    }

    for (const name of ['project.create', 'project.update']) {
      const tool = toolMap.get(name)
      const props = (tool?.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >
      expect(props.defaultWorkItemTypeId).toBeDefined()
      expect(props.defaultWorkItemTypeId?.description).toContain(
        'resource work_item_type action list'
      )
    }

    const workItemTypes = toolMap.get('work_item_type.list')
    const workflowStates = toolMap.get('workflow_state.list')
    const goals = toolMap.get('goal.list')
    expect(workItemTypes?.inputSchema.properties).toEqual({})
    expect(workflowStates?.inputSchema.properties).toHaveProperty('teamId')
    expect(goals?.inputSchema.properties).toHaveProperty('projectId')

    const issueComments = toolMap.get('issue_comment.list')
    expect(issueComments?.inputSchema.properties).toHaveProperty('issue')
    expect(issueComments?.description).toContain('oldest first')

    const issueGet = toolMap.get('issue.get')
    const issueGetProps = (issueGet?.inputSchema.properties ?? {}) as Record<
      string,
      Record<string, unknown>
    >
    expect(issueGet?.inputSchema.properties).toHaveProperty('issue')
    expect(issueGetProps.includeComments?.type).toBe('boolean')
    expect(issueGet?.description).toContain('configured workflow state')
    expect(issueGet?.description).toContain('custom-field values')
  })

  it('returns structured content alongside text for registered tools', async () => {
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
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_test_123/issues',
      },
      error: null,
    })

    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )

    const result = await callOperation(registry, 'workspace.get', {})

    expect(result.isError).toBeFalsy()
    expect(result.content[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('Tenant: org_test_123'),
    })
    expect(result.structuredContent).toEqual({
      tenant: mockTenant,
      projects: [{ project: mockProject, openIssueCount: 0 }],
    })
  })

  it('returns expected application errors without structured success data', async () => {
    vi.spyOn(operatorClient.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-not-found',
        message: 'Issue not found: NOTFOUND-99',
      },
    })

    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )

    const result = await callOperation(registry, 'issue.get', {
      issue: 'NOTFOUND-99',
    })

    expect(result.isError).toBe(true)
    expect(result.structuredContent).toEqual({
      error: {
        code: 'projects/issue-not-found',
        message: 'Issue not found: NOTFOUND-99',
      },
    })
    expect(result.content[0]).toEqual({
      type: 'text',
      text: 'Error [projects/issue-not-found]: Issue not found: NOTFOUND-99',
    })
  })

  it('masks unexpected exceptions from MCP clients', async () => {
    const privateDetail = 'database password appeared in an exception'
    vi.spyOn(operatorClient.projects, 'list').mockRejectedValue(
      new Error(privateDetail)
    )
    const errorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operatorClient
    )

    const result = await callOperation(registry, 'project.list', {})

    expect(result.isError).toBe(true)
    expect(result.structuredContent).toEqual({
      error: {
        code: 'internal/tool-error',
        message:
          'The Projects MCP tool failed unexpectedly. Check the server logs for details.',
      },
    })
    expect(result.content[0]).toEqual({
      type: 'text',
      text: 'Error [internal/tool-error]: The Projects MCP tool failed unexpectedly. Check the server logs for details.',
    })
    expect(JSON.stringify(result)).not.toContain(privateDetail)
    expect(errorSpy).toHaveBeenCalledWith(
      '876 Projects MCP unexpected tool error:',
      privateDetail
    )
  })
})
