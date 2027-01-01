import type {
  AgentAuthorityRole,
  AgentCapability,
} from '@876/projects/agent-authority'

/**
 * Canonical MCP authorization policy registry (single source of truth).
 *
 * Every operation is declared here once with its access mode, the capability
 * the caller must hold and, for scoped writes, how the handler resolves the
 * authoritative target. The capability mapping and the authorization tests
 * derive from this registry. There is one tool surface for every caller: who
 * may call an operation is decided by capability, never by which tools a
 * caller sees.
 *
 * Conventions:
 * - Worker-callable writes MUST declare either `resource` (the resolved
 *   target the grant is checked against) or `unscoped` with a reason.
 * - Orchestrator-only writes MAY omit `resource` when the operation is
 *   genuinely structural (creation without a prior target).
 * - Operations absent from this registry stay scope-gated until adopted here.
 */
export interface McpToolPolicyEntry {
  access: 'read' | 'write'
  capability: AgentCapability
  /**
   * Principal roles that may call the operation. Absent means every role whose
   * capability matrix holds `capability`; present narrows it further. The
   * removed profiles used to hide these operations from delegated callers, so
   * the boundary is enforced here per operation instead.
   */
  roles?: readonly AgentAuthorityRole[]
  /** Reserved for an operator, with this permission when explicitly scoped. */
  operatorPermission?: string
  /** How the handler resolves the authoritative target before authorizing. */
  resource?: string
  /** Why a worker-callable write legitimately has no target. */
  unscoped?: string
}

function read(capability: AgentCapability): McpToolPolicyEntry {
  return { access: 'read', capability }
}

function workerWrite(
  capability: AgentCapability,
  resource: string
): McpToolPolicyEntry {
  return { access: 'write', capability, resource }
}

function workerWriteUnscoped(
  capability: AgentCapability,
  unscoped: string
): McpToolPolicyEntry {
  return { access: 'write', capability, unscoped }
}

/** Only the orchestrator role, and the service key, may call the operation. */
function orchestratorOnly(entry: McpToolPolicyEntry): McpToolPolicyEntry {
  return { ...entry, roles: ['orchestrator'] }
}

/** A write whose capability alone decides which roles may call it. */
function agentWrite(
  capability: AgentCapability,
  resource?: string
): McpToolPolicyEntry {
  return {
    access: 'write',
    capability,
    ...(resource ? { resource } : {}),
  }
}

function orchestratorWrite(
  capability: AgentCapability,
  resource?: string
): McpToolPolicyEntry {
  return orchestratorOnly(agentWrite(capability, resource))
}

function orchestratorRead(capability: AgentCapability): McpToolPolicyEntry {
  return orchestratorOnly(read(capability))
}

