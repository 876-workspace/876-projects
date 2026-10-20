import { z } from 'zod'
import { projectIdentitySchema } from './project-identity'
import { trackingWarningSchema, workIntentSchema } from './work-intake'

import {
  taskClassSchema,
  taskStatusSchema,
  executionRoleSchema,
  executionStatusSchema,
  reasoningEffortSchema,
  reportResultSchema,
  runStatusSchema,
  runResultSchema,
  runStrategySchema,
  stepStatusSchema,
  type ExecutionRole,
  type ReportResult,
} from './delivery-enums'
import { createListSchema } from './list-schema'
import { executionConfigurationSchema } from './ai-runtime'
import {
  executionDisplayStateDetailSchema,
  executionDisplayStateSchema,
} from './runtime/display-state'
import { executionRuntimeDimensionsSchema } from './runtime/projection'

export const EXECUTION_REPORT_KINDS = [
  'orchestration',
  'implementation',
  'review',
  'research',
  'verification',
  'investigation',
  'handoff',
  'general',
  'migration',
  'performance',
  'security-review',
] as const
export const executionReportKindSchema = z.enum(EXECUTION_REPORT_KINDS)
export type ExecutionReportKind = z.infer<typeof executionReportKindSchema>
export const EXECUTION_REPORT_STATUSES = [
  'partial',
  'final',
  'superseded',
] as const
export const executionReportStatusSchema = z.enum(EXECUTION_REPORT_STATUSES)
export type ExecutionReportStatus = z.infer<typeof executionReportStatusSchema>

