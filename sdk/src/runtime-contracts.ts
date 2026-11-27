import { z } from 'zod'
import { observerCapabilitiesSchema } from './runtime/capabilities.js'

export const runtimeObserverRegistrationSchema = z.strictObject({
  projectId: z.string().min(1).max(200).nullable().optional(),
  externalSessionId: z.string().min(1).max(300),
  harnessKey: z.string().min(1).max(100),
  harnessVersion: z.string().max(100).nullable().optional(),
  adapterInstanceId: z.string().min(1).max(300).optional(),
  capabilities: observerCapabilitiesSchema.optional(),
  machineId: z.string().min(1).max(200).nullable().optional(),
  executionId: z.string().min(1).optional(),
  harnessSessionId: z.string().min(1).optional(),
  issueId: z.string().min(1).optional(),
})
export type RuntimeObserverRegistration = z.infer<
  typeof runtimeObserverRegistrationSchema
>

export const runtimeObserverCredentialSchema = z.object({
  id: z.string(),
  token: z.string(),
  expiresAt: z.number(),
})

/**
 * Flight-recorder read contracts (§16–17). These mirror the API
 * serializers byte-for-shape; MCP tools and the web app consume them
 * instead of inventing parallel shapes.
 */

export const executionTurnSchema = z.object({
  object: z.literal('projects.execution-turn'),
  id: z.string(),
  executionId: z.string().nullable(),
  nativeTurnId: z.string().nullable(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  stopReason: z.string().nullable(),
  provenance: z.string(),
})
export type ExecutionTurnContract = z.infer<typeof executionTurnSchema>

export const modelCallSchema = z.object({
  object: z.literal('projects.model-call'),
  itemId: z.string(),
  model: z.string().nullable(),
  tokensIn: z.number().nullable(),
  tokensOut: z.number().nullable(),
  tokensCached: z.number().nullable(),
  latencyMs: z.number().nullable(),
  costUsd: z.number().nullable(),
  statusCode: z.string().nullable(),
})
export type ModelCallContract = z.infer<typeof modelCallSchema>

export const executionItemKindSchema = z.enum([
  'tool_call',
  'command',
  'edit',
  'mcp_call',
  'model_call',
  'approval',
  'subagent',
  'compaction',
  'error',
])
export const executionItemStatusSchema = z.enum([
  'in_progress',
  'completed',
  'failed',
])

export const executionItemSchema = z.object({
  object: z.literal('projects.execution-item'),
  id: z.string(),
  executionId: z.string().nullable(),
  turnId: z.string().nullable(),
  kind: z.string(),
  title: z.string(),
  status: z.string(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  durationMs: z.number().nullable(),
  safeAttributes: z.record(z.string(), z.unknown()),
  contentRef: z.string().nullable(),
  provenance: z.string(),
  modelCall: modelCallSchema.nullable(),
})
export type ExecutionItemContract = z.infer<typeof executionItemSchema>

export const semanticTimelineEntrySchema = z.object({
  entry: z.literal('semantic'),
  id: z.string(),
  occurredAt: z.number(),
  title: z.string(),
  status: z.string(),
  source: z.enum(['verification', 'report', 'run']),
  executionId: z.string().nullable(),
})

export const timelineEntrySchema = z.union([
  z.object({
    entry: z.literal('turn'),
    turn: executionTurnSchema,
  }),
  z.object({
    entry: z.literal('item'),
    item: executionItemSchema,
  }),
  semanticTimelineEntrySchema,
])
export type TimelineEntryContract = z.infer<typeof timelineEntrySchema>

export const executionTimelineSchema = z.object({
  executionId: z.string(),
  runId: z.string(),
  turns: z.array(executionTurnSchema),
  entries: z.array(timelineEntrySchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type ExecutionTimelineContract = z.infer<typeof executionTimelineSchema>

export const executionItemsPageSchema = z.object({
  items: z.array(executionItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})

export const taskRollupSchema = z.object({
  object: z.literal('projects.task-rollup'),
  id: z.string(),
  runId: z.string(),
  taskId: z.string(),
  executionId: z.string().nullable(),
  computedAt: z.number(),
  windowStart: z.number().nullable(),
  windowEnd: z.number().nullable(),
  elapsedMs: z.number(),
  modelMs: z.number(),
  toolMs: z.number(),
  humanWaitMs: z.number(),
  quietMs: z.number(),
  toolCount: z.number(),
  failedTools: z.number(),
  editCount: z.number(),
  filesTouched: z.number(),
  tokensIn: z.number().nullable(),
  tokensOut: z.number().nullable(),
  costUsd: z.number().nullable(),
  derived: z.boolean(),
})
export type TaskRollupContract = z.infer<typeof taskRollupSchema>

export const taskRollupListSchema = z.array(taskRollupSchema)

export const runtimeObserverSchema = z.object({
  object: z.literal('projects.runtime-observer'),
  id: z.string(),
  projectId: z.string().nullable(),
  externalSessionId: z.string(),
  harnessKey: z.string(),
  harnessVersion: z.string().nullable(),
  health: z.string(),
  lastHeartbeatAt: z.number().nullable(),
  lastRecognizedEventAt: z.number().nullable(),
  recognizedEventCount: z.number(),
  malformedEventCount: z.number(),
  startedAt: z.number(),
  stoppedAt: z.number().nullable(),
})

export const timelineQuerySchema = z.object({
  turnId: z.string().min(1).optional(),
  kinds: z.array(z.string().min(1)).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
  cursor: z.string().min(1).optional(),
})
export type TimelineQuery = z.infer<typeof timelineQuerySchema>
