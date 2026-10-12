import {
  authorizeCapability,
  mcpProfileToAuthorityRole,
  type AgentCapability,
  type AgentResourceRef,
} from '@876/projects/agent-authority'

import { hasWriteScope, PROJECTS_WRITE_SCOPE, type Config } from './config'
import { toolError, type ToolResult } from './format'

/**
 * Environment channel carrying the calling execution's identity for ownership
 * checks. Set by delegation launchers; until scoped worker credentials exist,
 * absence means ownership cannot be enforced and checks stay permissive.
 */
export const CALLER_EXECUTION_ENV = 'PROJECTS_CALLER_EXECUTION_ID'

export function callerExecutionId(
  env: Record<string, string | undefined> = process.env
): string | null {
  const value = env[CALLER_EXECUTION_ENV]?.trim()
  return value ? value : null
}

function scopeError(): ToolResult {
  return toolError({
    code: 'auth/insufficient-scope',
    message: `This tool requires the '${PROJECTS_WRITE_SCOPE}' scope.`,
  })
}

function forbiddenError(reason: string): ToolResult {
  return toolError({ code: 'auth/forbidden-capability', message: reason })
}

/**
 * Central MCP authorization gate. Evaluates write scope first (preserving the
 * historical denial for unscoped callers), then the role/capability matrix
 * for the configured tool profile. Returns null when the call is allowed.
 */
export function requireCapability(
  config: Config,
  capability: AgentCapability,
  resource?: AgentResourceRef | null
): ToolResult | null {
  if (!hasWriteScope(config)) return scopeError()
  const role = mcpProfileToAuthorityRole(config.profile)
  const decision = authorizeCapability({ role, capability, resource })
  if (!decision.allowed) return forbiddenError(decision.reason)
  return null
}

/**
 * Execution-write gate with ownership. The orchestrator role may touch any
 * execution; worker and reader roles may only touch the calling execution,
 * and only when caller identity is available. Without caller identity the
 * ownership check stays permissive and capability alone decides.
 */
export function requireExecutionWrite(
  config: Config,
  executionId: string,
  env: Record<string, string | undefined> = process.env
): ToolResult | null {
  if (!hasWriteScope(config)) return scopeError()
  const role = mcpProfileToAuthorityRole(config.profile)
  if (role === 'orchestrator') {
    const decision = authorizeCapability({
      role,
      capability: 'execution.manage',
    })
    if (!decision.allowed) return forbiddenError(decision.reason)
    return null
  }
  const caller = callerExecutionId(env)
  const decision = authorizeCapability({
    role,
    capability: 'execution.self.write',
    scope: caller ? { executionId: caller } : {},
    resource: { executionId },
  })
  if (!decision.allowed) return forbiddenError(decision.reason)
  return null
}