export const MCP_TOOL_POLICY: Record<string, McpToolPolicyEntry> = {
  'cycle.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'projects.edit',
  },
  'cycle.update': {
    ...orchestratorWrite('policy.manage', 'Cycle'),
    operatorPermission: 'projects.edit',
  },
  'cycle.delete': {
    ...orchestratorWrite('policy.manage', 'Cycle'),
    operatorPermission: 'projects.edit',
  },
  'workflow_state.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'settings.edit',
  },
  'workflow_state.update': {
    ...orchestratorWrite('policy.manage', 'Workflow state'),
    operatorPermission: 'settings.edit',
  },
  'workflow_state.reorder': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'settings.edit',
  },
  'workflow_state.archive': {
    ...orchestratorWrite('policy.manage', 'Workflow state'),
    operatorPermission: 'settings.edit',
  },
  'code_attribution.get': read('issue.read'),
  'code_pull_request.get': read('issue.read'),
  'code_branch.get_name': read('issue.read'),
  'github_repository.list': read('projects.read'),
  'code_branch.create': orchestratorWrite('issue.update', 'Issue branch'),
  'code.reconcile': orchestratorWrite('run.update', 'Pull request'),
  'agent_routing.get': orchestratorRead('execution.delegate'),
  'agent_routing.config': orchestratorWrite(
    'policy.manage',
    'Organization routing policy'
  ),
  'fleet.status': read('projects.read'),
  'runtime_capabilities.get': read('projects.read'),
  'delegate.start': workerWriteUnscoped(
    'execution.delegate',
    'creates or reuses a brief and starts a delegated execution'
  ),
  'delegation.get': read('execution.self.read'),
  'delegate.wait': read('execution.self.read'),
  'delegate.cancel': workerWrite(
    'execution.delegate',
    'args.taskId must identify a child execution launched by the caller'
  ),
  'access_request.create': {
    access: 'write',
    capability: 'execution.self.read',
    resource: 'Authenticated execution',
  },
  'access_request.get': read('execution.self.read'),
  'access_request.grant': workerWrite(
    'execution.delegate',
    'Direct child access request'
  ),
  'session.start': {
    access: 'write',
    capability: 'session.start',
    unscoped: 'Creates a session',
  },
  'session.update': {
    access: 'write',
    capability: 'execution.self.write',
    resource: 'Session id',
  },
  'session.end': {
    access: 'write',
    capability: 'execution.self.write',
    resource: 'Session id',
  },
  'session.list': read('execution.self.read'),
  'session.live': read('execution.self.read'),
  'docs.check': {
    access: 'write',
    capability: 'documentation.read',
    resource: 'Project profile',
  },
  'docs_gap.list': read('documentation.read'),
  'docs_publication.list': read('documentation.read'),
  'docs_policy.get': read('documentation.read'),
  'docs_publication.get': read('documentation.read'),
  'docs_reference.list': read('documentation.read'),
  'docs_reference.get': read('documentation.read'),
  'docs_error.list': read('documentation.read'),
  'docs_error.get': read('documentation.read'),
  'docs_page.get': read('documentation.read'),
  'docs_page.search': read('documentation.read'),
  'docs_coverage.get': read('documentation.read'),
  'docs.write': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.archive': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.restore': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.delete': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.init': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'goal_comment.list': read('projects.read'),
  'goal.get': read('projects.read'),
  'goal.list': read('projects.read'),
  'member.list': read('projects.read'),
  'authorization.create': orchestratorWrite('work.prepare'),
  'context.guidance': read('projects.read'),
  'guidance.get': read('projects.read'),
  // ---- Worker-callable reads ----
  'metric.get': read('projects.read'),
  'metric.list': read('projects.read'),
  'planning_capability.get': read('projects.read'),
  'plan_exhibit.get': read('projects.read'),
  'development_policy.get': read('projects.read'),
  'issue.get': read('issue.read'),
  'issue_comment.list': read('issue.read'),
  // Joining records an attempt (a write) but only needs read authority, so
  // assignment retrieval stays fail-open for workers with read-only grants.
  'context.assignment': {
    ...read('run.read'),
    access: 'write',
    resource: 'Brief',
  },
  'issue_plan.get': read('run.read'),
  'run_step.list': read('run.read'),
  'decision.list': read('run.read'),
  'context.execution': read('execution.self.read'),
  'execution_timeline.get': read('execution.self.read'),
  'execution_turn.list': read('execution.self.read'),
  'execution_item.list': read('execution.self.read'),
  'execution_rollup.get': read('execution.self.read'),
  'execution_report.list': read('run.read'),
  'ai_catalog.search': read('projects.read'),
  'ai_catalog_family.list': read('projects.read'),
  'ai_catalog_family.get': read('projects.read'),
  'ai_catalog_developer.list': read('projects.read'),
  'ai_catalog_developer.get': read('projects.read'),
  'ai_catalog_model.list': read('projects.read'),
  'ai_catalog_model.get': read('projects.read'),
  'ai_catalog_harness.list': read('projects.read'),
  'ai_catalog_harness.get': read('projects.read'),
  'ai_catalog_runtime_options.get': read('projects.read'),
  'ai_catalog_attribution.resolve': read('projects.read'),
  'preference.get': orchestratorOnly(read('projects.read')),
  'software_entity.list': read('software.read'),
  'software_entity.get': read('software.read'),
  'context.docs': read('software.read'),
  'statement.list': read('software.read'),
  'statement.get': read('software.read'),
  'statement.history': read('software.read'),
  'statement.create': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'statement.update': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'example.list': read('software.read'),
  'example.get': read('software.read'),
  'example.create': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'example.update': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'setting.list': read('software.read'),
  'setting.get': read('software.read'),
  'setting.update': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'lifecycle.list': read('software.read'),
  'lifecycle.get': read('software.read'),
  'lifecycle.update': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'glossary_term.list': read('software.read'),
  'glossary_term.get': read('software.read'),
  'glossary_term.create': workerWrite(
    'software_change.propose',
    'authorize args.project against the project grant, or software.manage for shared terms'
  ),
  'glossary_term.update': workerWrite(
    'software_change.propose',
    'retrieve args.id and authorize its projectId, or software.manage for shared terms'
  ),
  'behaviour_change.list': read('software.read'),
  'behaviour_change.get': read('software.read'),
  'behaviour_change.create': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'behaviour_change.update': workerWrite(
    'software_change.propose',
    'authorize args.projectId against the project grant'
  ),
  'knowledge_source.list': orchestratorRead('software.manage'),
  'knowledge_source.get': orchestratorRead('software.manage'),
  'knowledge_source.update': orchestratorWrite(
    'software.manage',
    'Repository knowledge source'
  ),

  'docs.collect_reference': orchestratorWrite(
    'documentation.manage',
    'authorize args.projectId against the project grant'
  ),
  // Workers holding documentation.propose annotate as drafts (D11).
  'docs.annotate_error': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'authorize args.projectId against the project grant',
  },

  'change_tour.get': read('run.read'),

  // ---- Worker-callable writes (scoped unless noted) ----

  'issue_comment.create': workerWrite(
    'issue.comment.write',
    'resolve args.issue ref to the authoritative issue id, then authorize the issue dimension'
  ),
  'capture.create': workerWriteUnscoped(
    'followup.propose',
    'append-only proposal; creates no mutation on an existing target'
  ),
  'run_step.update': workerWrite(
    'issue.progress.write',
    'retrieve args.step and authorize its authoritative step.runId'
  ),
  'decision.create': workerWrite(
    'decision.propose',
    'authorize args.run against the run grant'
  ),
  'phase_note.create': workerWriteUnscoped(
    'delivery.self.create',
    'append-only handoff note on a plan phase; mutates no existing record'
  ),
  'verification.create': workerWrite(
    'verification.self.create',
    'authorize args.run and require args.executionId to equal the caller'
  ),
  'verification.update': workerWrite(
    'verification.self.update',
    'retrieve args.check and authorize its check.runId plus check.executionId ownership'
  ),
  'execution.update': workerWrite(
    'execution.self.write',
    'args.execution must equal the authenticated caller execution'
  ),
  'execution.report': workerWrite(
    'execution.self.write',
    'args.execution must equal the authenticated caller execution'
  ),
  'issue_development_link.create': workerWrite(
    'development_link.create.assigned',
    'resolve args.ref to the authoritative issue id, then authorize the issue dimension'
  ),

  // ---- Orchestrator reads ----
  'workspace.get': orchestratorRead('projects.read'),
  'project.list': orchestratorRead('projects.read'),
  'project.get': orchestratorRead('projects.read'),
  'context.project': read('projects.read'),
  'issue.list': read('issue.read'),
  'issue_dependency.list': orchestratorRead('issue.read'),
  'plan.list': read('documentation.read'),
  'plan.get': read('documentation.read'),
  'plan_document.list': orchestratorRead('documentation.read'),
  'plan_document.get': orchestratorRead('documentation.read'),
  'plan.history': orchestratorRead('documentation.read'),
  'plan.export': orchestratorRead('documentation.read'),
  'plan_artifact.get': orchestratorRead('documentation.read'),
  'plan_artifact.resolve': orchestratorRead('documentation.read'),
  'plan_feedback.list': orchestratorRead('documentation.read'),
  'plan_phase.list': orchestratorRead('documentation.read'),
  // Workers read phase notes to pick up where another agent stopped.
  'phase_note.list': read('run.read'),
  // Computed draft for docs; stores nothing.
  'docs.draft': read('run.read'),
  'context.work': read('run.read'),
  'run.list': orchestratorRead('run.read'),
  'issue.get_delivery': read('issue.read'),
  'run.get': orchestratorRead('run.read'),
  'brief.list': read('run.read'),
  'brief.get': read('run.read'),
  'decision.get': read('run.read'),
  'decision_reference.list': read('run.read'),
  'decision.history': orchestratorOnly(read('run.read')),
  'decision_impact.get': orchestratorRead('run.read'),
  'review_finding.list': orchestratorRead('delivery.review'),
  'review_quality.get': orchestratorRead('delivery.review'),
  'review_pattern.list': orchestratorRead('delivery.review'),
  'review_unreviewed.list': orchestratorRead('delivery.review'),
  'execution_report.get': read('run.read'),
  'issue_development_link.list': orchestratorRead('issue.read'),
  'acceptance_criteria.list': orchestratorRead('issue.read'),
  'acceptance_criteria.get': orchestratorRead('issue.read'),
  'repository.list': orchestratorRead('projects.read'),
  'repository.get': orchestratorRead('projects.read'),
  'usage.summary': orchestratorRead('projects.read'),

  // ---- Orchestrator writes ----
  'issue.create': agentWrite('issue.create'),
  'issue.claim_or_create': agentWrite('issue.create'),
  'issue.update': workerWrite(
    'issue.transition.assigned',
    'resolved assigned issue'
  ),
  'issue_dependency.create': orchestratorWrite(
    'issue.update',
    'structural issue-graph mutation'
  ),
  'issue.mark_duplicate': orchestratorWrite(
    'issue.update',
    'args.issue identifies the duplicate issue'
  ),
  'development_reconciliation_candidate.list': orchestratorRead('run.read'),
  'development.reconcile': workerWrite(
    'run.reconcile.self',
    'authorize args.projectId and args.input.runId against the grant'
  ),
  'initiative.list': read('projects.read'),
  'initiative.get': read('projects.read'),
  'initiative.create': orchestratorWrite('goal.manage', undefined),
  'initiative.update': orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  'initiative.link': orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  'initiative.unlink': orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  'initiative_update.create': orchestratorWrite(
    'goal.manage',
    'Initiative named by args.initiative'
  ),
  'project_update.list': read('projects.read'),
  'project_update.get_draft': read('projects.read'),
  'project_resource.list': read('projects.read'),
  'project_update.create': orchestratorWrite(
    'goal.manage',
    'Project named by args.project'
  ),
  'project_resource.create': orchestratorWrite(
    'goal.manage',
    'Project named by args.project'
  ),
  'goal.create': agentWrite('goal.manage'),
  'goal.update': agentWrite('goal.manage'),
  'goal_comment.create': agentWrite('goal.manage', 'Goal named by args.goal'),
  'goal.delete': agentWrite('goal.manage', 'Goal named by args.goal'),
  'plan.create': agentWrite(
    'documentation.manage',
    'draft planning documents live over plans, not runs'
  ),
  'plan.update': agentWrite('documentation.manage'),
  'plan_artifact.create': orchestratorWrite('documentation.manage'),
  'plan_artifact.upload': orchestratorWrite('documentation.manage'),
  'plan_artifact.publish': orchestratorWrite('documentation.manage'),
  'plan.link': orchestratorWrite('documentation.manage'),
  'plan_phase.create': agentWrite('documentation.manage'),
  'plan_phase.update': orchestratorWrite('documentation.manage'),
  'phase_note.resolve': orchestratorWrite('documentation.manage'),
  'brief_note.resolve': orchestratorWrite('documentation.manage'),
  'plan.coordinator_claim': orchestratorWrite(
    'documentation.manage',
    'Plan coordinator'
  ),
  'plan.supersede': orchestratorWrite('documentation.manage'),
  'plan.import': orchestratorWrite('documentation.manage'),
  'plan.reconcile': orchestratorWrite('documentation.manage'),
  'plan.approve': orchestratorWrite('documentation.manage'),
  'delivery_approval.get': read('documentation.read'),
  'delivery_approval.list': read('documentation.read'),

  'run.create': agentWrite('run.create'),
  'run.update': agentWrite('run.update', 'args.run identifies the mutated run'),
  'run.complete': orchestratorWrite(
    'run.complete',
    'args.run identifies the completed run'
  ),
  'issue_plan.update': agentWrite('run.update'),
  'run_step.create': agentWrite('run.update'),
  'brief.create': agentWrite(
    'execution.delegate',
    'briefs stage delegated work'
  ),
  'brief.update': agentWrite('execution.delegate'),
  'run.workflow_apply': orchestratorWrite('execution.delegate'),
  'execution.report_promote': orchestratorWrite('documentation.manage'),
  'decision.update': agentWrite(
    'decision.manage',
    'args.decision identifies the mutated decision'
  ),
  'decision_reference.update': agentWrite(
    'decision.manage',
    'args.decision identifies the mutated decision'
  ),
  'development_policy.update': orchestratorWrite('policy.manage'),
  'label.update': {
    ...orchestratorWrite('policy.manage', 'Label'),
    operatorPermission: 'labels.create',
  },
  'label.delete': {
    ...orchestratorWrite('policy.manage', 'Label'),
    operatorPermission: 'labels.delete',
  },
  // Execution creation is orchestrator-only.
  'execution.create': orchestratorWrite('execution.create'),
  'execution.get': read('run.read'),
  'execution.record_external': orchestratorWrite('execution.create'),
  'work_handoff.get': read('run.read'),
  'work_handoff.list': read('run.read'),
  'work_handoff.create': orchestratorWrite('execution.create'),
  'work_handoff.update': orchestratorWrite('execution.create'),
  'work_handoff.identify': orchestratorWrite('execution.create'),
  'execution.review': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the reviewed execution'
  ),
  'review.machine_scan': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the scanned execution'
  ),
  'work_item_type.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'settings.edit',
  },
  'work_item_type.update': {
    ...orchestratorWrite('policy.manage', 'Work item type'),
    operatorPermission: 'settings.edit',
  },
  'work_item_type.archive': {
    ...orchestratorWrite('policy.manage', 'Work item type'),
    operatorPermission: 'settings.edit',
  },
  'escaped_defect.create': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the Execution that introduced the defect'
  ),
  'custom_module.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'projects.edit',
  },
  'custom_module_field.list': orchestratorRead('projects.read'),
  'custom_module_field.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'projects.edit',
  },
  'custom_record.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'projects.edit',
  },
  'custom_record.update': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'projects.edit',
  },
  'correction.create': orchestratorWrite(
    'delivery.review',
    'args.findings identifies the open findings for the correction task'
  ),
  'finding.update': orchestratorWrite(
    'delivery.review',
    'args.finding identifies the finding to transition'
  ),
  'software_entity.update': orchestratorWrite(
    'software.manage',
    'args Ref identifies the upserted software entity'
  ),
  'software.structural_seed': orchestratorWrite(
    'software.manage',
    'args.seed.application.key identifies the seeded application anchor'
  ),
  // Release & Deployment tools (06c).
  'release_unit.list': orchestratorOnly(read('projects.read')),
  'release.get_status': read('projects.read'),
  'release.prepare': orchestratorOnly({
    access: 'write',
    capability: 'software.manage',
    resource: 'args.projectId + args.unit identify the prepared release unit',
  }),
  'release.get': read('projects.read'),
  'release.update': orchestratorOnly({
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the updated release',
  }),
  'deployment.create': orchestratorOnly({
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the deployed release',
  }),
  'change_entry.create': orchestratorOnly({
    access: 'write',
    capability: 'software.manage',
    resource: 'args.projectId + args.unit identify the release unit',
  }),
  'deployment.rollback': {
    access: 'write',
    capability: 'software.manage',
    resource:
      'args.projectId + args.unit + args.environment identify the rollback target',
  },
  'release.assess_impact': orchestratorOnly(read('projects.read')),
  'release.compare': orchestratorOnly(read('projects.read')),
  'report.get_shipped': orchestratorOnly(read('projects.read')),
  'release_notes.get': orchestratorOnly(read('projects.read')),
  'release_notes.update': orchestratorOnly({
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the release whose notes are updated',
  }),
  'report.get_delivery': orchestratorOnly(read('projects.read')),

  // Customers: client records stay with the orchestrator; the API also checks
  // the customers module gate, service scopes and project authorization.
  'client_request.get_triage_context': orchestratorRead('projects.read'),
  'client_request.draft_triage': orchestratorWrite(
    'work.prepare',
    'args.requestId identifies the client request'
  ),
  'change_order.get_estimate_context': orchestratorRead('projects.read'),
  'change_order.draft_impact': orchestratorWrite(
    'work.prepare',
    'args.changeOrderId identifies the change order'
  ),
  'issue.check_client_delegation': orchestratorRead('issue.read'),
  'document_register.list': orchestratorRead('documentation.read'),
  'document_register.get': orchestratorRead('documentation.read'),
  'custom_field.list': {
    ...orchestratorRead('policy.manage'),
    operatorPermission: 'settings.view',
  },
  'custom_field.create': {
    ...orchestratorWrite('policy.manage'),
    operatorPermission: 'settings.edit',
  },
  'custom_field.update': {
    ...orchestratorWrite('policy.manage', 'Custom field'),
    operatorPermission: 'settings.edit',
  },
  'custom_field.delete': {
    ...orchestratorWrite('policy.manage', 'Custom field'),
    operatorPermission: 'settings.edit',
  },
  'document_register.create': orchestratorWrite('documentation.manage'),
  'document_register.update': orchestratorWrite(
    'documentation.manage',
    'args.id identifies the document register entry'
  ),
  'document_register.delete': orchestratorWrite(
    'documentation.manage',
    'args.id identifies the document register entry'
  ),

  // Delivery Library: catalog, starter pins, selections, discovery and guidance sync.
  // The API also enforces the delivery-library module gate and service scopes.
  'delivery_library.get_catalog': orchestratorRead('projects.read'),
  'delivery_library.list_resources': orchestratorRead('projects.read'),
  'delivery_library.get_project_pins': orchestratorRead('projects.read'),
  'delivery_library.list_selections': orchestratorRead('projects.read'),
  'delivery_library.preview_selection': orchestratorRead('projects.read'),
  'delivery_library.generate_discovery': orchestratorWrite(
    'work.prepare',
    'args.offeringId identifies the catalog offering for discovery'
  ),
  'delivery_library.sync': orchestratorWrite(
    'policy.manage',
    'Syncs Delivery Library guidance artifacts for the organization'
  ),
  'delivery_library.generate_selection': orchestratorWrite(
    'work.prepare',
    'args.selectionId identifies the engagement selection to materialize'
  ),
  // ---- Records people manage on the screens ----
  'issue.delete': orchestratorWrite(
    'issue.update',
    'args.issue identifies the deleted issue'
  ),
  'time_entry.update': workerWriteUnscoped(
    'delivery.self.update',
    "the handler and API limit a worker to its own user's entries"
  ),
  'time_entry.delete': workerWriteUnscoped(
    'delivery.self.update',
    "the handler and API limit a worker to its own user's entries"
  ),
  'issue_template.list': read('projects.read'),
  'issue_template.get': read('projects.read'),
  'automation_rule.list': read('projects.read'),
  'automation_rule.get': read('projects.read'),
  'team.list': read('projects.read'),
  'team.get': read('projects.read'),
  'team_member.list': read('projects.read'),
  'webhook_endpoint.list': orchestratorRead('projects.read'),
  'webhook_endpoint.get': orchestratorRead('projects.read'),
  'webhook_delivery.list': orchestratorRead('projects.read'),
  'project_budget.get': orchestratorRead('projects.read'),
  'project_rate.get': orchestratorRead('projects.read'),
  'template.create': orchestratorWrite('policy.manage'),
  'template.update': orchestratorWrite('policy.manage'),
  'template.delete': orchestratorWrite('policy.manage'),
  'issue_template.create': orchestratorWrite('policy.manage'),
  'issue_template.update': orchestratorWrite('policy.manage'),
  'issue_template.delete': orchestratorWrite('policy.manage'),
  'automation_rule.create': orchestratorWrite('policy.manage'),
  'automation_rule.update': orchestratorWrite('policy.manage'),
  'automation_rule.enable': orchestratorWrite('policy.manage'),
  'automation_rule.disable': orchestratorWrite('policy.manage'),
  'automation_rule.delete': orchestratorWrite('policy.manage'),
  'webhook_endpoint.create': orchestratorWrite('policy.manage'),
  'webhook_endpoint.update': orchestratorWrite('policy.manage'),
  'webhook_endpoint.delete': orchestratorWrite('policy.manage'),
  'project_budget.set': orchestratorWrite('policy.manage'),
  'project_rate.set': orchestratorWrite('policy.manage'),
  'team.create': orchestratorWrite('policy.manage'),
  'team.update': orchestratorWrite('policy.manage'),
  'team.retire': orchestratorWrite('policy.manage'),
  'team_member.add': orchestratorWrite('policy.manage'),
  'team_member.remove': orchestratorWrite('policy.manage'),
}
