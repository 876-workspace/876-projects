import type { AgentCapability } from '@876/projects/agent-authority'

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

function orchestratorWrite(
  capability: AgentCapability,
  resource?: string
): McpToolPolicyEntry {
  return {
    access: 'write',
    capability,
    ...(resource ? { resource } : {}),
  }
}

function orchestratorRead(capability: AgentCapability): McpToolPolicyEntry {
  return read(capability)
}

export const MCP_TOOL_POLICY: Record<string, McpToolPolicyEntry> = {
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
  'access_request.grant': orchestratorWrite(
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
  'docs.check': {
    access: 'write',
    capability: 'documentation.read',
    resource: 'Project profile',
  },
  'docs_gap.list': read('documentation.read'),
  'docs.write': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.init': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'goal.get': read('projects.read'),
  'goal.list': read('projects.read'),
  'authorization.create': orchestratorWrite('work.prepare'),
  'context.guidance': read('projects.read'),
  'guidance.get': read('projects.read'),
  // ---- Worker-callable reads ----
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
  'ai_catalog_model.list': read('projects.read'),
  'ai_catalog_model.get': read('projects.read'),
  'ai_catalog_harness.list': read('projects.read'),
  'ai_catalog_harness.get': read('projects.read'),
  'ai_catalog_runtime_options.get': read('projects.read'),
  'ai_catalog_attribution.resolve': read('projects.read'),
  'preference.get': read('projects.read'),
  'software_entity.list': read('software.read'),
  'software_entity.get': read('software.read'),
  'context.docs': read('software.read'),

  'docs.collect_reference': orchestratorWrite(
    'documentation.manage',
    'authorize args.projectId against the project grant'
  ),
  'docs.annotate_error': orchestratorWrite(
    'documentation.manage',
    'authorize args.projectId against the project grant'
  ),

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
  'context.project': orchestratorRead('projects.read'),
  'issue.list': orchestratorRead('issue.read'),
  'issue_dependency.list': orchestratorRead('issue.read'),
  'plan.list': orchestratorRead('documentation.read'),
  'plan.get': orchestratorRead('documentation.read'),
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
  'context.work': orchestratorRead('run.read'),
  'run.list': orchestratorRead('run.read'),
  'issue.get_delivery': read('issue.read'),
  'run.get': orchestratorRead('run.read'),
  'brief.list': orchestratorRead('run.read'),
  'brief.get': orchestratorRead('run.read'),
  'decision.get': orchestratorRead('run.read'),
  'decision_reference.list': orchestratorRead('run.read'),
  'decision.history': read('run.read'),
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
  'issue.create': orchestratorWrite('issue.create'),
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
  'goal.create': orchestratorWrite('goal.manage'),
  'goal.update': orchestratorWrite('goal.manage'),
  'plan.create': orchestratorWrite(
    'documentation.manage',
    'draft planning documents live over plans, not runs'
  ),
  'plan.update': orchestratorWrite('documentation.manage'),
  'plan_artifact.create': orchestratorWrite('documentation.manage'),
  'plan_artifact.upload': orchestratorWrite('documentation.manage'),
  'plan_artifact.publish': orchestratorWrite('documentation.manage'),
  'plan.link': orchestratorWrite('documentation.manage'),
  'plan_phase.create': orchestratorWrite('documentation.manage'),
  'plan_phase.update': orchestratorWrite('documentation.manage'),
  'plan.coordinator_claim': orchestratorWrite(
    'documentation.manage',
    'Plan coordinator'
  ),
  'plan.supersede': orchestratorWrite('documentation.manage'),
  'plan.import': orchestratorWrite('documentation.manage'),

  'run.create': orchestratorWrite('run.create'),
  'run.update': orchestratorWrite(
    'run.update',
    'args.run identifies the mutated run'
  ),
  'run.complete': orchestratorWrite(
    'run.complete',
    'args.run identifies the completed run'
  ),
  'issue_plan.update': orchestratorWrite('run.update'),
  'run_step.create': orchestratorWrite('run.update'),
  'brief.create': orchestratorWrite(
    'execution.delegate',
    'briefs stage delegated work'
  ),
  'brief.update': orchestratorWrite('execution.delegate'),
  'run.workflow_apply': orchestratorWrite('execution.delegate'),
  'execution.report_promote': orchestratorWrite('documentation.manage'),
  'decision.update': orchestratorWrite(
    'decision.manage',
    'args.decision identifies the mutated decision'
  ),
  'decision_reference.update': orchestratorWrite(
    'decision.manage',
    'args.decision identifies the mutated decision'
  ),
  'development_policy.update': orchestratorWrite('policy.manage'),
  // Execution creation is orchestrator-only.
  'execution.create': orchestratorWrite('execution.create'),
  'execution.review': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the reviewed execution'
  ),
  'review.machine_scan': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the scanned execution'
  ),
  'escaped_defect.create': orchestratorWrite(
    'delivery.review',
    'args.execution identifies the Execution that introduced the defect'
  ),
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
  'release_unit.list': read('projects.read'),
  'release.get_status': read('projects.read'),
  'release.prepare': {
    access: 'write',
    capability: 'software.manage',
    resource: 'args.projectId + args.unit identify the prepared release unit',
  },
  'release.get': read('projects.read'),
  'release.update': {
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the updated release',
  },
  'deployment.create': {
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the deployed release',
  },
  'change_entry.create': {
    access: 'write',
    capability: 'software.manage',
    resource: 'args.projectId + args.unit identify the release unit',
  },
  'deployment.rollback': {
    access: 'write',
    capability: 'software.manage',
    resource:
      'args.projectId + args.unit + args.environment identify the rollback target',
  },
  'release.assess_impact': read('projects.read'),
  'release.compare': read('projects.read'),
  'report.get_shipped': read('projects.read'),
  'release_notes.get': read('projects.read'),
  'release_notes.update': {
    access: 'write',
    capability: 'software.manage',
    resource: 'args.releaseId identifies the release whose notes are updated',
  },
  'report.get_delivery': read('projects.read'),
}
