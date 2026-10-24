import { getCurrentSession } from './agent-session-tools'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { z } from 'zod'
import { runtimeGuidanceSnapshotSchema } from '@876/projects/guidance'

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
import { trackingReminders, agentTrackingResult } from './tracking-reminders'
import { observeResumeTool, observeResumeRead } from './resume-telemetry'
import { issueTargetDefinition, normalizeIssueTarget } from './issue-targets'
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

const STARTUP_OR_REPLAY_TOOLS = new Set([
  'development_resume',
  'development_work_prepare',
  'development_session_start',
  'harness_sessions_create_or_resume',
  'authorization_record',
  'runs_create',
  'execution_create',
  'runs_complete',
])

function lifecycleDefinition(definition: unknown) {
  if (
    !definition ||
    typeof definition !== 'object' ||
    !('outputSchema' in definition) ||
    !(definition.outputSchema instanceof z.ZodObject)
  )
    return definition
  return {
    ...definition,
    outputSchema: definition.outputSchema.extend({
      lifecycle: runtimeGuidanceSnapshotSchema.shape.lifecycle,
    }),
  }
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
        return register(
          name,
          lifecycleDefinition(issueTarget.definition),
          (...args: unknown[]) => {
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
                        message:
                          'The delegation credential is no longer valid.',
                      })
                    }
                  }
                  const policy = MCP_TOOL_POLICY[name]
                  observeResumeTool(name, policy?.access)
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
                  const boundExecutionId =
                    config.principal?.grant.executionId ?? callerExecutionId()
                  const legacyCompletion =
                    name === 'execution_update' &&
                    args[0] &&
                    typeof args[0] === 'object' &&
                    (args[0] as Record<string, unknown>).status ===
                      'completed' &&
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
                  if (workDenied) return workDenied
                  let result = await handler(...args)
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
                      write && !getCurrentSession() && name !== 'session_end'
                    )
                  }
                  if (!result.isError && policy?.access === 'read')
                    observeResumeRead(name, args[0])
                  if (name === 'development_resume' && !result.isError) {
                    const resumed =
                      result.structuredContent as import('@876/projects/contracts').DevelopmentResumeResult
                    observeResumeTool(name, policy?.access, resumed)
                    // The workflow envelope already includes authoritative runtime and context.
                    // Avoid appending the old multi-call startup reminders and guidance.
                    return result
                  }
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
                    const input = args[0] as {
                      workIntent?: { issueId?: string }
                    }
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
                    if (snapshot?.data?.lifecycle)
                      result = {
                        ...result,
                        structuredContent: {
                          ...(result.structuredContent &&
                          typeof result.structuredContent === 'object'
                            ? result.structuredContent
                            : {}),
                          lifecycle: snapshot.data.lifecycle,
                        },
                      }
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
                      typeof record.title === 'string'
                        ? record.title
                        : undefined,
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
          }
        )
      }
    },
  })
}
