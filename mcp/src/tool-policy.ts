import type { AgentCapability } from '@876/projects/agent-authority'

/**
 * Canonical MCP authorization policy registry (single source of truth).
 *
 * Every tool visible on the reduced worker/orchestrator surfaces is declared
 * here exactly once with its access mode, required capability, presenting
 * profiles, and — for scoped writes — how the handler resolves the
 * authoritative target. The profile tool sets, the capability mapping, and
 * the authorization tests all derive from this registry, so the three cannot
 * drift independently.
 *
 * Conventions:
 * - `profiles` lists the reduced profiles that present the tool. The full
 *   profile always presents every registered tool.
 * - Worker-visible writes MUST declare either `resource` (the resolved
 *   target the grant is checked against) or `unscoped` with a reason.
 * - Orchestrator-only writes MAY omit `resource` when the operation is
 *   genuinely structural (creation without a prior target).
 * - Tools registered only on the full surface (GitHub, harness sessions,
 *   time tracking, custom records, …) stay scope-gated until adopted here.
 */
export type McpPolicyProfile = 'agent' | 'worker' | 'orchestrator' | 'minimal'

export interface McpToolPolicyEntry {
  access: 'read' | 'write'
  capability: AgentCapability
  profiles: readonly McpPolicyProfile[]
  /** How the handler resolves the authoritative target before authorizing. */
  resource?: string
  /** Why a worker-visible write legitimately has no target. */
  unscoped?: string
}

const WORKER_PROFILES: readonly McpPolicyProfile[] = ['worker', 'orchestrator']
const MINIMAL_PROFILES: readonly McpPolicyProfile[] = [
  'worker',
  'orchestrator',
  'minimal',
]

function read(
  capability: AgentCapability,
  profiles: readonly McpPolicyProfile[] = WORKER_PROFILES
): McpToolPolicyEntry {
  return { access: 'read', capability, profiles }
}

function workerWrite(
  capability: AgentCapability,
  resource: string,
  profiles: readonly McpPolicyProfile[] = WORKER_PROFILES
): McpToolPolicyEntry {
  return {
    access: 'write',
    capability,
    profiles,
    resource,
  }
}

function workerWriteUnscoped(
  capability: AgentCapability,
  unscoped: string
): McpToolPolicyEntry {
  return {
    access: 'write',
    capability,
    profiles: ['worker', 'orchestrator'],
    unscoped,
  }
}

function orchestratorWrite(
  capability: AgentCapability,
  resource?: string
): McpToolPolicyEntry {
  return {
    access: 'write',
    capability,
    profiles: ['orchestrator'],
    ...(resource ? { resource } : {}),
  }
}

function orchestratorRead(capability: AgentCapability): McpToolPolicyEntry {
  return read(capability, ['orchestrator'])
}

function withAgent(entry: McpToolPolicyEntry): McpToolPolicyEntry {
  return { ...entry, profiles: ['agent', ...entry.profiles] }
}

