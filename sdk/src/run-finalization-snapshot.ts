import { z } from 'zod'

// Historical persistence schema: never extend V1 when the live Run resource changes.
const runStatusSchema = z.enum([
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
  'blocked',
  'completed',
  'canceled',
  'failed',
])
const runStrategySchema = z.enum(['direct', 'delegated', 'mixed'])
const executionPatternSchema = z.enum([
  'direct',
  'orchestrated',
  'parallel',
  'continued',
  'mixed',
])
const runResultSchema = z.enum([
  'completed',
  'partial',
  'blocked',
  'failed',
  'canceled',
  'interrupted',
])
const runDocumentationEvidenceSchema = z.object({
  docsRevisionId: z.string(),
  pageId: z.string(),
  entityId: z.string().optional(),
  obligationId: z.string().optional(),
})
const trackingPolicySnapshotSchema = z.object({
  version: z.number().int().min(1).max(2),
  trackingMode: z.enum(['light', 'standard', 'strict']),
  planPolicy: z.enum(['off', 'on-demand', 'required']),
  reportPolicy: z.enum(['none', 'delegated-only', 'all-executions']),
  verificationPolicy: z.enum(['off', 'recommended', 'required']),
  docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']),
  docsEnforcementPolicy: z.enum(['advisory', 'required-for-health']).optional(),
  docsTier1Gate: z.boolean().optional(),
  reconciliationPolicy: z.enum(['off', 'recommended', 'required']),
  developmentLinkPolicy: z.enum(['off', 'when-known', 'required-for-health']),
})
const finalizationResponseV1Schema = z.object({
  finalization: z
    .object({
      execution: z.object({ id: z.string(), status: z.string() }).optional(),
      issueCategory: z.string().nullable().optional(),
      supersededByRunId: z.string().nullable().optional(),
      state: z.literal('terminal'),
      idempotentReplay: z.boolean(),
      issueLifecycle: z.enum(['completed', 'blocked', 'unchanged']),
      issueLifecycleReason: z.string().nullable(),
      previousIssueState: z.string().nullable(),
      finalIssueState: z.string().nullable(),
      warnings: z.array(z.string()).optional(),
    })
    .optional(),
  lifecycleCapabilities: z
    .object({
      allowedTransitions: z.array(z.string()),
      allowedCompletionResults: z.array(z.string()),
      completionBlockers: z.array(z.string()),
    })
    .optional(),
  object: z.literal('projects.run'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  projectId: z.string(),
  number: z.number(),
  title: z.string(),
  status: runStatusSchema,
  strategy: runStrategySchema,
  baseBranch: z.string().nullable(),
  workingBranch: z.string().nullable(),
  targets: z.array(z.string()),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  declaredWait: z
    .object({ reason: z.string(), expectedUntil: z.number().int() })
    .nullable()
    .optional(),
  createdByUserId: z.string().nullable(),
  sourceRef: z.string().nullable(),
  planId: z.string().nullable().default(null),
  planRevisionId: z.string().nullable().default(null),
  harnessSessionId: z.string().nullable().default(null),
  executionPattern: executionPatternSchema.nullable().default(null),
  baseRevision: z.string().nullable().default(null),
  result: runResultSchema.nullable().default(null),
  completionSummary: z.string().nullable().default(null),
  docsStatus: z.string().nullable().default(null),
  trackingPolicySnapshot: trackingPolicySnapshotSchema.nullable().default(null),
  reconciledAt: z.number().nullable().optional(),
  reconciledByExecutionId: z.string().nullable().optional(),
  reconciliationSourceRef: z.string().nullable().optional(),
  documentationEvidence: z
    .array(runDocumentationEvidenceSchema)
    .max(100)
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const finalVerificationSnapshotV1Schema = z.object({
  policy: z.enum(['off', 'recommended', 'required']),
  outcome: z.enum([
    'passed',
    'required-missing',
    'required-failed',
    'advisory-failed',
    'not-run',
    'waived',
  ]),
  checks: z.array(z.object({ id: z.string(), status: z.string() })),
})
export const runFinalizationSnapshotV1Schema = z.object({
  snapshotVersion: z.literal(1),
  run: finalizationResponseV1Schema,
  finalizingExecutionId: z.string().nullable(),
  humanUserId: z.string().nullable(),
  result: runResultSchema,
  finalizerType: z.enum(['human', 'execution', 'system']),
  finalizedBy: z.string(),
  verification: finalVerificationSnapshotV1Schema,
  unresolvedWorkSnapshot: z.record(z.string(), z.unknown()).nullable(),
  taskResolutions: z.array(
    z.object({
      taskId: z.string(),
      status: z.enum(['completed', 'canceled']),
      reason: z.string().optional(),
    })
  ),
  waivers: z.array(
    z.object({
      kind: z.enum(['verification', 'criterion']),
      id: z.string(),
      reason: z.string(),
      actorUserId: z.string(),
      timestamp: z.number(),
      runId: z.string(),
      issueId: z.string(),
    })
  ),
  cancelChildren: z.boolean(),
})
export type RunFinalizationSnapshotV1 = z.infer<
  typeof runFinalizationSnapshotV1Schema
>
export function decodeRunFinalizationSnapshot(
  value: unknown
): RunFinalizationSnapshotV1 {
  // New versions get distinct schemas and explicit dispatch, never the live runSchema.
  return runFinalizationSnapshotV1Schema.parse(value)
}
