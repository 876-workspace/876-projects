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
} from './handlers.test-fixtures'
import { buildServerInstructions } from './vocabulary-instructions'
import { buildProjectsMcpServer, createProjectsOperatorClient } from './server'

describe('server', () => {
  const { client: operatorClient } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('attests agent identity for Issue mutations instead of impersonating the sponsoring human', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: mockIssue, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = createProjectsOperatorClient({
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

  it('builds server with instructions and registers all 164 tools', async () => {
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const toolsRes = await client.listTools()

    expect(client.getInstructions()).toBe(buildServerInstructions())
    expect(toolsRes.tools.length).toBe(164)
    expect(toolsRes.tools.map((tool) => tool.name).sort()).toEqual(
      [
        'acceptance_criteria_create',
        'acceptance_criteria_delete',
        'acceptance_criteria_get',
        'acceptance_criteria_list',
        'acceptance_criteria_update',
        'activity_list',
        'authorization_record',
        'execution_context',
        'execution_runtime_guidance',
        'execution_runtime_state_get',
        'execution_items_list',
        'execution_rollup_get',
        'execution_timeline_get',
        'execution_turns_list',
        'execution_create',
        'execution_delegate',
        'delegation_token_create',
        'delegation_token_revoke',
        'execution_report',
        'execution_report_get',
        'execution_report_submit',
        'execution_reports_list',
        'execution_update',
        'ai_catalog_attribution_resolve',
        'ai_catalog_harness_get',
        'ai_catalog_harnesses_list',
        'ai_catalog_model_get',
        'ai_catalog_models_list',
        'ai_catalog_runtime_options_get',
        'capture_create',
        'capture_develop_into_plan',
        'capture_promote',
        'captures_list',
        'custom_modules_list',
        'custom_record_get',
        'custom_records_list',
        'cycle_get',
        'cycles_list',
        'change_tour_get',
        'development_reconcile',
        'development_context',
        'development_policy_adopt_v2',
        'development_policy_get',
        'development_policy_update',
        'development_work_prepare',
        'delivery_live_scopes_list',
        'development_reconciliation_candidates',
        'development_resume',
        'development_session_start',
        'discussion_get',
        'docs_apply',
        'docs_document_area',
        'docs_check',
        'docs_write',
        'docs_collect_reference',
        'docs_annotate_error',
        'docs_context',
        'discussion_posts_list',
        'discussions_list',
        'github_issue_get',
        'guidance_resolve',
        'guidance_get',
        'github_issue_link',
        'github_issue_preview',
        'github_issue_publish',
        'github_issue_refresh',
        'github_issue_unlink',
        'github_issue_update',
        'harness_sessions_complete',
        'harness_sessions_create_or_resume',
        'harness_sessions_get',
        'brief_context',
        'briefs_create',
        'briefs_delete',
        'briefs_get',
        'briefs_list',
        'briefs_update',
        'run_context',
        'decisions_create',
        'decisions_get',
        'decisions_list',
        'decisions_update',
        'run_handoff',
        'issue_plan_get',
        'issue_plan_history',
        'issue_plan_upsert',
        'runs_complete',
        'runs_create',
        'runs_get',
        'runs_list',
        'runs_update',
        'run_steps_create',
        'run_steps_delete',
        'run_steps_get',
        'run_steps_list',
        'run_steps_update',
        'run_tasks_create',
        'run_tasks_list',
        'run_tasks_sync',
        'issue_brief',
        'issue_comment',
        'issue_comments',
        'issue_create',
        'issue_dependencies_list',
        'issue_dependency_create',
        'issue_delivery_projection',
        'issue_development_link',
        'issue_development_links',
        'issue_events',
        'issue_get',
        'issue_update',
        'issues_list',
        'label_create',
        'labels_list',
        'milestone_create',
        'milestone_get',
        'milestone_update',
        'milestones_list',
        'observer_status_get',
        'plan_artifact_create',
        'plan_artifact_get',
        'plan_artifact_publish',
        'plan_artifact_resolve',
        'plan_artifact_upload',
        'plan_create',
        'plan_export',
        'plan_get',
        'plan_history',
        'plan_links_update',
        'plan_supersede',
        'plan_update',
        'planning_capabilities_get',
        'plans_list',
        'project_create',
        'project_get',
        'project_update',
        'projects_list',
        'report_budget_variance',
        'report_health',
        'report_time',
        'report_work',
        'report_workload',
        'repositories_create',
        'repositories_get',
        'repositories_list',
        'repositories_update',
        'record_attachment_get',
        'record_attachments_list',
        'software_context',
        'software_entities_list',
        'software_entity_get',
        'software_entity_upsert',
        'software_structural_seed',
        'task_lists_list',
        'template_get',
        'templates_list',
        'time_entries_list',
        'time_entry_create',
        'time_summary',
        'verification_create',
        'verification_update',
        'work_item_types_list',
        'workflow_states_list',
        'workspace_get',
      ].sort()
    )

    await client.close()
    await server.close()
  })

  it('loads a bounded worker profile without administrative writes', async () => {
    const server = buildProjectsMcpServer(
      { ...config, profile: 'worker' },
      operatorClient
    )
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = new Client({ name: 'worker-test', version: '1.0.0' })
    await client.connect(clientTransport)
    const names = (await client.listTools()).tools.map((tool) => tool.name)
    expect(names.length).toBeLessThanOrEqual(46)
    expect(names).toContain('brief_context')
    expect(names).toContain('development_reconcile')
    expect(names).toContain('execution_runtime_state_get')
    expect(names).not.toContain('issue_update')
    expect(names).not.toContain('project_create')
    await client.close()
    await server.close()
  })

  it('advertises accurate annotations on each tool', async () => {
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const toolsRes = await client.listTools()
    const toolMap = new Map(toolsRes.tools.map((tool) => [tool.name, tool]))

    const readOnlyTools = [
      'github_issue_preview',
      'github_issue_get',
      'workspace_get',
      'projects_list',
      'project_get',
      'issues_list',
      'issue_get',
      'issue_dependencies_list',
      'issue_brief',
      'issue_development_links',
      'issue_comments',
      'issue_events',
      'labels_list',
      'work_item_types_list',
      'workflow_states_list',
      'milestones_list',
      'milestones_list',
      'milestone_get',
      'cycles_list',
      'cycle_get',
      'task_lists_list',
      'time_entries_list',
      'time_summary',
      'report_work',
      'report_health',
      'report_time',
      'report_budget_variance',
      'report_workload',
      'templates_list',
      'template_get',
      'custom_modules_list',
      'custom_records_list',
      'custom_record_get',
      'activity_list',
      'repositories_list',
      'repositories_get',
      'runs_list',
      'runs_get',
      'run_context',
      'run_handoff',
      'run_steps_list',
      'run_steps_get',
      'briefs_list',
      'briefs_get',
      'brief_context',
      'decisions_list',
      'decisions_get',
      'acceptance_criteria_list',
      'acceptance_criteria_get',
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

    const creationTools = [
      'project_create',
      'issue_create',
      'issue_comment',
      'label_create',
      'capture_create',
      'capture_promote',
      'issue_development_link',
      'time_entry_create',
      'repositories_create',
      'runs_create',
      'run_steps_create',
      'briefs_create',
      'decisions_create',
      'execution_create',
      'execution_report_submit',
      'verification_create',
      'acceptance_criteria_create',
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
      'project_update',
      'issue_update',
      'repositories_update',
      'runs_update',
      'runs_complete',
      'run_steps_update',
      'run_steps_delete',
      'briefs_update',
      'briefs_delete',
      'decisions_update',
      'execution_update',
      'execution_report',
      'verification_update',
      'acceptance_criteria_update',
      'acceptance_criteria_delete',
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
      'github_issue_publish',
      'github_issue_link',
      'github_issue_refresh',
      'github_issue_update',
      'github_issue_unlink',
    ]) {
      expect(toolMap.get(name)?.annotations?.readOnlyHint).toBe(false)
      expect(toolMap.get(name)?.annotations?.openWorldHint).toBe(true)
    }
    await client.close()
    await server.close()
  })

  it('advertises outputSchema and inputSchema for every tool with rich metadata', async () => {
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const toolsRes = await client.listTools()

    expect(toolsRes.tools.length).toBe(164)
    expect(new Set(toolsRes.tools.map((tool) => tool.name)).size).toBe(164)

    for (const tool of toolsRes.tools) {
      expect(tool.inputSchema, `${tool.name} inputSchema`).toBeDefined()
      expect(tool.inputSchema.type, `${tool.name} inputSchema.type`).toBe(
        'object'
      )
      expect(tool.outputSchema, `${tool.name} outputSchema`).toBeDefined()
      expect(tool.outputSchema?.type, `${tool.name} outputSchema.type`).toBe(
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

    const issuesList = toolMap.get('issues_list')
    const issuesListProps = (issuesList?.inputSchema.properties ??
      {}) as Record<string, Record<string, unknown>>
    expect(issuesListProps.status?.enum).toBeUndefined()
    expect(issuesListProps.status?.description).toContain(
      'configured workflow-state key'
    )
    expect(issuesListProps.status?.description).toContain(
      'workflow_states_list'
    )

    const issueCreate = toolMap.get('issue_create')
    const issueCreateProps = (issueCreate?.inputSchema.properties ??
      {}) as Record<string, Record<string, unknown>>
    expect(issueCreateProps.priority?.enum).toEqual([
      'none',
      'low',
      'medium',
      'high',
      'urgent',
    ])
    expect(issueCreate?.description).toContain('configured WorkItemTypes')

    const workPrepare = toolMap.get('development_work_prepare')
    expect(workPrepare?.annotations?.readOnlyHint).toBe(false)
    expect(workPrepare?.description).toContain('never creates a Run')

    expect(buildServerInstructions()).toContain(
      'Mandatory 876 Projects tracking and runtime observation'
    )
    expect(buildServerInstructions()).toContain('Reuse assignments')
    expect(buildServerInstructions()).toContain(
      'Never fabricate presence or borrow an unrelated process or execution'
    )

    const developmentSessionStart = toolMap.get('development_session_start')
    const developmentSessionStartProps = (developmentSessionStart?.inputSchema
      .properties ?? {}) as Record<string, Record<string, unknown>>
    expect(developmentSessionStartProps.workIntent).toBeDefined()
    expect(developmentSessionStartProps.trackingWarnings).toBeDefined()

    for (const name of ['issue_create', 'issue_update']) {
      const tool = toolMap.get(name)
      const props = (tool?.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >
      expect(props.status?.enum).toBeUndefined()
      expect(props.typeKey?.type).toBe('string')
      expect(props.milestoneId).toBeDefined()
      expect(props.customFields?.type).toBe('array')
    }

    for (const name of ['project_create', 'project_update']) {
      const tool = toolMap.get(name)
      const props = (tool?.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >
      expect(props.defaultWorkItemTypeId).toBeDefined()
      expect(props.defaultWorkItemTypeId?.description).toContain(
        'work_item_types_list'
      )
    }

    const workItemTypes = toolMap.get('work_item_types_list')
    const workflowStates = toolMap.get('workflow_states_list')
    const milestones = toolMap.get('milestones_list')
    expect(workItemTypes?.inputSchema.properties).toEqual({})
    expect(workflowStates?.inputSchema.properties).toEqual({})
    expect(milestones?.inputSchema.properties).toHaveProperty('projectId')

    const issueComments = toolMap.get('issue_comments')
    expect(issueComments?.inputSchema.properties).toHaveProperty('issue')
    expect(issueComments?.inputSchema.properties).toHaveProperty('ref')
    expect(issueComments?.description).toContain('oldest first')

    const issueGet = toolMap.get('issue_get')
    const issueGetProps = (issueGet?.inputSchema.properties ?? {}) as Record<
      string,
      Record<string, unknown>
    >
    expect(issueGet?.inputSchema.properties).toHaveProperty('issue')
    expect(issueGet?.inputSchema.properties).toHaveProperty('ref')
    expect(issueGetProps.includeComments?.type).toBe('boolean')
    expect(issueGet?.description).toContain('configured workflow state')
    expect(issueGet?.description).toContain('custom-field values')

    await client.close()
    await server.close()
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

    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const result = await client.callTool({
      name: 'workspace_get',
      arguments: {},
    })

    expect(result.isError).toBeFalsy()
    expect(result.content[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('Tenant: org_test_123'),
    })
    expect(result.structuredContent).toEqual({
      tenant: mockTenant,
      projects: [{ project: mockProject, openIssueCount: 0 }],
    })

    await client.close()
    await server.close()
  })

  it('returns expected application errors without structured success data', async () => {
    vi.spyOn(operatorClient.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/issue-not-found',
        message: 'Issue not found: NOTFOUND-99',
      },
    })

    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const result = await client.callTool({
      name: 'issue_get',
      arguments: { issue: 'NOTFOUND-99' },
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

    await client.close()
    await server.close()
  })

  it('masks unexpected exceptions from MCP clients', async () => {
    const privateDetail = 'database password appeared in an exception'
    vi.spyOn(operatorClient.projects, 'list').mockRejectedValue(
      new Error(privateDetail)
    )
    const errorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const result = await client.callTool({
      name: 'projects_list',
      arguments: {},
    })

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

    await client.close()
    await server.close()
  })
})
