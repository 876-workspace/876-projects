import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  developmentResumeInputSchema,
  developmentResumeResultSchema,
} from '@876/projects/contracts'
import type { Config } from './config'
import {
  effectiveAuthorityRole,
  effectiveCallerExecutionId,
  requireWriteCapability,
} from './authorization'
import { nativeWorkSessionKey } from './work-session'
import { attachNativePresence } from './capture/native-companion'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'

export const developmentResumeToolSchema = developmentResumeInputSchema
  .omit({ executionId: true })
  .extend({
    nativeSession: developmentResumeInputSchema.shape.nativeSession.optional(),
  })

export async function handleDevelopmentResume(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof developmentResumeToolSchema>
) {
  const caller = effectiveCallerExecutionId(config)
  const worker = effectiveAuthorityRole(config) !== 'orchestrator'
  const denied = requireWriteCapability(
    config,
    worker ? 'execution.self.write' : 'work.prepare',
    worker && caller ? { executionId: caller } : undefined
  )
  if (denied) return denied
  const nativeId = nativeWorkSessionKey()
  // Per-request host identity wins over a copied model argument.
  if (
    !nativeId ||
    (input.nativeSession && input.nativeSession.sessionId !== nativeId)
  )
    return toolError(
      'projects/authorization-context-unavailable',
      'The MCP host must supply this actual native session identity.'
    )
  const harness =
    input.nativeSession?.harness ??
    process.env.PROJECTS_HARNESS_KEY ??
    (process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID
      ? 'codex'
      : process.env.CLAUDE_SESSION_ID
        ? 'claude-code'
        : null)
  if (!harness)
    return toolError(
      'projects/authorization-context-unavailable',
      'Supply the actual harness in nativeSession; the host did not report it.'
    )
  const request = {
    ...input,
    nativeSession: { sessionId: nativeId, harness },
    ...(worker && caller
      ? {
          executionId: caller,
          runId:
            input.runId ??
            config.principal?.grant.runId ??
            process.env.PROJECTS_WORKER_RUN_ID,
        }
      : {}),
  }
  let response = await client.delivery.resume(config.organizationId, request)
  if (response.error) return toolError(response.error)
  if (
    response.data.runtime &&
    response.data.status === 'runtime-repair-required'
  ) {
    const initial = response.data.runtime
    const execution = await client.delivery.executions.retrieve(
      config.organizationId,
      response.data.runtime.executionId
    )
    if (execution.error) return toolError(execution.error)
    await attachNativePresence(client, config, execution.data, {
      waitForObservation: true,
    })
    // This is internal startup coordination, never another model-visible call.
    response = await client.delivery.resume(config.organizationId, request)
    if (response.error) return toolError(response.error)
    if (response.data.runtime) {
      response.data.runtime.reusedExecution = initial.reusedExecution
      response.data.runtime.predecessorExecutionId =
        initial.predecessorExecutionId
    }
  }
  const result = response.data
  return toolSuccess(
    result.status === 'ready'
      ? 'RESUME READY. Existing assignment and authoritative context restored. Inspect git status, git diff and modified files, then continue implementation. Do not repeat intake or returned context reads.'
      : `${result.code}: ${result.nextAction}. Blocking=${result.blocking}; retryable=${result.retryable}.`,
    result
  )
}

export function registerDevelopmentResumeTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'development_resume',
    {
      description:
        'Resume known unfinished work in one call. Resolves the existing assignment, restores bounded authoritative context and binds the actual native runtime. After ready, inspect the worktree immediately; do not repeat intake, discovery or presence verification.',
      inputSchema: developmentResumeToolSchema,
      outputSchema: developmentResumeResultSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary((input) =>
      handleDevelopmentResume(client, config, input)
    )
  )
}
