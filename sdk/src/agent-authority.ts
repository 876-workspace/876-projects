import { AGENT_TYPES } from './agent-types.js'
import { z } from 'zod'

import type { EXECUTION_ROLES } from './delivery-enums.js'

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
  'guidance.propose',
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
  'goal.manage',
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
  'guidance.propose',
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
  'goal.manage',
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

/**
 * What a launch holds for what it is, before any grant: the orchestrator set,
 * or the worker set, plus publishing for a documenter. Only a capability
 * outside this set widens a worker's reach to other projects.
 */
export function defaultCapabilities(
  authority: 'orchestrator' | 'worker',
  executionRole?: string | null
): readonly AgentCapability[] {
  if (authority === 'worker' && executionRole === 'documenter')
    return [...WORKER_CAPABILITIES, 'documentation.manage']
  return ROLE_CAPABILITIES[authority]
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
  return AGENT_TYPES[role].authority
}

function normalizeBriefPath(raw: string): string | null {
  let value = raw.trim().replace(/\\/g, '/')
  value = value.replace(/\/{2,}/g, '/')
  while (value.startsWith('./')) value = value.slice(2)
  if (value === '.') value = ''
  value = value.replace(/^\/+/, '').replace(/\/+$/, '')
  const segments = value === '' ? [] : value.split('/')
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    return null
  }
  return value
}

function globSegmentMatches(pattern: string, segment: string): boolean {
  let pi = 0
  let si = 0
  let starIdx = -1
  let matchIdx = 0
  while (si < segment.length) {
    if (
      pi < pattern.length &&
      (pattern[pi] === '?' || pattern[pi] === segment[si])
    ) {
      pi++
      si++
    } else if (pi < pattern.length && pattern[pi] === '*') {
      starIdx = pi
      matchIdx = si
      pi++
    } else if (starIdx !== -1) {
      pi = starIdx + 1
      matchIdx++
      si = matchIdx
    } else {
      return false
    }
  }
  while (pi < pattern.length && pattern[pi] === '*') pi++
  return pi === pattern.length
}

function globSegmentsMatch(
  patternSegments: readonly string[],
  pathSegments: readonly string[]
): boolean {
  const memo = new Map<number, boolean>()
  const stride = pathSegments.length + 1
  const walk = (pi: number, si: number): boolean => {
    if (pi === patternSegments.length) return si === pathSegments.length
    const key = pi * stride + si
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    const token = patternSegments[pi]!
    let result = false
    if (token === '**') {
      result =
        walk(pi + 1, si) || (si < pathSegments.length && walk(pi, si + 1))
    } else if (
      si < pathSegments.length &&
      globSegmentMatches(token, pathSegments[si]!)
    ) {
      result = walk(pi + 1, si + 1)
    }
    memo.set(key, result)
    return result
  }
  return walk(0, 0)
}

/** Whether a workspace-relative path matches a Brief scope/forbidden path spec. */
export function matchesBriefScopeSpec(
  rawPath: string,
  rawSpec: string
): boolean {
  const path = normalizeBriefPath(rawPath)
  const spec = normalizeBriefPath(rawSpec)
  if (path === null || path === '' || spec === null) return false
  if (spec === '' || spec === '**') return true
  let effective = spec
  let directoryPrefix = false
  while (effective.endsWith('/**')) {
    effective = effective.slice(0, -3)
    directoryPrefix = true
  }
  if (effective === '') return true
  const hasGlob = /[*?]/.test(effective)
  if (!hasGlob) {
    return path === effective || path.startsWith(`${effective}/`)
  }
  const pathSegments = path.split('/')
  const specSegments = effective.split('/')
  if (directoryPrefix) {
    for (let end = 1; end <= pathSegments.length; end++) {
      if (globSegmentsMatch(specSegments, pathSegments.slice(0, end))) {
        return true
      }
    }
    return false
  }
  return globSegmentsMatch(specSegments, pathSegments)
}

/**
 * Whether a repository path is allowed by a Brief's `scopePaths` and
 * `forbiddenPaths`. Forbidden entries always win; an empty `scopePaths` list
 * allows no path (fail closed), so a Brief that needs project-wide access must
 * say so with an explicit scope entry.
 */
export function isPathWithinBriefScope(
  rawPath: string,
  scope: {
    scopePaths?: readonly string[]
    forbiddenPaths?: readonly string[]
  }
): boolean {
  const normalized = normalizeBriefPath(rawPath)
  if (normalized === null || normalized === '') return false
  const forbidden = scope.forbiddenPaths ?? []
  if (forbidden.some((spec) => matchesBriefScopeSpec(normalized, spec))) {
    return false
  }
  const allowed = scope.scopePaths ?? []
  return allowed.some((spec) => matchesBriefScopeSpec(normalized, spec))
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
  capabilities?: readonly AgentCapability[] | null
  scope?: AgentResourceScope | null
  resource?: AgentResourceRef | null
}): AuthorizeCapabilityResult {
  if (
    !(input.capabilities ?? ROLE_CAPABILITIES[input.role]).includes(
      input.capability
    )
  ) {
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
