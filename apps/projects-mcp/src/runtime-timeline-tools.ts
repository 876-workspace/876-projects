import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  executionItemsPageSchema,
  executionTimelineSchema,
  executionTurnSchema,
  observerStatusSchema,
  taskRollupListSchema,
} from '@876/projects/contracts'
import type { Config } from './config'
import {
  callerIdentityError,
  effectiveAuthorityRole,
  effectiveCallerExecutionId,
  requireReadCapability,
} from './authorization'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format'

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

/**
 * Self-scoped execution resolution shared by the flight-recorder
 * reads: the target defaults to the calling execution and
 * non-orchestrators may only inspect their own.
 */
function resolveSelfScope(
  config: Config,
  executionId: string | undefined
):
  | { target: string }
  | { error: ToolResult } {
  const role = effectiveAuthorityRole(config)
  const caller = effectiveCallerExecutionId(config)
  const target = executionId ?? caller
  if (target === null) return { error: callerIdentityError() }
  if (role !== 'orchestrator' && target !== caller)
    return {
      error: toolError({
        code: 'auth/forbidden-capability',
        message:
          'Non-orchestrator roles may only inspect their own execution runtime state.',
      }),
    }
  const readAuthz = requireReadCapability(config, 'execution.self.read', {
    executionId: target,
  })
  if (readAuthz) return { error: readAuthz }
  return { target }
}

const executionInputSchema = z.object({
  executionId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Execution to inspect. Defaults to the calling execution; non-orchestrators may only inspect their own.'
    ),
})

const timelineInputSchema = executionInputSchema.extend({
  turnId: z.string().min(1).optional().describe('Restrict to one turn.'),
  kinds: z
    .array(z.string().min(1))
    .optional()
    .describe('Restrict to item kinds (tool_call, command, edit, model_call, ...).'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .describe('Maximum items; defaults to 200.'),
  cursor: z.string().min(1).optional().describe('Opaque page cursor.'),
})

export async function handleExecutionTimelineGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = timelineInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const scope = resolveSelfScope(config, parsed.data.executionId)
  if ('error' in scope) return scope.error
  const result = await client.runtime.timeline(
    config.organizationId,
    scope.target,
    {
      ...(parsed.data.turnId !== undefined
        ? { turnId: parsed.data.turnId }
        : {}),
      ...(parsed.data.kinds !== undefined ? { kinds: parsed.data.kinds } : {}),
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.cursor !== undefined
        ? { cursor: parsed.data.cursor }
        : {}),
    }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data), result.data)
}

export async function handleExecutionTurnsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const scope = resolveSelfScope(config, parsed.data.executionId)
  if ('error' in scope) return scope.error
  const result = await client.runtime.turns(
    config.organizationId,
    scope.target
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data), result.data)
}

export async function handleExecutionItemsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = timelineInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const scope = resolveSelfScope(config, parsed.data.executionId)
  if ('error' in scope) return scope.error
  const result = await client.runtime.items(
    config.organizationId,
    scope.target,
    {
      ...(parsed.data.turnId !== undefined
        ? { turnId: parsed.data.turnId }
        : {}),
      ...(parsed.data.kinds !== undefined ? { kinds: parsed.data.kinds } : {}),
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.cursor !== undefined
        ? { cursor: parsed.data.cursor }
        : {}),
    }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data), result.data)
}

export async function handleExecutionRollupGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const scope = resolveSelfScope(config, parsed.data.executionId)
  if ('error' in scope) return scope.error
  const execution = await client.delivery.executions.retrieve(
    config.organizationId,
    scope.target
  )
  if (execution.error) return toolError(execution.error)
  const result = await client.runtime.taskRollups(
    config.organizationId,
    execution.data.runId
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data), result.data)
}

export async function handleObserverStatusGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const scope = resolveSelfScope(config, parsed.data.executionId)
  if ('error' in scope) return scope.error
  const result = await client.runtime.observer(
    config.organizationId,
    scope.target
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data), result.data)
}

export function registerRuntimeTimelineTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'execution_timeline_get',
    {
      description:
        'Read one execution flight-recorder timeline: runtime turns and items interleaved with semantic verification, report, and run entries. Narrow diagnostic read; supports turn/kind filters and cursor paging.',
      annotations: read,
      inputSchema: timelineInputSchema,
      outputSchema: executionTimelineSchema,
    },
    withToolErrorBoundary((input) =>
      handleExecutionTimelineGet(client, config, input)
    )
  )
  server.registerTool(
    'execution_turns_list',
    {
      description:
        'List runtime turn brackets for one execution: open and closed turns with stop reasons. Narrow diagnostic read.',
      annotations: read,
      inputSchema: executionInputSchema,
      outputSchema: z.array(executionTurnSchema),
    },
    withToolErrorBoundary((input) =>
      handleExecutionTurnsList(client, config, input)
    )
  )
  server.registerTool(
    'execution_items_list',
    {
      description:
        'List flight-recorder items for one execution: tool, model, approval, subagent, compaction, and error items with cursor paging and turn/kind filters.',
      annotations: read,
      inputSchema: timelineInputSchema,
      outputSchema: executionItemsPageSchema,
    },
    withToolErrorBoundary((input) =>
      handleExecutionItemsList(client, config, input)
    )
  )
  server.registerTool(
    'execution_rollup_get',
    {
      description:
        'Read derived per-task runtime rollups for the calling execution run: elapsed/model/tool/wait/quiet time, tool counts, edits, tokens, and cost. Rollups are derived, never authoritative.',
      annotations: read,
      inputSchema: executionInputSchema,
      outputSchema: taskRollupListSchema,
    },
    withToolErrorBoundary((input) =>
      handleExecutionRollupGet(client, config, input)
    )
  )
  server.registerTool(
    'observer_status_get',
    {
      description:
        'Read observer health for one execution: capability matrix, recognized classes, heartbeat freshness, and binding generation. Unbound executions report a null observer.',
      annotations: read,
      inputSchema: executionInputSchema,
      outputSchema: observerStatusSchema,
    },
    withToolErrorBoundary((input) =>
      handleObserverStatusGet(client, config, input)
    )
  )
}