export const MCP_TOOL_POLICY: Record<string, McpToolPolicyEntry> = {
  code_pull_request_get: withAgent(read('issue.read')),
  code_branch_name_get: withAgent(read('issue.read')),
  github_repositories_list: withAgent(read('projects.read')),
  code_branch_create: orchestratorWrite('issue.update', 'Issue branch'),
  code_reconcile: orchestratorWrite('run.update', 'Pull request'),
  agent_routing_get: orchestratorRead('execution.delegate'),
  agent_routing_config: orchestratorWrite(
    'policy.manage',
    'Organization routing policy'
  ),
  route_health_list: read('projects.read', ['agent', 'orchestrator']),
  delegate: withAgent(
    workerWriteUnscoped(
      'execution.delegate',
      'creates or reuses a brief and starts a delegated execution'
    )
  ),
  delegation_status: withAgent(read('execution.self.read')),
  delegation_wait: withAgent(read('execution.self.read')),
  delegation_cancel: withAgent(
    workerWrite(
      'execution.delegate',
      'args.taskId must identify a child execution launched by the caller'
    )
  ),
  access_request: {
    access: 'write',
    capability: 'execution.self.read',
    profiles: ['agent', 'worker', 'orchestrator', 'minimal'],
    resource: 'Authenticated execution',
  },
  access_request_get: read('execution.self.read', [
    'agent',
    'worker',
    'orchestrator',
    'minimal',
  ]),
  access_grant: orchestratorWrite(
    'execution.delegate',
    'Direct child access request'
  ),
  delegation_prepare: orchestratorWrite(
    'execution.delegate',
    'Caller Run, task, Brief and issue'
  ),
  delegation_bind: orchestratorWrite(
    'execution.delegate',
    'Direct child execution'
  ),
  delegation_runtime_update: orchestratorWrite(
    'execution.delegate',
    'Direct child execution'
  ),
  worker_delegate: orchestratorWrite(
    'execution.delegate',
    'Caller Run, task, Brief and issue'
  ),
  dispatch_enqueue: orchestratorWrite(
    'execution.delegate',
    'Caller Run, task, Brief and issue'
  ),
  dispatch_list: orchestratorRead('run.read'),
  dispatch_retry: orchestratorWrite(
    'execution.delegate',
    'Blocked item owned by the caller'
  ),
  dispatch_start: orchestratorWrite('execution.delegate', 'Caller Run'),
  dispatch_config: orchestratorWrite('run.update', 'Caller Run'),
  session_start: {
    access: 'write',
    capability: 'session.start',
    profiles: ['agent', 'orchestrator'],
    unscoped: 'Creates a session',
  },
  session_update: {
    access: 'write',
    capability: 'execution.self.write',
    profiles: ['agent', 'worker', 'orchestrator', 'minimal'],
    resource: 'Session id',
  },
  session_end: {
    access: 'write',
    capability: 'execution.self.write',
    profiles: ['agent', 'worker', 'orchestrator', 'minimal'],
    resource: 'Session id',
  },
  sessions_list: read('execution.self.read', [
    'agent',
    'worker',
    'orchestrator',
    'minimal',
  ]),
  orchestration_status: read('execution.self.read', ['agent', 'orchestrator']),
  docs_check: {
    access: 'write',
    capability: 'documentation.read',
    profiles: ['agent', 'worker', 'orchestrator'],
    resource: 'Project profile',
  },
  docs_write: {
    access: 'write',
    capability: 'documentation.manage',
    profiles: ['agent', 'orchestrator'],
    resource: 'Project',
  },
  docs_init: {
    access: 'write',
    capability: 'documentation.manage',
    profiles: ['agent', 'orchestrator'],
    resource: 'Project',
  },
  goal_get: read('projects.read', ['agent', 'orchestrator']),
  goals_list: read('projects.read', ['agent', 'orchestrator']),
  authorization_record: orchestratorWrite('work.prepare'),
  guidance_resolve: withAgent(read('projects.read', MINIMAL_PROFILES)),
  guidance_get: withAgent(read('projects.read', MINIMAL_PROFILES)),
  // ---- Worker surface: reads ----
  planning_capabilities_get: read('projects.read'),
  plan_exhibit_describe: read('projects.read'),
  development_policy_get: read('projects.read'),
  issue_get: withAgent(read('issue.read', MINIMAL_PROFILES)),
  issue_comments: read('issue.read'),
  // Joining records an attempt (a write) but only needs read authority, so
  // assignment retrieval stays fail-open for workers with read-only grants.
  brief_context: withAgent({
    ...read('run.read', MINIMAL_PROFILES),
    access: 'write',
    resource: 'Brief',
  }),
  issue_plan_get: read('run.read'),
  run_steps_list: read('run.read', MINIMAL_PROFILES),
  decisions_list: read('run.read', MINIMAL_PROFILES),
  execution_context: read('execution.self.read', MINIMAL_PROFILES),
  execution_timeline_get: read('execution.self.read', MINIMAL_PROFILES),
  execution_turns_list: read('execution.self.read', MINIMAL_PROFILES),
  execution_items_list: read('execution.self.read', MINIMAL_PROFILES),
  execution_rollup_get: read('execution.self.read', MINIMAL_PROFILES),
  execution_reports_list: withAgent(read('run.read')),
  ai_catalog_models_list: read('projects.read'),
  ai_catalog_model_get: read('projects.read'),
  ai_catalog_harnesses_list: read('projects.read'),
  ai_catalog_harness_get: read('projects.read'),
  ai_catalog_runtime_options_get: read('projects.read'),
  ai_catalog_attribution_resolve: read('projects.read'),
  software_entities_list: read('software.read'),
  software_entity_get: read('software.read'),
  software_context: read('software.read'),

  docs_collect_reference: orchestratorWrite(
    'documentation.manage',
    'authorize args.projectId against the project grant'
  ),
  docs_annotate_error: orchestratorWrite(
    'documentation.manage',
    'authorize args.projectId against the project grant'
  ),

  change_tour_get: read('run.read'),

  // ---- Worker surface: writes (scoped unless noted) ----

  issue_comment: withAgent(
    workerWrite(
      'issue.comment.write',
      'resolve args.issue ref to the authoritative issue id, then authorize the issue dimension',
      MINIMAL_PROFILES
    )
  ),
  capture_create: workerWriteUnscoped(
    'followup.propose',
    'append-only proposal; creates no mutation on an existing target'
  ),
  run_steps_update: withAgent(
    workerWrite(
      'issue.progress.write',
      'retrieve args.step and authorize its authoritative step.runId',
      MINIMAL_PROFILES
    )
  ),
  decisions_create: withAgent(
    workerWrite(
      'decision.propose',
      'authorize args.run against the run grant',
      MINIMAL_PROFILES
    )
  ),
  phase_note_add: workerWriteUnscoped(
    'delivery.self.create',
    'append-only handoff note on a plan phase; mutates no existing record'
  ),
  verification_create: withAgent(
    workerWrite(
      'verification.self.create',
      'authorize args.run and require args.executionId to equal the caller',
      MINIMAL_PROFILES
    )
  ),
  verification_update: workerWrite(
    'verification.self.update',
    'retrieve args.check and authorize its check.runId plus check.executionId ownership',
    MINIMAL_PROFILES
  ),
  execution_update: workerWrite(
    'execution.self.write',
    'args.execution must equal the authenticated caller execution',
    MINIMAL_PROFILES
  ),
  execution_delegate: workerWrite(
    'execution.delegate',
    'args.parentExecutionId must equal the caller; child inherits the parent run within delegation depth and grant scope',
    MINIMAL_PROFILES
  ),
  execution_report_submit: withAgent(
    workerWrite(
      'execution.self.write',
      'args.execution must equal the authenticated caller execution',
      MINIMAL_PROFILES
    )
  ),
  issue_development_link: workerWrite(
    'development_link.create.assigned',
    'resolve args.ref to the authoritative issue id, then authorize the issue dimension'
  ),

  // ---- Orchestrator extras: reads ----
  workspace_get: orchestratorRead('projects.read'),
  projects_list: orchestratorRead('projects.read'),
  project_get: orchestratorRead('projects.read'),
  project_overview_get: orchestratorRead('projects.read'),
  issues_list: withAgent(orchestratorRead('issue.read')),
  issue_dependencies_list: orchestratorRead('issue.read'),
  plans_list: orchestratorRead('documentation.read'),
  plan_get: orchestratorRead('documentation.read'),
  plan_history: orchestratorRead('documentation.read'),
  plan_export: orchestratorRead('documentation.read'),
  plan_artifact_get: orchestratorRead('documentation.read'),
  plan_artifact_resolve: orchestratorRead('documentation.read'),
  plan_feedback_list: orchestratorRead('documentation.read'),
  plan_phases_list: orchestratorRead('documentation.read'),
  // Workers read phase notes to pick up where another agent stopped.
  phase_notes_list: read('run.read'),
  // Computed draft for docs; stores nothing.
  phase_docs_draft: read('run.read'),
  work_context_get: orchestratorRead('run.read'),
  runs_list: orchestratorRead('run.read'),
  issue_delivery_projection: read('issue.read'),
  runs_get: orchestratorRead('run.read'),
  briefs_list: withAgent(orchestratorRead('run.read')),
  briefs_get: withAgent(orchestratorRead('run.read')),
  decisions_get: orchestratorRead('run.read'),
  execution_report_get: withAgent(read('run.read')),
  issue_development_links: orchestratorRead('issue.read'),
  acceptance_criteria_list: orchestratorRead('issue.read'),
  acceptance_criteria_get: orchestratorRead('issue.read'),
  repositories_list: orchestratorRead('projects.read'),
  repositories_get: orchestratorRead('projects.read'),

  // ---- Orchestrator extras: writes ----
  issue_create: withAgent(orchestratorWrite('issue.create')),
  issue_update: withAgent(
    workerWrite('issue.transition.assigned', 'resolved assigned issue')
  ),
  issue_dependency_create: orchestratorWrite(
    'issue.update',
    'structural issue-graph mutation'
  ),
  issue_mark_duplicate: orchestratorWrite(
    'issue.update',
    'args.issue identifies the duplicate issue'
  ),
  development_reconciliation_candidates: orchestratorRead('run.read'),
  development_reconcile: workerWrite(
    'run.reconcile.self',
    'authorize args.projectId and args.input.runId against the grant',
    MINIMAL_PROFILES
  ),
  initiatives_list: read('projects.read', ['agent', 'orchestrator']),
  initiative_get: read('projects.read', ['agent', 'orchestrator']),
  initiative_create: orchestratorWrite('goal.manage', undefined),
  initiative_update: orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  initiative_project_attach: orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  initiative_project_detach: orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  initiative_update_create: orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  project_update_list: read('projects.read', ['agent', 'orchestrator']),
  project_update_draft_context: read('projects.read', [
    'agent',
    'orchestrator',
  ]),
  project_resources_list: read('projects.read', ['agent', 'orchestrator']),
  project_update_create: orchestratorWrite(
    'goal.manage',
    'Project named by args.project'
  ),
  project_resource_create: orchestratorWrite(
    'goal.manage',
    'Project named by args.project'
  ),
  goal_create: withAgent(orchestratorWrite('goal.manage')),
  goal_update: withAgent(orchestratorWrite('goal.manage')),
  plan_create: withAgent(
    orchestratorWrite(
      'documentation.manage',
      'draft planning documents live over plans, not runs'
    )
  ),
  plan_update: withAgent(orchestratorWrite('documentation.manage')),
  plan_artifact_create: orchestratorWrite('documentation.manage'),
  plan_artifact_upload: orchestratorWrite('documentation.manage'),
  plan_artifact_publish: orchestratorWrite('documentation.manage'),
  plan_links_update: orchestratorWrite('documentation.manage'),
  plan_phase_create: withAgent(orchestratorWrite('documentation.manage')),
  plan_phase_update: orchestratorWrite('documentation.manage'),
  plan_coordinator_claim: orchestratorWrite(
    'documentation.manage',
    'Plan coordinator'
  ),
  plan_supersede: orchestratorWrite('documentation.manage'),

  runs_create: withAgent(orchestratorWrite('run.create')),
  runs_update: withAgent(
    orchestratorWrite('run.update', 'args.run identifies the mutated run')
  ),
  runs_complete: orchestratorWrite(
    'run.complete',
    'args.run identifies the completed run'
  ),
  issue_plan_upsert: withAgent(orchestratorWrite('run.update')),
  run_steps_create: withAgent(orchestratorWrite('run.update')),
  briefs_create: withAgent(
    orchestratorWrite('execution.delegate', 'briefs stage delegated work')
  ),
  briefs_update: withAgent(orchestratorWrite('execution.delegate')),
  run_workflow_apply: orchestratorWrite('execution.delegate'),
  execution_report_promote: orchestratorWrite('documentation.manage'),
  decisions_update: withAgent(
    orchestratorWrite(
      'decision.manage',
      'args.decision identifies the mutated decision'
    )
  ),
  development_policy_update: orchestratorWrite('policy.manage'),
  // Execution creation is orchestrator-only; workers delegate children of
  // themselves via execution_delegate instead.
  execution_create: orchestratorWrite('execution.create'),
  delegation_token_create: orchestratorWrite(
    'execution.manage',
    'args.execution identifies the credentialed execution'
  ),
  delegation_token_revoke: orchestratorWrite('execution.manage'),
  software_entity_upsert: orchestratorWrite(
    'software.manage',
    'args Ref identifies the upserted software entity'
  ),
  software_structural_seed: orchestratorWrite(
    'software.manage',
    'args.seed.application.key identifies the seeded application anchor'
  ),
}

