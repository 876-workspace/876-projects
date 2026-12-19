import {
  authorizeCapability,
  ROLE_CAPABILITIES,
  type AgentAuthorityRole,
  type AgentCapability,
  type AgentResourceRef,
  type AgentResourceScope,
} from '@876/projects/agent-authority'

import { hasWriteScope, PROJECTS_WRITE_SCOPE, type Config } from './config.js'
import { toolError, type ToolResult } from './format.js'

/**
 * Transitional identity channels, set by trusted delegation launchers for
 * local stdio MCP processes. Goal 2 replaces them with server-verified
 * delegated claims; until then, worker-scoped writes require them and fail
 * closed when they are absent.
 */
export const CALLER_EXECUTION_ENV = 'PROJECTS_CALLER_EXECUTION_ID'
export const WORKER_PROJECT_ENV = 'PROJECTS_WORKER_PROJECT_ID'
export const WORKER_RUN_ENV = 'PROJECTS_WORKER_RUN_ID'
export const WORKER_ISSUES_ENV = 'PROJECTS_WORKER_ISSUE_IDS'

export function callerExecutionId(
  env: Record<string, string | undefined> = process.env
): string | null {
  const value = env[CALLER_EXECUTION_ENV]?.trim()
  return value ? value : null
}

/**
 * Loads the worker resource grant from the transitional env channels. An
 * unset or blank channel means no binding for that dimension; issue IDs are
 * comma-separated. Returns null when no channel carries a binding, which
 * denies every scoped operation for non-orchestrator roles.
 */
export function loadGrantScope(
  env: Record<string, string | undefined> = process.env
): AgentResourceScope | null {
  const scope: AgentResourceScope = {}
  const projectId = env[WORKER_PROJECT_ENV]?.trim()
  if (projectId) scope.projectId = projectId
  const runId = env[WORKER_RUN_ENV]?.trim()
  if (runId) scope.runId = runId
  const rawIssues = env[WORKER_ISSUES_ENV]?.trim()
  if (rawIssues) {
    const issueIds = rawIssues
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
    if (issueIds.length > 0) scope.issueIds = issueIds
  }
  const caller = callerExecutionId(env)
  if (caller) scope.executionId = caller
  return Object.keys(scope).length > 0 ? scope : null
}

/**
 * Capabilities that always operate on a concrete target. Handlers must
 * resolve the authoritative resource (parse, then authorize) and pass every
 * listed dimension; a missing dimension denies instead of widening into an
 * unscoped grant. Dimensions: project, run, issue, execution.
 */
const RESOURCE_BOUND_DIMENSIONS: Record<string, (keyof AgentResourceRef)[]> = {
  'issue.comment.write': ['issueId'],
  'issue.transition.assigned': ['issueId'],
  'issue.progress.write': ['runId'],
  'decision.propose': ['runId'],
  'documentation.propose': ['runId'],
  'software_change.propose': ['projectId'],
  'verification.self.create': ['runId', 'executionId'],
  'verification.self.update': ['runId', 'executionId'],
  'development_link.create.assigned': ['issueId'],
  'run.reconcile.self': ['projectId', 'runId'],
  'execution.self.write': ['executionId'],
  'execution.self.read': ['executionId'],
  'execution.delegate': ['executionId', 'runId'],
}

export function resourceBoundDimensions(
  capability: AgentCapability
): (keyof AgentResourceRef)[] {
  return RESOURCE_BOUND_DIMENSIONS[capability] ?? []
}

type EnvLike = Record<string, string | undefined>

function scopeError(): ToolResult {
  return toolError({
    code: 'auth/insufficient-scope',
    message: `This tool requires the '${PROJECTS_WRITE_SCOPE}' scope.`,
  })
}

function forbiddenError(reason: string): ToolResult {
  return toolError({ code: 'auth/forbidden-capability', message: reason })
}

function missingIdentityError(): ToolResult {
  return callerIdentityError()
}

/** Denies operations that require a proven caller execution identity. */
export function callerIdentityError(): ToolResult {
  return toolError({
    code: 'auth/missing-caller-identity',
    message:
      'This operation requires an authenticated caller execution identity ' +
      `(${CALLER_EXECUTION_ENV}). Unidentified callers cannot prove ownership.`,
  })
}

function missingResourceError(
  capability: AgentCapability,
  dimension: keyof AgentResourceRef
): ToolResult {
  return toolError({
    code: 'auth/missing-resource',
    message: `Capability '${capability}' requires a resolved '${dimension}' target; refusing to authorize an untargeted mutation.`,
  })
}

