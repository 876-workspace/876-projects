import { z } from 'zod'

import type { EXECUTION_ROLES } from './delivery-enums'

/**
 * Agent authority roles for distributed Projects work. These describe what an
 * agent is allowed to do, not what function it performs: a reviewer or
 * implementer acts under worker authority, while only the orchestrator holds
 * structural authority over shared workflow state.
 */
export const AGENT_AUTHORITY_ROLES = [
  'orchestrator',
  'worker',
  'reader',
] as const

export type AgentAuthorityRole = (typeof AGENT_AUTHORITY_ROLES)[number]

export const agentAuthorityRoleSchema = z.enum(AGENT_AUTHORITY_ROLES)

export const AGENT_CAPABILITIES = [
  'projects.read',
  'run.read',
  'issue.read',
  'execution.self.read',
  'session.start',
  'issue.progress.write',
  'issue.comment.write',
  'issue.transition.assigned',
  'execution.self.write',
  'delivery.self.create',
  'delivery.self.update',
  'evidence.create',
  'followup.propose',
  'issue.create',
  'issue.update',
  'issue.assign',
  'issue.transition',
  'run.create',
  'run.update',
  'run.complete',
  'execution.create',
  'execution.delegate',
  'execution.cancel',
  'execution.manage',
  'phase.manage',
  'policy.manage',
  'delivery.review',
  'followup.create',
] as const

export type AgentCapability = (typeof AGENT_CAPABILITIES)[number]

export const agentCapabilitySchema = z.enum(AGENT_CAPABILITIES)

const READER_CAPABILITIES: readonly AgentCapability[] = [
  'projects.read',
  'run.read',
  'issue.read',
  'execution.self.read',
]

const WORKER_CAPABILITIES: readonly AgentCapability[] = [
  ...READER_CAPABILITIES,
  'session.start',
  'issue.progress.write',
  'issue.comment.write',
  'issue.transition.assigned',
  'execution.self.write',
  'delivery.self.create',
  'delivery.self.update',
  'evidence.create',
  'followup.propose',
]

const ORCHESTRATOR_CAPABILITIES: readonly AgentCapability[] = [
  ...WORKER_CAPABILITIES,
  'issue.create',
  'issue.update',
  'issue.assign',
  'issue.transition',
  'run.create',
  'run.update',
  'run.complete',
  'execution.create',
  'execution.delegate',
  'execution.cancel',
  'execution.manage',
  'phase.manage',
  'policy.manage',
  'delivery.review',
  'followup.create',
]

/**
 * Canonical role-to-capability matrix. The orchestrator inherits every worker
 * capability so it can act as its own worker; the worker set is the least
 * privilege needed for delegated execution; the reader set is read-only.
 */
export const ROLE_CAPABILITIES: Record<
  AgentAuthorityRole,
  readonly AgentCapability[]
> = {
  orchestrator: ORCHESTRATOR_CAPABILITIES,
  worker: WORKER_CAPABILITIES,
  reader: READER_CAPABILITIES,
}

export type ExecutionFunctionRole = (typeof EXECUTION_ROLES)[number]

/**
 * Maps execution function roles (what the agent does) to authority roles
 * (what the agent may touch). Only the orchestrator function holds
 * structural authority; every other function acts as a worker.
 */
export function executionFunctionRoleToAuthority(
  role: ExecutionFunctionRole
): AgentAuthorityRole {
  return role === 'orchestrator' ? 'orchestrator' : 'worker'
}

export type McpToolProfile = 'full' | 'orchestrator' | 'worker' | 'reader'

/**
 * Maps an MCP tool profile to the authority role enforced at the handler
 * layer. Unknown profiles fail closed to reader; the server default (no
 * profile configured) is the full orchestrator surface.
 */
export function mcpProfileToAuthorityRole(
  profile: string | null | undefined
): AgentAuthorityRole {
  if (profile === 'worker') return 'worker'
  if (profile === 'reader') return 'reader'
  if (profile === 'orchestrator' || profile === 'full' || !profile)
    return 'orchestrator'
  return 'reader'
}