export const executionReportSchema = z.object({
  object: z.literal('projects.execution-report'),
  id: z.string(),
  tenantId: z.string(),
  executionId: z.string(),
  sequence: z.number().int().positive(),
  kind: executionReportKindSchema,
  status: executionReportStatusSchema,
  result: reportResultSchema.nullable(),
  title: z.string(),
  summary: z.string(),
  bodyMarkdown: z.string(),
  sourceRef: z.string().nullable(),
  artifactType: z.string().nullable().default(null),
  artifactMetadata: z.record(z.string(), z.unknown()).nullable().default(null),
  supersedesReportId: z.string().nullable(),
  submittedAt: z.number(),
  finalizedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ExecutionReport = z.infer<typeof executionReportSchema>
export const executionReportListSchema = createListSchema(executionReportSchema)
export type ExecutionReportList = z.infer<typeof executionReportListSchema>

export const executionReportSummarySchema = executionReportSchema
  .omit({ bodyMarkdown: true })
  .extend({
    modelKey: z.string().nullable(),
    rawModelIdentifier: z.string().nullable(),
    modelProviderKey: z.string().nullable(),
    harnessKey: z.string().nullable(),
    routeKey: z.string().nullable(),
    artifactType: z.string().nullable().default(null),
    role: executionRoleSchema,
    issueId: z.string(),
    issueIdentifier: z.string(),
    projectId: z.string(),
    projectKey: z.string(),
    runId: z.string(),
    runNumber: z.number().int().positive(),
  })
export type ExecutionReportSummary = z.infer<
  typeof executionReportSummarySchema
>
export const executionReportSummaryListSchema = createListSchema(
  executionReportSummarySchema
)
export type ExecutionReportSummaryList = z.infer<
  typeof executionReportSummaryListSchema
>

export interface CreateExecutionReportInput {
  kind?: ExecutionReportKind
  title?: string
  summary?: string
  bodyMarkdown: string
  status?: 'partial' | 'final'
  result?: ReportResult | null
  sourceRef?: string | null
  supersedesReportId?: string | null
}
export interface FinalizeExecutionReportInput {
  result: ReportResult
  title?: string
  summary?: string
  bodyMarkdown?: string
}
export interface ListExecutionReportsQuery {
  projectId?: string
  issueId?: string
  runId?: string
  executionId?: string
  kind?: ExecutionReportKind | ExecutionReportKind[]
  role?: ExecutionRole | ExecutionRole[]
  modelKey?: string | string[]
  modelProviderKey?: string | string[]
  harnessKey?: string | string[]
  routeKey?: string | string[]
  status?: ExecutionReportStatus | ExecutionReportStatus[]
  result?: ReportResult | ReportResult[]
  submittedFrom?: number
  submittedTo?: number
  q?: string
  limit?: number
  startingAfter?: string
}

export const DELIVERY_EVENT_ACTOR_TYPES = [
  'user',
  'execution',
  'system',
] as const
export const deliveryEventActorTypeSchema = z.enum(DELIVERY_EVENT_ACTOR_TYPES)
export type DeliveryEventActorType = z.infer<
  typeof deliveryEventActorTypeSchema
>
export const DELIVERY_EVENT_SUBJECT_TYPES = [
  'run',
  'step',
  'brief',
  'execution',
  'report',
  'decision',
  'verification',
  'development-link',
  'task',
  'delegation-token',
] as const
export const deliveryEventSubjectTypeSchema = z.enum(
  DELIVERY_EVENT_SUBJECT_TYPES
)
export type DeliveryEventSubjectType = z.infer<
  typeof deliveryEventSubjectTypeSchema
>
export const DELIVERY_EVENT_TYPES = [
  'run.created',
  'run.status-changed',
  'run.completed',
  'delivery.finalized',
  'delivery.issue-lifecycle-retried',
  'delivery.resume-requested',
  'execution.interrupted',
  'run.failed',
  'step.created',
  'step.status-changed',
  'brief.created',
  'brief.dispatched',
  'execution.created',
  'execution.continued',
  'execution.delegated',
  'execution.runtime-attribution-changed',
  'execution.started',
  'execution.completed',
  'execution.failed',
  'execution.canceled',
  'execution.quota-exhausted',
  'execution.killed',
  'execution.accepted',
  'report.submitted',
  'report.finalized',
  'report.superseded',
  'decision.created',
  'decision.accepted',
  'decision.rejected',
  'decision.superseded',
  'verification.created',
  'verification.passed',
  'verification.failed',
  'verification.skipped',
  'development-link.created',
  'task.created',
  'task.status-changed',
  'tasks.synced',
  'archive.accessed',
  'delegation-token.issued',
  'delegation-token.rotated',
  'delegation-token.revoked',
  'execution.reconciliation-finding',
] as const
export const deliveryEventTypeSchema = z.enum(DELIVERY_EVENT_TYPES)
export type DeliveryEventType = z.infer<typeof deliveryEventTypeSchema>
export const deliveryEventSchema = z.object({
  object: z.literal('projects.delivery-event'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string(),
  runId: z.string(),
  subjectType: deliveryEventSubjectTypeSchema,
  subjectId: z.string(),
  stepId: z.string().nullable(),
  briefId: z.string().nullable(),
  executionId: z.string().nullable(),
  reportId: z.string().nullable(),
  eventType: deliveryEventTypeSchema,
  actorType: deliveryEventActorTypeSchema,
  actorUserId: z.string().nullable(),
  actorExecutionId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  occurredAt: z.number(),
  createdAt: z.number(),
})
export type DeliveryEvent = z.infer<typeof deliveryEventSchema>
export const deliveryEventListSchema = createListSchema(deliveryEventSchema)
export type DeliveryEventList = z.infer<typeof deliveryEventListSchema>

export const executionPresenceStateSchema = z.enum([
  'live',
  'recent',
  'idle',
  'stale',
  'offline',
])
export type ExecutionPresenceState = z.infer<
  typeof executionPresenceStateSchema
>
export const executionPresenceSchema = z.object({
  state: executionPresenceStateSchema,
  basis: z.enum(['lease', 'activity', 'none']).optional(),
  lastActivityAt: z.number().nullable(),
  ageSeconds: z.number().int().nonnegative().nullable(),
  expiresAt: z.number().nullable(),
})
export type ExecutionPresence = z.infer<typeof executionPresenceSchema>

export const executionAttributionResolutionSchema = z.enum([
  'snapshot',
  'catalogue',
  'raw',
  'unknown',
])
export type ExecutionAttributionResolution = z.infer<
  typeof executionAttributionResolutionSchema
>

export const activeExecutionSummarySchema = z.object({
  id: z.string(),
  parentExecutionId: z.string().nullable().default(null),
  delegationDepth: z.number().nullable().default(null),
  briefId: z.string().nullable().default(null),
  finishedAt: z.number().nullable().default(null),
  harnessVersion: z.string().nullable().default(null),
  controllerHarnessKey: z.string().nullable().default(null),
  runtimeConfiguration: executionConfigurationSchema.nullable().default(null),
  leaseObservedAt: z.number().nullable().default(null),
  lastServerActivityAt: z.number().nullable().default(null),
  modelName: z.string().nullable().default(null),
  harnessName: z.string().nullable().default(null),
  modelIconKey: z.string().nullable().default(null),
  harnessIconKey: z.string().nullable().default(null),
  attributionResolution:
    executionAttributionResolutionSchema.default('unknown'),
  role: executionRoleSchema,
  status: executionStatusSchema,
  modelProviderKey: z.string().nullable().default(null),
  modelKey: z.string().nullable(),
  rawModelIdentifier: z.string().nullable(),
  reasoningEffort: reasoningEffortSchema.nullable().optional(),
  rawReasoningEffort: z.string().nullable().optional(),
  harnessKey: z.string().nullable(),
  routeKey: z.string().nullable(),
  startedAt: z.number().nullable(),
  lastActivityAt: z.number(),
  sessionLastSeenAt: z.number().nullable().optional(),
  sessionStatus: z.enum(['active', 'completed']).nullable().optional(),
  presenceFailure: z
    .object({ code: z.string(), at: z.number() })
    .nullable()
    .optional(),
  presence: executionPresenceSchema.optional(),
  displayState: executionDisplayStateDetailSchema.optional(),
  runtime: executionRuntimeDimensionsSchema.optional(),
  currentActivity: z
    .object({ activity: z.string(), at: z.number() })
    .nullable()
    .optional(),
  runtimeCoverage: z.number().nullable().optional(),
  reportStatus: executionReportStatusSchema.nullable(),
  harnessSessionId: z.string().nullable().default(null),
})
export type ActiveExecutionSummary = z.infer<
  typeof activeExecutionSummarySchema
>
export const liveTaskPreviewSchema = z.strictObject({
  headlineEligible: z.boolean().optional(),
  lintCodes: z.array(z.string()).optional(),
  id: z.string(),
  title: z.string().max(300),
  activeForm: z.string().max(300).nullable().optional(),
  taskClass: taskClassSchema.nullable().optional(),
  status: taskStatusSchema,
  startedAt: z.number().int().nullable(),
  completedAt: z.number().int().nullable(),
})

export const lifecycleViewSchema = z.object({
  section: z.enum(['live', 'waiting', 'attention', 'recent']),
  label: z.string(),
  readiness: z.enum(['not-ready', 'ready', 'blocked', 'terminal']),
  runtime: z.enum(['live', 'no-signal', 'stopped', 'none']),
  reason: z.string().nullable(),
  actions: z
    .array(z.enum(['resume', 'finalize', 'finalize-with-gaps', 'interrupt']))
    .optional(),
})
export const lifecycleHealthSchema = z.object({
  terminalRunWithRunningRoot: z.number().int().nonnegative(),
  successfulRunWithOpenIssue: z.number().int().nonnegative(),
  completedIssueWithActiveRun: z.number().int().nonnegative(),
  successfulRunWithUnresolvedTasks: z.number().int().nonnegative(),
  successfulRunWithUnresolvedVerification: z.number().int().nonnegative(),
  terminalRunWithOpenSteps: z.number().int().nonnegative(),
  nonterminalRunWithoutRuntime: z.number().int().nonnegative(),
  nonterminalRunBeyondInterruptionTtl: z.number().int().nonnegative(),
  readyToFinalize: z.number().int().nonnegative(),
  finalizationSnapshotDecodeFailures: z.number().int().nonnegative(),
})

export const activeDeliveryWorkSchema = z.object({
  lifecycleView: lifecycleViewSchema.optional(),
  runtimeState: executionDisplayStateSchema.optional(),
  activity: z
    .object({
      pill: z.string(),
      detail: z.string().nullable(),
      github: z.boolean(),
      source: z.enum(['github', 'step', 'task', 'startup', 'run']),
    })
    .optional(),
  object: z.literal('projects.active-delivery-work'),
  softwareEntities: z
    .array(z.object({ id: z.string(), key: z.string(), name: z.string() }))
    .default([]),
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    summary: z.string().max(280).nullable().optional(),
    status: z.string(),
    assigneeUserId: z.string().nullable(),
  }),
  project: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    identity: projectIdentitySchema.optional(),
  }),
  milestone: z
    .object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      summary: z.string().max(280).nullable().optional(),
      status: z.string(),
    })
    .nullable()
    .default(null),
  cycle: z
    .object({
      id: z.string(),
      number: z.number().int(),
      name: z.string(),
      startsAt: z.number(),
      endsAt: z.number(),
    })
    .nullable()
    .default(null),
  run: z
    .object({
      id: z.string(),
      number: z.number().int().positive(),
      title: z.string(),
      status: runStatusSchema,
      strategy: runStrategySchema,
      startedAt: z.number().nullable(),
      harnessSessionId: z.string().nullable().default(null),
      executionPattern: z.string().nullable().default(null),
      baseRevision: z.string().nullable().default(null),
      result: runResultSchema.nullable().default(null),
      completionSummary: z.string().nullable().default(null),
      issueLifecycleBlocked: z.boolean().optional(),
      completedAt: z.number().nullable().default(null),
      declaredWait: z
        .object({ reason: z.string(), expectedUntil: z.number().int() })
        .nullable()
        .optional(),
    })
    .nullable(),
  currentStep: z
    .object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      status: stepStatusSchema,
      kind: z.string().nullable().optional(),
      startedAt: z.number().nullable().optional(),
    })
    .nullable(),
  taskPreview: z
    .object({
      current: z.array(liveTaskPreviewSchema).max(2),
      upcoming: z.array(liveTaskPreviewSchema).max(2),
      recent: z.array(liveTaskPreviewSchema).max(1),
    })
    .optional(),
  stepProgress: z
    .object({
      currentIndex: z.number().int().positive(),
      total: z.number().int().positive(),
    })
    .nullable()
    .optional(),
  finalizationReadiness: z
    .enum(['not-ready', 'ready', 'blocked', 'terminal'])
    .optional(),
  orchestrator: activeExecutionSummarySchema.nullable(),
  activeExecutions: z.array(activeExecutionSummarySchema),
  briefs: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        position: z.number().int(),
        status: z.string(),
        assignedExecutionId: z.string().nullable(),
      })
    )
    .default([]),
  recentEvents: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        at: z.number(),
        summary: z.string(),
        issueIdentifier: z.string(),
      })
    )
    .optional(),
  presence: executionPresenceSchema.optional(),
  branch: z.string().nullable(),
  latestActivity: z.object({
    type: deliveryEventTypeSchema.nullable(),
    at: z.number(),
  }),
  taskCounts: z
    .object({
      total: z.number().int(),
      pending: z.number().int(),
      inProgress: z.number().int(),
      blocked: z.number().int(),
      completed: z.number().int(),
      canceled: z.number().int(),
      skipped: z.number().int(),
      failed: z.number().int().default(0),
    })
    .default({
      total: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      completed: 0,
      canceled: 0,
      skipped: 0,
      failed: 0,
    }),
  verification: z
    .object({
      githubChecksPending: z.boolean().optional(),
      githubChecksFailed: z.boolean().optional(),
      activityAt: z.number().nullable().optional(),
      passed: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative(),
      skipped: z.number().int().nonnegative(),
    })
    .default({ passed: 0, failed: 0, pending: 0, skipped: 0 }),
  harnessSession: z
    .object({
      admittedAt: z.number().nullable().optional(),
      activity: z.string().nullable().optional(),
      id: z.string(),
      harnessKey: z.string().nullable(),
      status: z.string(),
      lastSeenAt: z.number(),
    })
    .nullable()
    .default(null),
  developmentLinks: z
    .array(
      z.object({
        id: z.string(),
        kind: z.string(),
        label: z.string().nullable(),
        url: z.string(),
        state: z.string().nullable(),
        repositoryId: z.string().nullable(),
      })
    )
    .default([]),
  blocked: z.boolean(),
  untrackedActivityAt: z.number().nullable().optional(),
  meaningfulActivityAt: z.number().nullable().optional(),
})
export type ActiveDeliveryWork = z.infer<typeof activeDeliveryWorkSchema>
export const activeDeliveryWorkListSchema = createListSchema(
  activeDeliveryWorkSchema
)
export type ActiveDeliveryWorkList = z.infer<
  typeof activeDeliveryWorkListSchema
