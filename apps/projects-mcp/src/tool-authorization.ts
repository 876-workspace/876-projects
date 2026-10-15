import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { effectiveAuthorityRole, requireToolCapability } from './authorization'
import type { Config } from './config'
import { toolError, withToolErrorBoundary, type ToolResult } from './format'
import { DelegationError, resolveDelegationPrincipal } from './principal'
import { MCP_TOOL_POLICY } from './tool-policy'
import { documentWritingWarnings } from '@876/projects/document-quality'
import {
  invalidateRuntimeGuidance,
  readRuntimeGuidance,
} from './runtime-guidance'
import { trackingReminders } from './tracking-reminders'
import { callerExecutionId } from './authorization'
import { authorizeWorkMutation } from './work-authorization'
import {
  withWorkSession,
  admitStartedSession,
  guidanceSessionKey,
} from './work-session'
import {
  takeUndeliveredCards,
  formatCardDelivery,
  clearDeliveredCards,
} from './work-structure-cards'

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
      ) =>
        register(name, definition, (...args: unknown[]) =>
          withWorkSession(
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
                  !policy &&
                  effectiveAuthorityRole(config) !== 'orchestrator'
                )
                  return toolError({
                    code: 'auth/forbidden-capability',
                    message: 'This tool has no delegated authority policy.',
                  })
                if (policy) {
                  const denied = requireToolCapability(
                    config,
                    policy.capability,
                    policy.access
                  )
                  if (denied) return denied
                }
                const workDenied = await authorizeWorkMutation(
                  client,
                  config,
                  name,
                  args[0]
                )
                if (workDenied) return workDenied
                let result = await handler(...args)
                if (!result.isError) {
                  const cardText = formatCardDelivery(
                    takeUndeliveredCards(name)
                  )
                  if (cardText)
                    result = {
                      ...result,
                      content: [
                        ...result.content,
                        { type: 'text', text: cardText },
                      ],
                    }
                  if (name === 'harness_sessions_complete') {
                    const key = guidanceSessionKey()
                    if (key) clearDeliveredCards(key)
                  }
                }
                if (!result.isError && name === 'development_session_start') {
                  const input = args[0] as { workIntent?: { issueId?: string } }
                  const output = result.structuredContent as
                    { sessionId?: string } | undefined
                  if (input.workIntent?.issueId && output?.sessionId) {
                    const admissionError = await admitStartedSession(
                      client,
                      config,
                      output.sessionId,
                      input.workIntent.issueId
                    )
                    if (admissionError)
                      result = {
                        ...result,
                        content: [
                          ...result.content,
                          {
                            type: 'text',
                            text: `Live admission degraded [${admissionError.code}]: ${admissionError.message}`,
                          },
                        ],
                      }
                  }
                }
                if (policy?.access === 'write')
                  invalidateRuntimeGuidance(client)
                result = {
                  ...result,
                  content: [
                    ...result.content,
                    {
                      type: 'text',
                      text: `Projects tracking reminders:\n${trackingReminders(
                        name,
                        Boolean(
                          config.principal?.grant.executionId ??
                          callerExecutionId()
                        )
                      )
                        .map((hint) => `- ${hint}`)
                        .join('\n')}`,
                    },
                  ],
                }
                if (result.isError) return result
                const input = args[0]
                if (!input || typeof input !== 'object') return result
                const root = input as Record<string, unknown>
                // An advisory lookup must never turn a committed write into an
                // apparent failure (and invite duplicate retries).
                let guidance: string[]
                try {
                  const executionId =
                    config.principal?.grant.executionId ?? callerExecutionId()
                  const boundary =
                    name === 'runs_complete'
                      ? 'handoff'
                      : name === 'runs_update' && root.status === 'verifying'
                        ? 'verification'
                        : 'tool'
                  const snapshot =
                    executionId && name !== 'execution_runtime_guidance'
                      ? await readRuntimeGuidance(
                          client,
                          config,
                          executionId,
                          boundary
                        )
                      : null
                  guidance = snapshot?.error
                    ? [
                        'GUIDANCE_NOT_RESOLVED: Runtime state unavailable. Preserve this successful result and repair tracking.',
                      ]
                    : (snapshot?.data.obligations ?? [])
                        .slice(0, 3)
                        .map((item) => `${item.code}: ${item.message}`)
                } catch {
                  guidance = [
                    'GUIDANCE_NOT_RESOLVED: Tracking compliance could not be checked. Preserve the successful tool result; verify the assignment and adapter observation through recovery.',
                  ]
                }
                if (guidance.length)
                  result = {
                    ...result,
                    content: [
                      ...result.content,
                      {
                        type: 'text',
                        text: `Required guidance at this boundary:\n${guidance.join('\n')}`,
                      },
                    ],
                  }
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
        )
    },
  })
}