function expiredCredentialError(): ToolResult {
  return toolError({
    code: 'auth/credential-expired',
    message: 'The delegation credential has expired; refusing to authorize.',
  })
}

/**
 * Effective authority: a delegation principal's role, else the service key's
 * orchestrator authority. The tool list is the same for every caller, so a
 * principal's grant is the only thing that narrows what an operation may do.
 */
export function effectiveAuthorityRole(config: Config): AgentAuthorityRole {
  return config.principal?.role ?? 'orchestrator'
}

/**
 * The documentation write capability a delegated worker uses for `docs.write`,
 * whatever its Brief kind. Workers holding `documentation.propose` write Run
 * drafts that post-merge reconcile promotes; a worker holding only
 * `documentation.manage` keeps that capability. Null when the worker holds
 * neither, or the caller is not a worker.
 */
export function workerDocsWriteCapability(
  config: Config
): AgentCapability | null {
  const principal = config.principal
  if (principal?.role !== 'worker') return null
  if (
    principal.capabilities === null ||
    principal.capabilities.includes('documentation.propose')
  )
    return 'documentation.propose'
  if (principal.capabilities.includes('documentation.manage'))
    return 'documentation.manage'
  return null
}

/** Verified principal identity wins over the transitional env channel. */
export function effectiveCallerExecutionId(
  config: Config,
  env: EnvLike = process.env
): string | null {
  return config.principal?.grant.executionId ?? callerExecutionId(env)
}

function effectiveGrant(
  config: Config,
  env: EnvLike
): AgentResourceScope | null {
  // A verified principal supersedes the transitional env grant channels.
  if (config.principal) return config.principal.grant
  return loadGrantScope(env)
}

function checkPrincipal(
  config: Config,
  capability: AgentCapability
): ToolResult | null {
  const principal = config.principal
  if (!principal) return null
  if (Math.floor(Date.now() / 1000) >= principal.expiresAt)
    return expiredCredentialError()
  if (
    principal.capabilities !== null &&
    !principal.capabilities.includes(capability) &&
    !(
      capability === 'issue.read' && (principal.readIssueIds?.length ?? 0) > 0
    ) &&
    !(
      capability === 'issue.transition.assigned' &&
      principal.extraIssueGrants?.some(
        (entry) => entry.capability === 'issue.transition'
      )
    ) &&
    !principal.extraIssueGrants?.some(
      (entry) => entry.capability === capability
    )
  )
    return forbiddenError(
      `capability '${capability}' is outside the delegated subset`
    )
  return null
}

function checkBoundDimensions(
  capability: AgentCapability,
  resource: AgentResourceRef | null | undefined
): ToolResult | null {
  for (const dimension of resourceBoundDimensions(capability)) {
    if ((resource?.[dimension] ?? null) === null) {
      return missingResourceError(capability, dimension)
    }
  }
  return null
}

/** True when the delegated credential holds any capability beyond its role set. */
export function holdsBeyondRoleGrant(config: Config): boolean {
  const principal = config.principal
  if (!principal?.capabilities) return false
  const roleSet: readonly AgentCapability[] =
    ROLE_CAPABILITIES[
      principal.role === 'orchestrator' ? 'orchestrator' : 'worker'
    ]
  return principal.capabilities.some(
    (capability) => !roleSet.includes(capability)
  )
}

/**
 * True when the delegated credential holds `capability` beyond its role's
 * default set (a launcher grant). Such a capability is not narrowed to the
 * role or to the Run's resources here: the API caps it by the launcher's
 * live authority on every call.
 */
export function holdsGrantedCapability(
  config: Config,
  capability: AgentCapability
): boolean {
  const principal = config.principal
  if (!principal?.capabilities?.includes(capability)) return false
  const roleSet: readonly AgentCapability[] =
    ROLE_CAPABILITIES[
      principal.role === 'orchestrator' ? 'orchestrator' : 'worker'
    ]
  return !roleSet.includes(capability)
}

/** Tool-level authority; handlers additionally authorize resolved resources. */
export function requireToolCapability(
  config: Config,
  capability: AgentCapability,
  access: 'read' | 'write'
): ToolResult | null {
  if (access === 'write' && !hasWriteScope(config)) return scopeError()
  const principalCheck = checkPrincipal(config, capability)
  if (principalCheck) return principalCheck
  const decision = authorizeCapability({
    role: effectiveAuthorityRole(config),
    capability,
    capabilities: config.principal?.capabilities?.includes(capability)
      ? config.principal.capabilities
      : undefined,
  })
  return decision.allowed ? null : forbiddenError(decision.reason)
}