>

export const completionBlockerSchema = z.object({
  resolve: z.string().optional(),
  kind: z.enum([
    'checks',
    'criteria',
    'executions',
    'run-transition',
    'reports',
    'orchestrator',
    'steps',
    'tasks',
    'plan',
    'documentation',
    'docs-tier1-gate',
  ]),
  ids: z.array(z.string()),
})
export type CompletionBlocker = z.infer<typeof completionBlockerSchema>

// Tracking v2 (non-blocking): implementation lifecycle and tracking
// completeness are separate state machines. Hard blockers protect record
// validity; tracking gaps never prevent truthful Run termination.
//
// Top-level status semantics:
// - complete: every required tracking fact is resolved.
// - attention-required: Projects is reachable and tracking gaps exist.
// - degraded: Projects is reachable but a subordinate capability
//   (plan reads, reconciliation, presence) was unavailable while evaluating.
// - unavailable: the caller could not obtain tracking health at all. This is
//   a client/harness projection, never a server-computed state: when Projects
//   cannot load Run state the resolver never runs, so callers synthesize
//   `unavailable` locally (for example from a failed development_context
//   read) instead of expecting it from the API.
export const trackingHealthSchema = z.enum([
  'complete',
  'attention-required',
  'degraded',
  'unavailable',
])
export type TrackingHealth = z.infer<typeof trackingHealthSchema>

