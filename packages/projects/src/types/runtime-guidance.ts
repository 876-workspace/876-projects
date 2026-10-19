import { z } from 'zod'

export const runtimeGuidanceBoundarySchema = z.enum([
  'tool',
  'startup',
  'resume',
  'compact',
  'verification',
  'handoff',
  'stop',
])
export const runtimeGuidanceItemSchema = z.object({
  code: z.enum([
    'ACTIVE_EXECUTION',
    'PRESENCE_MISSING',
    'PRESENCE_VERIFY_DUE',
    'TASKS_MISSING',
    'TASKS_RECONCILE_DUE',
    'RUN_PHASE_RECONCILE',
    'VERIFICATION_PENDING',
    'DEVELOPMENT_LINK_MISSING',
    'REPORT_PENDING',
    'CHILD_EXECUTIONS_ACTIVE',
    'COMPLETION_NOT_READY',
    'FINALIZATION_READY',
    'TRACKING_DEGRADED',
    'AUTH_RECOVERY_REQUIRED',
    'TELEMETRY_DEGRADED',
    'DOCS_CONTEXT_DUE',
    'DOCS_HEALTH_FAILING',
    'DOCS_UNRESOLVED',
  ]),
  severity: z.enum(['info', 'important', 'required']),
  message: z.string(),
  actionTool: z.string().optional(),
})
const count = z.number().int().nonnegative().nullable()
export const runtimeGuidanceSnapshotSchema = z.object({
  lifecycle: z
    .object({
      readiness: z.enum(['not-ready', 'ready', 'blocked', 'terminal']),
      nextAction: z.literal('runs_complete').optional(),
    })
    .optional(),
  generatedAt: z.number(),
  assignment: z.object({
    projectId: z.string().nullable(),
    issueId: z.string().nullable(),
    runId: z.string().nullable(),
    executionId: z.string().nullable(),
    harnessSessionId: z.string().nullable(),
  }),
  identity: z.object({
    externalSessionId: z.string().nullable(),
    harness: z.string().nullable(),
    model: z.string().nullable(),
    reasoning: z.string().nullable(),
  }),
  presence: z.object({
    state: z.enum(['live', 'recent', 'offline', 'unknown']),
    leaseObservedAt: z.number().nullable(),
    expiresAt: z.number().nullable(),
  }),
  tasks: z.object({
    total: count,
    completed: count,
    inProgress: count,
    blocked: count,
    stale: z.boolean(),
  }),
  run: z.object({
    status: z.string().nullable(),
    currentStep: z.string().nullable(),
  }),
  verification: z.object({ passed: count, failed: count, pending: count }),
  development: z.object({
    branchLinked: z.boolean(),
    commitLinked: z.boolean(),
    prLinked: z.boolean(),
    branch: z.string().nullable(),
    pr: z.string().nullable(),
  }),
  docs: z.object({
    requirement: z.string().nullable(),
    reason: z.string().nullable(),
  }),
  obligations: z.array(runtimeGuidanceItemSchema),
})
export type RuntimeGuidanceSnapshot = z.infer<
  typeof runtimeGuidanceSnapshotSchema
>
export type RuntimeGuidanceItem = z.infer<typeof runtimeGuidanceItemSchema>
export type RuntimeGuidanceBoundary = z.infer<
  typeof runtimeGuidanceBoundarySchema
>
