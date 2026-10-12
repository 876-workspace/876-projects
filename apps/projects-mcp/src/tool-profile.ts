import type { McpServer } from '@modelcontextprotocol/server'

export type ProjectsMcpProfile = 'full' | 'worker' | 'orchestrator' | 'reader'

export const WORKER_TOOLS = new Set([
  'planning_capabilities_get',
  'development_policy_get',
  'development_context',
  'development_session_start',
  'issue_get',
  'issue_comments',
  'issue_comment',
  'capture_create',
  'implementation_brief_context',
  'implementation_plan_get',
  'implementation_steps_list',
  'implementation_steps_update',
  'implementation_decisions_create',
  'implementation_decisions_list',
  'verification_check_create',
  'verification_check_update',
  'agent_execution_create',
  'agent_execution_update',
  'agent_execution_report_submit',
  'agent_execution_reports_list',
  'ai_catalog_models_list',
  'ai_catalog_model_get',
  'ai_catalog_harnesses_list',
  'ai_catalog_harness_get',
  'ai_catalog_runtime_options_get',
  'ai_catalog_attribution_resolve',
  'issue_development_link',
  'wiki_pages_list',
  'wiki_page_get',
  'wiki_page_update',
  'software_entities_list',
  'software_entity_get',
  'software_context',
  'software_entity_upsert',
  'development_reconcile',
  'change_tour_get',
])

export const ORCHESTRATOR_EXTRAS = new Set([
  'workspace_get',
  'projects_list',
  'project_get',
  'issues_list',
  'issue_create',
  'issue_update',
  'issue_dependencies_list',
  'issue_dependency_create',
  'phase_get',
  'phases_list',
  'phase_create',
  'phase_update',
  'plans_list',
  'plan_get',
  'plan_create',
  'plan_update',
  'plan_links_update',
  'development_work_prepare',
  'delivery_live_scopes_list',
  'development_reconciliation_candidates',
  'implementation_runs_list',
  'implementation_runs_get',
  'implementation_runs_create',
  'implementation_runs_update',
  'implementation_runs_complete',
  'implementation_plan_upsert',
  'implementation_steps_create',
  'implementation_briefs_create',
  'implementation_briefs_update',
  'implementation_briefs_list',
  'implementation_briefs_get',
  'implementation_decisions_get',
  'implementation_decisions_update',
  'acceptance_criteria_list',
  'acceptance_criteria_get',
  'agent_execution_report_get',
  'development_policy_update',
  'issue_development_links',
  'repositories_list',
  'repositories_get',
])

/** Filter registration so unused tool schemas never reach a worker's context. */
export function forToolProfile(
  server: McpServer,
  profile: ProjectsMcpProfile
): McpServer {
  if (profile === 'full') return server
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: { annotations?: { readOnlyHint?: boolean } },
        ...rest: unknown[]
      ) => {
        const allowed =
          profile === 'reader'
            ? definition.annotations?.readOnlyHint === true
            : WORKER_TOOLS.has(name) ||
              (profile === 'orchestrator' && ORCHESTRATOR_EXTRAS.has(name))
        if (allowed) return register(name, definition, ...rest)
      }
    },
  })
}