export const trackingGapKindSchema = z.enum([
  'plan',
  'report',
  'verification',
  'reconciliation',
  'software-reconciliation',
  'documentation',
  'stale-reference',
  'development-link',
  'execution-record',
  'steps',
  'tasks',
  'criteria',
  'orchestrator',
])
export type TrackingGapKind = z.infer<typeof trackingGapKindSchema>

export const trackingRequirementStateSchema = z.enum([
  'satisfied',
  'pending',
  'missing',
  'failed',
  'not-required',
  'unavailable',
])
export type TrackingRequirementState = z.infer<
  typeof trackingRequirementStateSchema
>

export const trackingRequirementResultSchema = z.object({
  kind: trackingGapKindSchema,
  state: trackingRequirementStateSchema,
  reason: z.string().optional(),
  relatedIds: z.array(z.string()).optional(),
})
export type TrackingRequirementResult = z.infer<
  typeof trackingRequirementResultSchema
>

export const trackingHealthResultSchema = z.object({
  status: trackingHealthSchema,
  requirements: z.array(trackingRequirementResultSchema),
  summary: z.object({
    satisfied: z.number().int().nonnegative(),
    notRequired: z.number().int().nonnegative().default(0),
    pending: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative().default(0),
    failed: z.number().int().nonnegative(),
    unavailable: z.number().int().nonnegative(),
  }),
})
export type TrackingHealthResult = z.infer<typeof trackingHealthResultSchema>

