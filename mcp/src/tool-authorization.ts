import { getCurrentSession } from './agent-session-tools.js'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import {
  effectiveAuthorityRole,
  requireToolCapability,
} from './authorization.js'
import type { Config } from './config.js'
import { toolError, withToolErrorBoundary, type ToolResult } from './format.js'
import { DelegationError, resolveDelegationPrincipal } from './principal.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { documentWritingWarnings } from '@876/projects/document-quality'
import { agentTrackingResult } from './tracking-reminders.js'
import { issueTargetDefinition, normalizeIssueTarget } from './issue-targets.js'
import { callerExecutionId } from './authorization.js'
import { authorizeWorkMutation } from './work-authorization.js'
import { withWorkSession } from './work-session.js'

const STARTUP_OR_REPLAY_TOOLS = new Set([
  'runs_create',
  'execution_create',
  'runs_complete',
])

export type ReleasePermission =
  | 'projects.view'
  | 'projects.edit'
  | 'releases.manage'
  | 'releases.publish'
  | 'deployments.record'
  | 'deployments.promote'

/**
 * Resolves the 06b API permission required for a release MCP tool invocation,
 * or `null` for non-release tools.
 */
export function requiredReleasePermission(
  name: string,
  input: unknown
): ReleasePermission | null {
  const args =
    input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  switch (name) {
    case 'release_units_list':
    case 'release_status':
    case 'release_get':
    case 'release_compare':
    case 'report_shipped':
    case 'release_notes_context':
    case 'report_delivery':
      return 'projects.view'
    case 'change_entry_create':
      return 'projects.edit'
    case 'release_prepare':
    case 'release_notes_update':
      return 'releases.manage'
    case 'release_update':
      return args.status === 'released' || args.status === 'withdrawn'
        ? 'releases.publish'
        : 'releases.manage'
    case 'deployment_record':
      return args.environment === 'production'
        ? 'deployments.promote'
        : 'deployments.record'
    case 'deployment_rollback':
      return 'deployments.promote'
    case 'release_impact':
      return args.createGoal === true ? 'releases.manage' : 'projects.view'
    default:
      return null
  }
}

/**
 * Enforces conditional write capability (`release_impact` with `createGoal`) and
 * optional explicit 06b permissions (`config.permissions`) on release MCP tools.
 */
export function authorizeReleaseTool(
  config: Config,
  name: string,
  input: unknown
): ToolResult | null {
  const requiredPermission = requiredReleasePermission(name, input)
  if (!requiredPermission) return null

  const args =
    input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  if (name === 'release_impact' && args.createGoal === true) {
    const writeDenied = requireToolCapability(config, 'goal.manage', 'write')
    if (writeDenied) return writeDenied
  }

  if (config.permissions && !config.permissions.includes(requiredPermission)) {
    return toolError({
      code: 'projects/forbidden',
      message: `Missing required permission '${requiredPermission}' for ${name}.`,
    })
  }
  return null
}

/** Tool-level authority denial for a tool name, or null when allowed. */
export function toolPolicyDenial(
  config: Config,
  name: string
): ToolResult | null {
  const policy = MCP_TOOL_POLICY[name]
  if (!policy)
    return effectiveAuthorityRole(config) !== 'orchestrator'
      ? toolError({
          code: 'auth/forbidden-capability',
          message: 'This tool has no delegated authority policy.',
        })
      : null
  if (
    Boolean(config.principal) &&
    ['access_request', 'access_request_get'].includes(name)
  )
    return null
  return requireToolCapability(config, policy.capability, policy.access)
}

/**
 * Whether the principal could call the tool, by the same tool-level check the
 * wrapped handler runs, without resolving a target resource.
 */
export function policyPreview(
  name: string,
  config: Config
): { allowed: boolean; reason?: string } {
  const denied = toolPolicyDenial(config, name)
  if (!denied) return { allowed: true }
  const error = (
    denied.structuredContent as { error?: { message?: string } } | undefined
  )?.error
  return { allowed: false, reason: error?.message }
}

