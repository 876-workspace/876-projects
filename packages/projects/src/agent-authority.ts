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

/**
 * Maximum delegation depth for execution trees. Roots sit at depth 0; each
 * delegated child adds one. Enforced by the Projects API on creation and
 * pre-checked by MCP delegation callers. Kept here (not in policy) until
 * per-project delegation policy lands.
 */
export const MAX_DELEGATION_DEPTH = 4

export type AgentAuthorityRole = (typeof AGENT_AUTHORITY_ROLES)[number]

export const agentAuthorityRoleSchema = z.enum(AGENT_AUTHORITY_ROLES)

export const AGENT_CAPABILITIES = [
  'projects.read',
  'run.read',
  'issue.read',
  'execution.self.read',
  'software.read',
  'documentation.read',
  'session.start',
  'issue.progress.write',
  'issue.comment.write',
  'issue.transition.assigned',
  'execution.self.write',
  'delivery.self.create',
  'delivery.self.update',
  'decision.propose',
  'verification.self.create',
  'verification.self.update',
  'development_link.create.assigned',
  'documentation.propose',
  'software_change.propose',
  'run.reconcile.self',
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
  'milestone.manage',
  'policy.manage',
  'work.prepare',
  'delivery.review',
  'followup.create',
  'decision.manage',
  'verification.manage',
  'documentation.manage',
  'software.manage',
] as const

export type AgentCapability = (typeof AGENT_CAPABILITIES)[number]

export const agentCapabilitySchema = z.enum(AGENT_CAPABILITIES)

const READER_CAPABILITIES: readonly AgentCapability[] = [
  'projects.read',
  'run.read',
  'issue.read',
  'execution.self.read',
  'software.read',
  'documentation.read',
]

const WORKER_CAPABILITIES: readonly AgentCapability[] = [
  ...READER_CAPABILITIES,
  'session.start',
  'issue.progress.write',
  'issue.comment.write',
  'issue.transition.assigned',
  'execution.self.write',
  'execution.delegate',
  'delivery.self.create',
  'delivery.self.update',
  'decision.propose',
  'verification.self.create',
  'verification.self.update',
  'development_link.create.assigned',
  'documentation.propose',
  'software_change.propose',
  'run.reconcile.self',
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
  'execution.cancel',
  'execution.manage',
  'milestone.manage',
  'policy.manage',
  'work.prepare',
  'delivery.review',
  'followup.create',
  'decision.manage',
  'verification.manage',
  'documentation.manage',
  'software.manage',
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

export type McpToolProfile =
  'full' | 'orchestrator' | 'worker' | 'minimal' | 'reader'

/**
 * Maps an MCP tool profile to the authority role enforced at the handler
 * layer. Unknown profiles fail closed to reader; the server default (no
 * profile configured) is the full orchestrator surface.
 */
export function mcpProfileToAuthorityRole(
  profile: string | null | undefined
): AgentAuthorityRole {
  if (profile === 'worker' || profile === 'minimal') return 'worker'
  if (profile === 'reader') return 'reader'
  if (profile === 'orchestrator' || profile === 'full' || !profile)
    return 'orchestrator'
  return 'reader'
}

export const agentResourceScopeSchema = z.object({
  projectId: z.string().min(1).nullable().optional(),
  runId: z.string().min(1).nullable().optional(),
  issueIds: z.array(z.string().min(1)).max(100).nullable().optional(),
  executionId: z.string().min(1).nullable().optional(),
})

/**
 * Resource bindings that narrow a capability grant to one assignment.
 * `undefined` means the grant carries no binding for that dimension;
 * an empty `issueIds` array means no issues are authorized, never all.
 */
export type AgentResourceScope = z.infer<typeof agentResourceScopeSchema>

export const agentResourceRefSchema = z.object({
  projectId: z.string().min(1).nullable().optional(),
  runId: z.string().min(1).nullable().optional(),
  issueId: z.string().min(1).nullable().optional(),
  executionId: z.string().min(1).nullable().optional(),
})

export type AgentResourceRef = z.infer<typeof agentResourceRefSchema>

export type AuthorizeCapabilityResult =
  { allowed: true } | { allowed: false; reason: string }

function hasResourceRef(resource: AgentResourceRef): boolean {
  return (
    (resource.projectId ?? null) !== null ||
    (resource.runId ?? null) !== null ||
    (resource.issueId ?? null) !== null ||
    (resource.executionId ?? null) !== null
  )
}

/**
 * Pure capability check shared by every enforcement point. The orchestrator
 * role is unrestricted once it holds the capability; worker and reader roles
 * fail closed: touching a resource requires a grant that binds that exact
 * resource, and a missing grant (or a missing binding for the resource's
 * dimension) denies. Unscoped operations check the capability alone. Every
 * denial carries an auditable reason.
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

  if (input.role === 'orchestrator') return { allowed: true }

  const resource = input.resource ?? {}
  if (!hasResourceRef(resource)) return { allowed: true }

  const scope = input.scope ?? null
  if (scope === null) {
    return {
      allowed: false,
      reason: `role '${input.role}' has no resource grant for this operation`,
    }
  }

  const resourceProjectId = resource.projectId ?? null
  if (resourceProjectId !== null && scope.projectId !== resourceProjectId) {
    return {
      allowed: false,
      reason: 'project is outside the authorized scope',
    }
  }

  const resourceRunId = resource.runId ?? null
  if (resourceRunId !== null && scope.runId !== resourceRunId) {
    return {
      allowed: false,
      reason: 'run is outside the authorized scope',
    }
  }

  const resourceIssueId = resource.issueId ?? null
  if (resourceIssueId !== null) {
    const scopeIssueIds = scope.issueIds ?? null
    if (scopeIssueIds === null || !scopeIssueIds.includes(resourceIssueId)) {
      return {
        allowed: false,
        reason: 'issue is outside the authorized scope',
      }
    }
  }

  const resourceExecutionId = resource.executionId ?? null
  if (
    resourceExecutionId !== null &&
    scope.executionId !== resourceExecutionId
  ) {
    return {
      allowed: false,
      reason: 'execution is outside the authorized scope',
    }
  }

  return { allowed: true }
}