const compactRunStepSchema = z.object({
  id: z.string(),
  key: z.string(),
  title: z.string(),
  status: stepStatusSchema,
  objectiveMarkdown: z.string().nullable(),
  position: z.number().int(),
})

const compactRunContextInputSchema = z.strictObject({
  object: z.literal('projects.compact-run-context'),
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    status: z.string(),
    assigneeUserId: z.string().nullable(),
  }),
  run: z.object({
    id: z.string(),
    number: z.number().int().positive(),
    title: z.string(),
    status: runStatusSchema,
    strategy: runStrategySchema,
    harnessSessionId: z.string().nullable(),
    executionPattern: z.string().nullable(),
    baseRevision: z.string().nullable(),
    workingBranch: z.string().nullable(),
    planId: z.string().nullable(),
    planRevisionId: z.string().nullable(),
  }),
  plan: z
    .object({
      id: z.string(),
      title: z.string(),
      summary: z.string().nullable(),
      status: z.string(),
      revisionCount: z.number().int(),
      kind: z.literal('implementation').optional(),
      webUrl: z.string().optional(),
    })
    .nullable(),
  milestone: z
    .object({ id: z.string(), key: z.string(), name: z.string() })
    .nullable()
    .default(null),
  workIntent: workIntentSchema.nullable().optional(),
  trackingWarnings: z.array(trackingWarningSchema).optional(),
  steps: z.array(compactRunStepSchema),
  taskCounts: z.object({
    total: z.number().int(),
    pending: z.number().int(),
    inProgress: z.number().int(),
    blocked: z.number().int(),
    completed: z.number().int(),
    canceled: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int().default(0),
  }),
  executions: z.array(
    z.object({
      id: z.string(),
      role: executionRoleSchema,
      status: executionStatusSchema,
      parentExecutionId: z.string().nullable(),
      modelKey: z.string().nullable(),
      rawModelIdentifier: z.string().nullable(),
      harnessKey: z.string().nullable(),
      harnessSessionId: z.string().nullable(),
      startedAt: z.number().nullable(),
      finishedAt: z.number().nullable(),
      summary: z.string().nullable(),
    })
  ),
  developmentLinks: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      label: z.string().nullable(),
      url: z.string(),
      state: z.string().nullable(),
      repositoryId: z.string().nullable(),
      executionId: z.string().nullable(),
    })
  ),
  verification: z.strictObject({
    openChecks: z.array(z.string()).default([]),
    openCriteria: z.array(z.string()).default([]),
    failedChecks: z.array(z.string()).default([]),
    pendingChecks: z.array(z.string()).default([]),
  }),
  lifecycle: z.object({
    readiness: z.enum(['not-ready', 'ready', 'blocked', 'terminal']).optional(),
    canTerminate: z.boolean(),
    hardBlockers: z.array(completionBlockerSchema),
  }),
  trackingHealth: trackingHealthResultSchema,
})