/** Enforce authority on every invocation, including tools on the full surface. */
export function withToolAuthorization(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: unknown,
        handler: (...args: unknown[]) => Promise<ToolResult>
      ) => {
        const issueTarget = issueTargetDefinition(name, definition)
        return register(name, issueTarget.definition, (...args: unknown[]) => {
          if (issueTarget.target === 'issue' || issueTarget.target === 'ref')
            args[0] = normalizeIssueTarget(args[0], issueTarget.target)
          return withWorkSession(
            args[1],
            () =>
              withToolErrorBoundary(async (): Promise<ToolResult> => {
                // Revocation, rotation, and execution termination invalidate a token
                // before its expiry; startup verification cannot enforce that.
                if (config.delegationToken) {
                  try {
                    const principal = await resolveDelegationPrincipal(
                      client,
                      config
                    )
                    if (!principal)
                      throw new DelegationError('Missing delegation token')
                    config.principal = principal
                  } catch (error) {
                    if (!(error instanceof DelegationError)) throw error
                    return toolError({
                      code: 'auth/credential-rejected',
                      message: 'The delegation credential is no longer valid.',
                    })
                  }
                }
                const policy = MCP_TOOL_POLICY[name]
                if (
                  config.principal &&
                  Math.floor(Date.now() / 1000) >= config.principal.expiresAt
                )
                  return toolError({
                    code: 'auth/credential-expired',
                    message: 'The delegation credential has expired.',
                  })
                const explainDenial = (result: ToolResult): ToolResult => {
                  const principal = config.principal
                  const denial = (
                    result.structuredContent as
                      | {
                          error?: {
                            code?: string
                            message?: string
                            details?: unknown
                          }
                        }
                      | undefined
                  )?.error
                  if (
                    !principal ||
                    !denial ||
                    ![
                      'auth/forbidden-capability',
                      'projects/forbidden',
                    ].includes(denial.code ?? '') ||
                    denial.details
                  )
                    return result
                  const input =
                    args[0] && typeof args[0] === 'object'
                      ? (args[0] as Record<string, unknown>)
                      : {}
                  return toolError({
                    code: denial.code!,
                    message:
                      denial.message ??
                      'The delegated credential cannot perform this operation.',
                    details: {
                      operation: name,
                      resource:
                        input.issue ??
                        input.issueId ??
                        input.ref ??
                        input.execution ??
                        input.finding ??
                        input.run ??
                        name,
                      missingScope: policy?.capability ?? name,
                      currentScope: {
                        ...principal.grant,
                        readIssueIds: principal.readIssueIds ?? [],
                        extraIssueGrants: principal.extraIssueGrants ?? [],
                        capabilities: principal.capabilities,
                        role: principal.role,
                      },
                    },
                    nextAction:
                      'Call access_request with the associated issue and continue independent work.',
                  })
                }
                const denied = toolPolicyDenial(config, name)
                if (denied) {
                  if (!policy || !config.principal) return denied
                  const denial = (
                    denied.structuredContent as
                      | { error?: { code?: string; message?: string } }
                      | undefined
                  )?.error
                  if (denial?.code !== 'auth/forbidden-capability')
                    return denied
                  const input =
                    args[0] && typeof args[0] === 'object'
                      ? (args[0] as Record<string, unknown>)
                      : {}
                  return toolError({
                    code: 'auth/forbidden-capability',
                    message: `The delegated credential cannot perform ${name}: ${denial.message ?? 'outside the delegated subset'}.`,
                    details: {
                      operation: name,
                      resource:
                        input.issue ??
                        input.ref ??
                        input.execution ??
                        input.finding ??
                        input.run ??
                        name,
                      missingScope: policy.capability,
                      currentScope: {
                        ...config.principal.grant,
                        readIssueIds: config.principal.readIssueIds ?? [],
                        extraIssueGrants:
                          config.principal.extraIssueGrants ?? [],
                        capabilities: config.principal.capabilities,
                        role: config.principal.role,
                      },
                    },
                    nextAction:
                      'Call access_request with the associated issue and continue independent work.',
                  })
                }
                const boundExecutionId =
                  config.principal?.grant.executionId ?? callerExecutionId()
                const legacyCompletion =
                  name === 'execution_update' &&
                  args[0] &&
                  typeof args[0] === 'object' &&
                  (args[0] as Record<string, unknown>).status === 'completed' &&
                  (args[0] as Record<string, unknown>).execution ===
                    boundExecutionId
                if (
                  boundExecutionId &&
                  policy?.access === 'write' &&
                  !STARTUP_OR_REPLAY_TOOLS.has(name) &&
                  !name.startsWith('session_') &&
                  (config.profile ?? 'agent') !== 'agent' &&
                  config.profile !== 'worker' &&
                  !legacyCompletion
                ) {
                  const execution = await client.delivery.executions.retrieve(
                    config.organizationId,
                    boundExecutionId
                  )
                  if (execution.error) return toolError(execution.error)
                  if (!['queued', 'running'].includes(execution.data.status))
                    return toolError({
                      code: 'EXECUTION_TERMINAL',
                      nextAction:
                        'Start a new Run/Execution to continue implementation.',
                      message:
                        'Start a new Run/Execution to continue implementation. The bound Execution is terminal.',
                    })
                }
                const releaseDenied = authorizeReleaseTool(
                  config,
                  name,
                  args[0]
                )
                if (releaseDenied) return explainDenial(releaseDenied)
                const workDenied = await authorizeWorkMutation(
                  client,
                  config,
                  name,
                  args[0]
                )
                if (workDenied) return explainDenial(workDenied)
                const result = explainDenial(await handler(...args))
                if (
                  (config.profile ?? 'agent') === 'agent' ||
                  config.profile === 'worker' ||
                  name.startsWith('session_') ||
                  name === 'sessions_list'
                ) {
                  const write =
                    (
                      definition as {
                        annotations?: { readOnlyHint?: boolean }
                      }
                    ).annotations?.readOnlyHint !== true
                  return agentTrackingResult(
                    result,
                    write &&
                      !getCurrentSession() &&
                      !config.principal?.grant.executionId &&
                      !callerExecutionId() &&
                      ![
                        'session_update',
                        'session_end',
                        'execution_report_submit',
                      ].includes(name)
                  )
                }
                const root = (
                  args[0] && typeof args[0] === 'object' ? args[0] : {}
                ) as Record<string, unknown>
                if (policy?.access !== 'write') return result
                const record =
                  root.input && typeof root.input === 'object'
                    ? (root.input as Record<string, unknown>)
                    : root
                const warnings = documentWritingWarnings({
                  title:
                    typeof record.title === 'string' ? record.title : undefined,
                  body: [record.body, record.bodyMarkdown, record.description]
                    .filter(
                      (value): value is string => typeof value === 'string'
                    )
                    .join('\n'),
                  comment: name.includes('comment'),
                })
                if (!warnings.length) return result
                return {
                  ...result,
                  content: [
                    ...result.content,
                    {
                      type: 'text',
                      text: `Writing guidance:\n${warnings.map((warning) => `- ${warning}`).join('\n')}`,
                    },
                  ],
                }
              })(args[0]),
            config.organizationId
          )
        })
      }
    },
  })
}
