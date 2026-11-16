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
import { instructionsForProfile } from './agent-instructions.js'
const buildServerInstructions = () => instructionsForProfile('full')
import {
  buildProjectsMcpServer,
  buildProjectsOperatorClient,
} from './server.js'

/** The gateway tools sit next to the legacy ones until the cut-over. */
const GATEWAY_TOOLS = new Set([
  'projects_context',
  'projects_read',
  'projects_write',
  'projects_describe',
  'projects_workflow',
  'projects_session',
])

const withoutGateway = <T extends { tools: { name: string }[] }>(
  res: T
): T => ({
  ...res,
  tools: res.tools.filter((tool) => !GATEWAY_TOOLS.has(tool.name)),
})

describe('server', () => {
  const { client: operatorClient } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('does not advertise archive settings in policy tools by default', async () => {
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)
    const tools = (await client.listTools()).tools.filter((tool) =>
      tool.name.startsWith('development_policy_')
    )
    expect(JSON.stringify(tools)).not.toMatch(/transcript|trace/i)
    await client.close()
    await server.close()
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

  it('builds server with instructions and registers all 229 tools', async () => {
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const toolsRes = withoutGateway(await client.listTools())

    expect(client.getInstructions()).toBe(buildServerInstructions())
    expect(toolsRes.tools.length).toBe(229)
    expect(toolsRes.tools.map((tool) => tool.name).sort()).toEqual(
      [
        'runtime_capabilities_get',
        'delegate',
        'delegation_status',
        'delegation_wait',
        'delegation_cancel',
        'access_request',
        'access_request_get',
        'access_grant',
        'agent_routing_get',
        'agent_routing_config',
        'fleet_status',
        'run_workflow_apply',
        'execution_report_promote',
        'execution_review_submit',
        'review_machine_scan',
        'escaped_defect_record',
        'review_findings_list',
        'review_quality',
        'review_patterns',
        'review_unreviewed',
        'finding_update',
        'correction_create',
        'session_start',
        'session_update',
        'session_end',
        'sessions_list',
        'goal_get',
        'goals_list',
        'acceptance_criteria_create',
        'acceptance_criteria_delete',
        'acceptance_criteria_get',
        'acceptance_criteria_list',
        'acceptance_criteria_update',
        'activity_list',
        'execution_context',
        'execution_items_list',
        'execution_rollup_get',
        'execution_timeline_get',
        'execution_turns_list',
        'execution_create',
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
        'decision_history',
        'decision_impact_get',
        'decision_references_list',
        'decision_references_update',
        'change_tour_get',
        'code_attribution_get',
        'code_branch_create',
        'code_branch_name_get',
        'code_pull_request_get',
        'code_reconcile',
        'development_policy_get',
        'development_policy_update',
        'discussion_get',
        'docs_check',
        'docs_gaps',
        'docs_write',
        'docs_init',
        'docs_collect_reference',
        'docs_annotate_error',
        'discussion_posts_list',
        'discussions_list',
        'initiative_create',
        'initiative_get',
        'initiative_project_attach',
        'initiative_project_detach',
        'initiative_update',
        'initiative_update_create',
        'initiatives_list',
        'project_resource_create',
        'project_resources_list',
        'project_update_create',
        'project_update_draft_context',
        'project_update_list',
        'github_issue_get',
        'guidance_resolve',
        'guidance_get',
        'github_issue_link',
        'github_issue_preview',
        'github_issue_publish',
        'github_issue_refresh',
        'github_issue_unlink',
        'github_issue_update',
        'github_repositories_list',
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
        'issue_brief',
        'issue_comment',
        'issue_comments',
        'issue_create',
        'issue_dependencies_list',
        'issue_dependency_create',
        'issue_dependency_delete',
        'issue_relation_create',
        'issue_relation_delete',
        'issue_delivery_projection',
        'issue_development_link',
        'issue_development_links',
        'issue_events',
        'issue_get',
        'issue_mark_duplicate',
        'issue_update',
        'issues_list',
        'label_create',
        'authorization_record',
        'development_reconcile',
        'development_reconciliation_candidates',
        'goal_create',
        'goal_update',
        'labels_list',
        'phase_note_add',
        'phase_docs_draft',
        'phase_notes_list',
        'plan_artifact_create',
        'plan_artifact_get',
        'plan_artifact_publish',
        'plan_artifact_resolve',
        'plan_artifact_upload',
        'plan_coordinator_claim',
        'plan_create',
        'plan_exhibit_describe',
        'plan_export',
        'plan_feedback_list',
        'plan_get',
        'plan_documents_list',
        'plan_document_get',
        'plan_history',
        'plan_import',
        'plan_links_update',
        'plan_phase_create',
        'plan_phase_update',
        'plan_phases_list',
        'plan_supersede',
        'plan_update',
        'planning_capabilities_get',
        'plans_list',
        'preferences_resolve',
        'project_create',
        'project_get',
        'project_overview_get',
        'project_update',
        'projects_list',
        'report_budget_variance',
        'report_delivery',
        'report_health',
        'report_shipped',
        'report_time',
        'report_work',
        'report_workload',
        'release_compare',
        'release_get',
        'release_impact',
        'release_notes_context',
        'release_notes_update',
        'release_prepare',
        'release_status',
        'release_units_list',
        'release_update',
        'change_entry_create',
        'deployment_record',
        'deployment_rollback',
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
        'usage_summary',
        'verification_create',
        'verification_update',
        'work_context_get',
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
    const names = withoutGateway(await client.listTools()).tools.map(
      (tool) => tool.name
    )
    expect(names.sort()).toEqual([
      'access_request',
      'access_request_get',
      'brief_context',
      'delegate',
      'delegation_cancel',
      'delegation_status',
      'delegation_wait',
      'docs_check',
      'docs_gaps',
      'execution_report_get',
      'execution_report_submit',
      'execution_reports_list',
      'guidance_get',
      'guidance_resolve',
      'issue_comments',
      'issue_get',
      'phase_docs_draft',
      'phase_note_add',
      'phase_notes_list',
      'session_end',
      'session_update',
      'sessions_list',
    ])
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
      'project_overview_get',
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
      'goals_list',
      'goals_list',
      'goal_get',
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

    const briefContext = toolMap.get('brief_context')
    expect(briefContext?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    })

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

    const toolsRes = withoutGateway(await client.listTools())

    expect(toolsRes.tools.length).toBe(229)
    expect(new Set(toolsRes.tools.map((tool) => tool.name)).size).toBe(229)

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
      'urgent',
      'high',
      'medium',
      'low',
      'none',
    ])
    expect(issueCreate?.description).toContain('configured WorkItemTypes')

    expect(buildServerInstructions()).toContain('876 never blocks your work')

    for (const name of ['issue_create', 'issue_update']) {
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
    const goals = toolMap.get('goals_list')
    expect(workItemTypes?.inputSchema.properties).toEqual({})
    expect(workflowStates?.inputSchema.properties).toHaveProperty('teamId')
    expect(goals?.inputSchema.properties).toHaveProperty('projectId')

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