// MCP advertises serialized output. Input and output share one strict shape:
// `steps` is required and the legacy `milestones` alias is rejected, never
// stripped. Run-local stages are Steps; planning results use `milestone`.
export const compactRunContextOutputSchema = compactRunContextInputSchema

export const compactRunContextSchema = compactRunContextInputSchema

export type CompactRunContext = z.output<typeof compactRunContextSchema>
export interface ListActiveDeliveryWorkQuery {
  projectId?: string
  issue?: string
  assigneeUserId?: string
  milestoneId?: string
  cycleId?: string
  liveOnly?: boolean
  limit?: number
  startingAfter?: string
}

const count = z.number().int().nonnegative()
export const aiDeliveryOverviewSchema = z.object({
  object: z.literal('projects.ai-delivery-overview'),
  period: z.object({ from: z.number(), to: z.number() }),
  totals: z.object({
    runs: count,
    orchestratedRuns: count,
    executions: count,
    completedExecutions: count,
    failedExecutions: count,
    reports: count,
    finalReports: count,
    executionsMissingFinalReport: count,
    verificationPassed: count,
    verificationFailed: count,
    distinctProjects: count,
    distinctIssues: count,
  }),
})
export type AiDeliveryOverview = z.infer<typeof aiDeliveryOverviewSchema>
export const aiDeliveryUsageRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  executions: count,
  orchestrator: count,
  implementer: count,
  reviewer: count,
  researcher: count,
  verifier: count,
  completed: count,
  failed: count,
  finalReports: count,
  averageDurationMs: z.number().nonnegative().nullable(),
  distinctRuns: count,
  distinctIssues: count,
})
export type AiDeliveryUsageRow = z.infer<typeof aiDeliveryUsageRowSchema>
export const aiDeliveryUsageReportSchema = z.object({
  object: z.literal('projects.ai-delivery-usage-report'),
  dimension: z.enum([
    'model',
    'canonical-model',
    'reported-model',
    'model-family',
    'model-developer',
    'model-provider',
    'gateway-provider',
    'harness-organization',
    'developer',
    'provider',
    'harness',
    'controller',
    'route',
    'reasoning',
  ]),
  from: z.number(),
  to: z.number(),
  rows: z.array(aiDeliveryUsageRowSchema),
})
export type AiDeliveryUsageReport = z.infer<typeof aiDeliveryUsageReportSchema>
export const aiOrchestrationReportSchema = z.object({
  object: z.literal('projects.ai-orchestration-report'),
  from: z.number(),
  to: z.number(),
  totals: z.object({
    executions: count,
    runs: count,
    childExecutions: count,
    averageChildrenPerOrchestrator: z.number().nonnegative(),
  }),
  models: z.array(aiDeliveryUsageRowSchema),
  harnesses: z.array(aiDeliveryUsageRowSchema),
})
export type AiOrchestrationReport = z.infer<typeof aiOrchestrationReportSchema>
export const aiDeliveryRetryRowSchema = z.object({
  modelKey: z.string().nullable(),
  harnessKey: z.string().nullable(),
  executions: count,
  retryExecutions: count,
  quotaExhausted: count,
  failed: count,
  killed: count,
})
export type AiDeliveryRetryRow = z.infer<typeof aiDeliveryRetryRowSchema>
export const aiDeliveryRetryReportSchema = z.object({
  object: z.literal('projects.ai-delivery-retry-report'),
  from: z.number(),
  to: z.number(),
  rows: z.array(aiDeliveryRetryRowSchema),
})
export type AiDeliveryRetryReport = z.infer<typeof aiDeliveryRetryReportSchema>

export const aiDeliveryResultRowSchema = z.object({
  modelKey: z.string().nullable(),
  harnessKey: z.string().nullable(),
  routeKey: z.string().nullable(),
  role: executionRoleSchema,
  status: executionStatusSchema.nullable(),
  result: reportResultSchema.nullable(),
  accepted: z.boolean(),
  count,
})
export const aiDeliveryResultReportSchema = z.object({
  object: z.literal('projects.ai-delivery-result-report'),
  from: z.number(),
  to: z.number(),
  executions: z.array(aiDeliveryResultRowSchema),
  reports: z.array(aiDeliveryResultRowSchema),
})
export type AiDeliveryResultReport = z.infer<
  typeof aiDeliveryResultReportSchema
>

export type AcceptExecutionInput = {
  acceptedByUserId?: string | null
  acceptedByExecutionId?: string | null
}