/**
 * Write authorization gate. Evaluates write scope first (preserving the
 * historical denial for unscoped callers), then the role/capability matrix.
 * The orchestrator is unrestricted once it holds the capability;
 * non-orchestrator roles must additionally satisfy every bound resource
 * dimension against their grant, and fail closed on missing grants or
 * missing bindings. Returns null when the call is allowed.
 */
export function requireWriteCapability(
  config: Config,
  capability: AgentCapability,
  resource?: AgentResourceRef | null,
  env: EnvLike = process.env
): ToolResult | null {
  if (!hasWriteScope(config)) return scopeError()
  const principalCheck = checkPrincipal(config, capability)
  if (principalCheck) return principalCheck
  const role = effectiveAuthorityRole(config)
  if (role === 'orchestrator') {
    const decision = authorizeCapability({ role, capability })
    if (!decision.allowed) return forbiddenError(decision.reason)
    return null
  }
  const bound = checkBoundDimensions(capability, resource)
  if (bound) return bound
  if (
    config.principal?.capabilities?.includes(capability) &&
    holdsBeyondRoleGrant(config)
  )
    return null
  if (
    resource?.issueId &&
    config.principal?.extraIssueGrants?.some(
      (entry) =>
        entry.issueId === resource.issueId &&
        (entry.capability === capability ||
          (capability === 'issue.transition.assigned' &&
            entry.capability === 'issue.transition'))
    )
  ) {
    const decision = authorizeCapability({ role, capability })
    return decision.allowed ? null : forbiddenError(decision.reason)
  }
  const decision = authorizeCapability({
    role,
    capability,
    capabilities: config.principal?.capabilities?.includes(capability)
      ? config.principal.capabilities
      : undefined,
    scope: effectiveGrant(config, env),
    resource,
  })
  if (!decision.allowed) return forbiddenError(decision.reason)
  return null
}

/**
 * Read authorization gate. Reads check the capability matrix without the
 * write-scope requirement; resource bindings apply to non-orchestrator
 * roles the same way writes do.
 */
export function requireReadCapability(
  config: Config,
  capability: AgentCapability,
  resource?: AgentResourceRef | null,
  env: EnvLike = process.env
): ToolResult | null {
  const principalCheck = checkPrincipal(config, capability)
  if (principalCheck) return principalCheck
  const role = effectiveAuthorityRole(config)
  if (role === 'orchestrator') {
    const decision = authorizeCapability({ role, capability })
    if (!decision.allowed) return forbiddenError(decision.reason)
    return null
  }
  const bound = checkBoundDimensions(capability, resource)
  if (bound) return bound
  const decision = authorizeCapability({
    role,
    capability,
    scope: effectiveGrant(config, env),
    resource,
  })
  if (!decision.allowed) return forbiddenError(decision.reason)
  return null
}

/**
 * Execution-write gate with fail-closed ownership. The orchestrator role may
 * touch any execution; a worker must present caller identity matching the
 * target execution exactly, and readers cannot write at all. Missing caller
 * identity denies: it means ownership cannot be proven, not that it can be
 * assumed.
 */
export function requireExecutionWrite(
  config: Config,
  executionId: string,
  env: EnvLike = process.env
): ToolResult | null {
  if (!hasWriteScope(config)) return scopeError()
  const principalCheck = checkPrincipal(config, 'execution.self.write')
  if (principalCheck) return principalCheck
  const role = effectiveAuthorityRole(config)
  if (role === 'orchestrator') {
    const decision = authorizeCapability({
      role,
      capability: 'execution.manage',
    })
    if (!decision.allowed) return forbiddenError(decision.reason)
    return null
  }
  if (role === 'reader') {
    return forbiddenError(
      "role 'reader' lacks capability 'execution.self.write'"
    )
  }
  // Verified claims supersede the transitional env identity channel.
  const caller = effectiveCallerExecutionId(config, env)
  if (caller === null) return missingIdentityError()
  const decision = authorizeCapability({
    role,
    capability: 'execution.self.write',
    scope: effectiveGrant(config, env),
    resource: { executionId },
  })
  if (!decision.allowed) return forbiddenError(decision.reason)
  return null
}