export const agentResourceScopeSchema = z.object({
  runId: z.string().min(1).nullable().optional(),
  issueIds: z.array(z.string().min(1)).max(100).nullable().optional(),
  executionId: z.string().min(1).nullable().optional(),
})

/** Resource bindings that narrow a capability grant to one assignment. */
export type AgentResourceScope = z.infer<typeof agentResourceScopeSchema>

export const agentResourceRefSchema = z.object({
  runId: z.string().min(1).nullable().optional(),
  issueId: z.string().min(1).nullable().optional(),
  executionId: z.string().min(1).nullable().optional(),
})

export type AgentResourceRef = z.infer<typeof agentResourceRefSchema>

export type AuthorizeCapabilityResult =
  { allowed: true } | { allowed: false; reason: string }

/**
 * Pure capability check shared by every enforcement point. Missing scope
 * bindings are permissive: enforcement tightens as caller identity becomes
 * available (delegated worker credentials), and every grant is auditable
 * through the returned reason on denial.
 */
export function authorizeCapability(input: {
  role: AgentAuthorityRole
  capability: AgentCapability
  scope?: AgentResourceScope | null
  resource?: AgentResourceRef | null
}): AuthorizeCapabilityResult {
  if (!ROLE_CAPABILITIES[input.role].includes(input.capability)) {
    return {
      allowed: false,
      reason: `role '${input.role}' lacks capability '${input.capability}'`,
    }
  }

  const scope = input.scope ?? {}
  const resource = input.resource ?? {}
  const scopeExecutionId = scope.executionId ?? null
  const resourceExecutionId = resource.executionId ?? null
  if (
    scopeExecutionId !== null &&
    resourceExecutionId !== null &&
    scopeExecutionId !== resourceExecutionId
  ) {
    return {
      allowed: false,
      reason: 'execution is outside the authorized scope',
    }
  }

  const scopeRunId = scope.runId ?? null
  const resourceRunId = resource.runId ?? null
  if (
    scopeRunId !== null &&
    resourceRunId !== null &&
    scopeRunId !== resourceRunId
  ) {
    return {
      allowed: false,
      reason: 'run is outside the authorized scope',
    }
  }

  const scopeIssueIds = scope.issueIds ?? null
  const resourceIssueId = resource.issueId ?? null
  if (
    scopeIssueIds !== null &&
    scopeIssueIds.length > 0 &&
    resourceIssueId !== null &&
    !scopeIssueIds.includes(resourceIssueId)
  ) {
    return {
      allowed: false,
      reason: 'issue is outside the authorized scope',
    }
  }

  return { allowed: true }
}

/**
 * Canonical MCP tool to capability mapping for enforced tools. Tools absent
 * from this map keep their existing scope-only behavior until they are
 * adopted; adding a tool here without a handler adoption is a no-op.
 */
export const MCP_TOOL_CAPABILITIES: Record<string, AgentCapability> = {
  development_session_start: 'session.start',
  harness_sessions_create_or_resume: 'session.start',
  issue_comment: 'issue.comment.write',
  capture_create: 'followup.propose',
  capture_promote: 'issue.create',
  implementation_steps_update: 'issue.progress.write',
  implementation_decisions_create: 'evidence.create',
  verification_check_create: 'evidence.create',
  verification_check_update: 'evidence.create',
  agent_execution_update: 'execution.self.write',
  agent_execution_report: 'execution.self.write',
  agent_execution_report_submit: 'execution.self.write',
  issue_development_link: 'evidence.create',
  wiki_page_update: 'evidence.create',
  software_entity_upsert: 'evidence.create',
  development_reconcile: 'issue.progress.write',
  implementation_runs_create: 'run.create',
  implementation_runs_update: 'run.update',
  implementation_runs_complete: 'run.complete',
  issue_create: 'issue.create',
  issue_update: 'issue.update',
  development_policy_update: 'policy.manage',
  development_policy_adopt_v2: 'policy.manage',
  phase_create: 'phase.manage',
  phase_update: 'phase.manage',
}
