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
                if (
                  !policy &&
                  effectiveAuthorityRole(config) !== 'orchestrator'
                )
                  return toolError({
                    code: 'auth/forbidden-capability',
                    message: 'This tool has no delegated authority policy.',
                  })
                if (
                  policy &&
                  !(
                    config.principal?.scopeVersion === 2 &&
                    ['access_request', 'access_request_get'].includes(name)
                  )
                ) {
                  const denied = requireToolCapability(
                    config,
                    policy.capability,
                    policy.access
                  )
                  if (denied) {
                    if (!config.principal) return denied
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