/** Tools presented on the worker surface, derived from the registry. */
export function workerPolicyTools(): string[] {
  return [
    'issue_get',
    'issue_comments',
    'access_request',
    'access_request_get',
    'brief_context',
    'session_update',
    'session_end',
    'sessions_list',
    'docs_check',
    'execution_report_submit',
    'execution_reports_list',
    'execution_report_get',
    'guidance_resolve',
    'guidance_get',
    'phase_note_add',
    'phase_notes_list',
    'phase_docs_draft',
    'delegate',
    'delegation_status',
    'delegation_wait',
    'delegation_cancel',
  ]
}

/** Tools on the minimal worker surface, derived from the registry. */
export function minimalPolicyTools(): string[] {
  return Object.entries(MCP_TOOL_POLICY)
    .filter(([, entry]) => entry.profiles.includes('minimal'))
    .map(([tool]) => tool)
}

/** Tools added by the orchestrator surface, derived from the registry. */
export function orchestratorPolicyExtras(): string[] {
  return Object.entries(MCP_TOOL_POLICY)
    .filter(
      ([tool, entry]) =>
        entry.profiles.includes('orchestrator') &&
        !workerPolicyTools().includes(tool)
    )
    .map(([tool]) => tool)
}

export function agentPolicyTools(): string[] {
  return Object.entries(MCP_TOOL_POLICY)
    .filter(([, entry]) => entry.profiles.includes('agent'))
    .map(([name]) => name)
}
