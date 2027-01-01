import { resolveAgentType } from '@876/projects/agent-types'
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import { activityFilterShape } from '../../platform/activity-filter.js'
import { z } from 'zod'
import {
  RUNTIME_STATUSES,
  RUNTIME_AUTHORITIES,
  upsertRouteHealthInputSchema,
  listRouteHealthQuerySchema,
  decisionAlternativesSchema,
  dataLevelSchema,
  executionRulesSchema,
  upsertCleanupReceiptInputSchema,
  runFinalizeInputSchema,
  agentTypeNameSchema,
} from '@876/projects/contracts'
import { recordDeliveryApprovalInputSchema } from '@876/projects'
import { AGENT_END_REASONS, END_CLASSES } from '@876/projects/agent-end-reason'
import { planContentPatchSchema } from '@876/projects/contracts'
import { agentCapabilitySchema } from '@876/projects/agent-authority'
import { repositoryRootPathSchema } from '@876/projects/project-identity'
import { evidenceProvenanceSchema } from '@876/projects/runtime/trust'
import { TAP_LEVELS } from '@876/projects/runtime/tap'
import {
  executionMetadataSchema,
  briefKindSchema,
  decisionCategorySchema,
  executionReportDocsSchema,
  executionReportKindSchema,
  executionReportStatusSchema,
  executionPatternSchema,
  runResultSchema,
  finalTaskResolutionSchema,
  finalizationWaiverSchema,
  workItemRolesSchema,
  canonicalReasoningEffortSchema,
  runtimeOptionSelectionSchema,
  runtimeSelectionInputSchema,
  executionUsageInputSchema,
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  AI_RAW_MODEL_IDENTIFIER_MAX,
  STEP_KINDS,
  PHASE_NOTE_KINDS,
} from '@876/projects/contracts'
import {
  endDetailNeedsReason,
  sessionOutcomeSchema,
} from './delivery.session-end.schemas.js'
import { workflowCategorySchema } from '../work-structure/work-structure.schemas.js'

export const RUN_STATUSES = [
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
  'blocked',
  'completed',
  'canceled',
  'failed',
] as const
export const runStatusSchema = z.enum(RUN_STATUSES)

export const RUN_STRATEGIES = ['direct', 'delegated', 'mixed'] as const
export const runStrategySchema = z.enum(RUN_STRATEGIES)

export const STEP_STATUSES = [
  'planned',
  'ready',
  'running',
  'blocked',
  'completed',
  'canceled',
] as const
export const stepStatusSchema = z.enum(STEP_STATUSES)

export { STEP_KINDS } from '@876/projects/contracts'
export const stepKindSchema = z.enum(STEP_KINDS)

export const TASK_STATUSES = [
  'pending',
  'in-progress',
  'blocked',
  'completed',
  'canceled',
  'skipped',
] as const
export const taskStatusSchema = z.enum(TASK_STATUSES)

export const BRIEF_STATUSES = [
  'draft',
  'ready',
  'dispatched',
  'running',
  'completed',
  'failed',
] as const
export const briefStatusSchema = z.enum(BRIEF_STATUSES)

export const DEPENDENCY_NODE_TYPES = ['step', 'brief'] as const
export const dependencyNodeTypeSchema = z.enum(DEPENDENCY_NODE_TYPES)

export const DECISION_STATUSES = [
  'proposed',
  'accepted',
  'rejected',
  'superseded',
] as const
export const decisionStatusSchema = z.enum(DECISION_STATUSES)

export const EXECUTION_ROLES = [
  'orchestrator',
  'planner',
  'implementer',
  'reviewer',
  'researcher',
  'verifier',
  'documenter',
] as const
export const executionRoleSchema = z.enum(EXECUTION_ROLES)

export const REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'ultra',
] as const
export const reasoningEffortSchema = z.enum(REASONING_EFFORTS)

export const EXECUTION_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
  'interrupted',
] as const
export const executionStatusSchema = z.enum(EXECUTION_STATUSES)

export const REPORT_RESULTS = ['completed', 'partial', 'failed'] as const
export const reportResultSchema = z.enum(REPORT_RESULTS)

export const CHECK_KINDS = [
  'typecheck',
  'lint',
  'unit-test',
  'integration-test',
  'build',
  'migration',
  'runtime',
  'ui',
  'security',
  'manual-review',
  'standards-check',
] as const
export const checkKindSchema = z.enum(CHECK_KINDS)

export const CHECK_LEVELS = ['worker', 'orchestrator', 'product'] as const
export const checkLevelSchema = z.enum(CHECK_LEVELS)

export const CHECK_STATUSES = [
  'pending',
  'running',
  'passed',
  'failed',
  'could-not-run',
  'skipped',
  'waived',
] as const
export const checkStatusSchema = z.enum(CHECK_STATUSES)

export const verificationToolchainSchema = z.object({
  node: z.string().trim().min(1).max(120),
  pnpm: z.string().trim().min(1).max(120).nullable(),
  tsc: z.string().trim().min(1).max(120).nullable().optional(),
  vitest: z.string().trim().min(1).max(120).nullable().optional(),
  platform: z.string().trim().min(1).max(120),
})

export const listChecksQuerySchema = z.strictObject({
  fingerprint: z.string().trim().min(1).max(256).optional(),
})

export const CRITERION_STATUSES = [
  'pending',
  'passed',
  'failed',
  'waived',
] as const
export const criterionStatusSchema = z.enum(CRITERION_STATUSES)

const optionalText = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional()
const requiredText = (max: number) => z.string().trim().min(1).max(max)

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const issueRunsParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

export const runParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  runId: z.string().trim().min(1),
})

export const runIssueParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  runId: z.string().trim().min(1),
})

export const stepParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  stepId: z.string().trim().min(1),
})

export const briefParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  briefId: z.string().trim().min(1),
})

export const dependencyParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  dependencyId: z.string().trim().min(1),
})

export const decisionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  decisionId: z.string().trim().min(1),
})

export const executionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  executionId: z.string().trim().min(1),
})

export const executionReportParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  reportId: z.string().trim().min(1),
})

export const delegationTokenParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  tokenId: z.string().trim().min(1),
})

export const issueDelegationTokenBodySchema = z.strictObject({
  ttlSeconds: z.number().int().min(60).max(86400).nullable().optional(),
  capabilities: z
    .array(z.string().trim().min(1).max(120))
    .max(60)
    .nullable()
    .optional(),
  additionalCapabilities: z
    .array(z.string().trim().min(1).max(120))
    .max(60)
    .optional(),
  briefId: z.string().trim().min(1).nullable().optional(),
  phaseId: z.string().trim().min(1).nullable().optional(),
  createdByExecutionId: z.string().trim().min(1).nullable().optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
})

export const bindDelegationRuntimeBodySchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1).optional(),
  provider: z.string().trim().min(1).max(120),
  authority: z.enum(RUNTIME_AUTHORITIES),
  pid: z.number().int().positive().nullable().optional(),
  pidStartTime: z.string().trim().min(1).max(40).nullable().optional(),
  machineId: z.string().trim().min(1).max(200).nullable().optional(),
  taskRef: z.string().nullable().optional(),
  threadRef: z.string().nullable().optional(),
  runRef: z.string().nullable().optional(),
  nodeRef: z.string().nullable().optional(),
  harness: z.string().transform(harnessCatalogKey).nullable().optional(),
  model: z.string().nullable().optional(),
  reasoningEffort: z.string().nullable().optional(),
  accessMode: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.json()).nullable().optional(),
})
export type BindDelegationRuntimeBody = z.infer<
  typeof bindDelegationRuntimeBodySchema
>
export const updateDelegationRuntimeBodySchema = z
  .strictObject({
    launchSelection: z
      .strictObject({
        source: z.enum(['offline-replay', 'run-attach']),
        harness: z.string().trim().min(1).max(100),
        model: z.string().trim().min(1).max(200),
        effort: z.string().trim().min(1).max(80).optional(),
        account: z
          .string()
          .trim()
          .regex(/^[a-z0-9][a-z0-9._@+-]{0,119}$/i)
          .optional(),
      })
      .optional(),
    parentExecutionId: z.string().trim().min(1).optional(),
    status: z.enum(['running', 'completed', 'failed', 'canceled']).optional(),
    runtimeStatus: z.enum(RUNTIME_STATUSES).optional(),
    exitedAt: z.number().int().positive().max(253402300799).optional(),
    exitCode: z.number().int().nullable().optional(),
    signal: z.string().trim().min(1).max(64).nullable().optional(),
    endReason: z.enum(AGENT_END_REASONS).nullable().optional(),
    endDetail: z.string().trim().min(1).max(900).nullable().optional(),
    endClass: z.enum(END_CLASSES).optional(),
    endNotice: z.string().max(2000).optional(),
    quotaResetAt: z.number().int().positive().nullable().optional(),
    reportReady: z
      .strictObject({
        path: z.string().trim().min(1).max(500),
        exited: z.boolean(),
      })
      .optional(),
    terminationReason: z.string().max(1000).nullable().optional(),
    pid: z.number().int().positive().nullable().optional(),
    pidStartTime: z.string().trim().min(1).max(40).nullable().optional(),
    account: z.string().trim().min(1).max(500).nullable().optional(),
    accountRef: z.string().trim().min(1).max(200).nullable().optional(),
    model: z.string().trim().min(1).max(200).nullable().optional(),
    machineId: z.string().trim().min(1).max(200).nullable().optional(),
    provider: z.string().trim().min(1).max(100).optional(),
    authority: z.enum(RUNTIME_AUTHORITIES).optional(),
    harness: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform(harnessCatalogKey)
      .optional(),
    threadRef: z.string().trim().min(1).max(200).nullable().optional(),
    runRef: z.string().trim().min(1).max(200).nullable().optional(),
    heartbeat: z.literal(true).optional(),
    metadata: z.record(z.string(), z.json()).nullable().optional(),
    scopeViolations: z
      .array(z.string().trim().min(1).max(500))
      .max(200)
      .optional(),
  })
  .superRefine(endDetailNeedsReason)
export type UpdateDelegationRuntimeBody = z.infer<
  typeof updateDelegationRuntimeBodySchema
>
export const restartDelegationRuntimeBodySchema = z.strictObject({
  reason: z.string().trim().min(1).max(500).optional(),
})
export type RestartDelegationRuntimeBody = z.infer<
  typeof restartDelegationRuntimeBodySchema
>
export const createAccessRequestBodySchema = z.strictObject({
  issueId: z.string().trim().min(1),
  capability: agentCapabilitySchema,
  reason: z.string().trim().min(1).max(1000),
})
export const decideAccessRequestBodySchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  approve: z.boolean(),
  reason: z.string().trim().max(1000).nullable().optional(),
})
export type CreateAccessRequestBody = z.infer<
  typeof createAccessRequestBodySchema
>
export type DecideAccessRequestBody = z.infer<
  typeof decideAccessRequestBodySchema
>
export const verifyDelegationTokenBodySchema = z.strictObject({
  token: z.string().trim().min(1).max(500),
})
export const refreshDelegationTokenBodySchema = z.strictObject({
  /** Omitted for an independent launch, whose token no session created. */
  parentExecutionId: z.string().trim().min(1).optional(),
  ttlSeconds: z.number().int().min(60).max(86400),
})

export const createExecutionReportBodySchema = z
  .strictObject({
    kind: executionReportKindSchema.optional(),
    title: z.string().trim().min(1).max(300).optional(),
    summary: z.string().max(5000).optional(),
    bodyMarkdown: z.string().min(1).max(100000),
    status: z.enum(['partial', 'final']).default('partial'),
    result: reportResultSchema.nullable().optional(),
    sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
    artifactType: z.string().trim().min(1).max(100).nullable().optional(),
    artifactMetadata: executionMetadataSchema.nullable().optional(),
    supersedesReportId: z.string().trim().min(1).nullable().optional(),
    // D10: documentation receipts, stored in the artifact metadata.
    docs: executionReportDocsSchema.nullable().optional(),
  })
  .refine((body) => body.status !== 'final' || body.result != null, {
    message: 'A final report requires a result.',
    path: ['result'],
  })

export const finalizeExecutionReportBodySchema = z.strictObject({
  result: reportResultSchema,
  title: z.string().trim().min(1).max(300).optional(),
  summary: z.string().max(5000).optional(),
  bodyMarkdown: z.string().min(1).max(100000).optional(),
})

export type CreateExecutionReportBody = z.infer<
  typeof createExecutionReportBodySchema
>
export type FinalizeExecutionReportBody = z.infer<
  typeof finalizeExecutionReportBodySchema
>

const reportFilter = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.includes(',')
        ? value.split(',')
        : value,
    z.union([schema, z.array(schema).min(1).max(30)]).optional()
  )

export const listReportHistoryQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  starting_after: z.string().trim().min(1).optional(),
})

export const listActivityQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  starting_after: z.string().trim().min(1).optional(),
  ...activityFilterShape,
})

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>

export const acceptExecutionBodySchema = z
  .strictObject({
    acceptedByUserId: z.string().trim().min(1).nullable().optional(),
    acceptedByExecutionId: z.string().trim().min(1).nullable().optional(),
  })
  .refine((body) => !(body.acceptedByUserId && body.acceptedByExecutionId), {
    message: 'Use one acceptance actor.',
  })

export const listExecutionReportsQuerySchema = z
  .strictObject({
    projectId: z.string().trim().min(1).optional(),
    issueId: z.string().trim().min(1).optional(),
    runId: z.string().trim().min(1).optional(),
    executionId: z.string().trim().min(1).optional(),
    kind: reportFilter(executionReportKindSchema),
    role: reportFilter(executionRoleSchema),
    modelKey: reportFilter(z.string().trim().min(1).max(200)),
    modelProviderKey: reportFilter(z.string().trim().min(1).max(200)),
    harnessKey: reportFilter(z.string().trim().min(1).max(200)),
    routeKey: reportFilter(z.string().trim().min(1).max(200)),
    status: reportFilter(executionReportStatusSchema),
    result: reportFilter(reportResultSchema),
    submittedFrom: z.coerce.number().int().nonnegative().optional(),
    submittedTo: z.coerce.number().int().nonnegative().optional(),
    q: z.string().trim().min(1).max(300).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    starting_after: z.string().trim().min(1).optional(),
  })
  .refine(
    (query) =>
      query.submittedFrom === undefined ||
      query.submittedTo === undefined ||
      query.submittedFrom <= query.submittedTo,
    { message: 'Invalid submission date range.', path: ['submittedTo'] }
  )

export type ListExecutionReportsQuery = z.infer<
  typeof listExecutionReportsQuerySchema
>

const recordRef = z.string().trim().min(1).optional()
const unixSeconds = z.coerce.number().int().nonnegative().optional()

export const listRunsQuerySchema = z.strictObject({
  // `open` stands for every status that is not completed, canceled or failed.
  status: reportFilter(z.enum([...RUN_STATUSES, 'open'])),
  project: recordRef,
  goal: recordRef,
  issue: recordRef,
  plan: recordRef,
  issueStatus: workflowCategorySchema.optional(),
  createdBy: recordRef,
  updatedBefore: unixSeconds,
  updatedSince: unixSeconds,
  limit: z.coerce.number().int().min(1).max(100).default(25),
  // `next_cursor` of the page before: the last row's updatedAt and id.
  startingAfter: z
    .string()
    .regex(/^\d{1,15}:.+$/)
    .optional(),
})

export type ListRunsQuery = z.infer<typeof listRunsQuerySchema>

export const checkParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  checkId: z.string().trim().min(1),
})

export const criterionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  criterionId: z.string().trim().min(1),
})

export const repositoryParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  repositoryId: z.string().trim().min(1),
})

export const repositoryProjectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  repositoryId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const projectRepositoriesParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const criteriaIssueParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

const executionIdField = {
  executionId: z.string().trim().min(1).nullable().optional(),
}

export const updateModuleStateBodySchema = z.strictObject({
  isEnabled: z.boolean(),
})

export const createRepositoryBodySchema = z.strictObject({
  name: requiredText(200),
  url: z.url().max(2000).nullable().optional(),
  providerKey: z.string().trim().min(1).max(100).nullable().optional(),
  defaultBranch: z.string().trim().min(1).max(200).nullable().optional(),
})

export const updateRepositoryBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200).optional(),
    url: z.url().max(2000).nullable().optional(),
    providerKey: z.string().trim().min(1).max(100).nullable().optional(),
    defaultBranch: z.string().trim().min(1).max(200).nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one repository field must be provided.',
  })

export const linkRepositoryBodySchema = z.strictObject({
  projectId: z.string().trim().min(1),
  rootPath: repositoryRootPathSchema.optional(),
})

export const createRunBodySchema = z.strictObject({
  supersedesRunId: z.string().trim().min(1).optional(),
  title: z.string().max(300),
  strategy: runStrategySchema.optional(),
  baseBranch: z.string().trim().min(1).max(200).nullable().optional(),
  workingBranch: z.string().trim().min(1).max(200).nullable().optional(),
  targets: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
  sourceRef: z.string().trim().min(1).max(200).nullable().optional(),
  createdByUserId: z.string().trim().min(1).max(200).nullable().optional(),
  planId: z.string().trim().min(1).max(200).nullable().optional(),
  planRevisionId: z.string().trim().min(1).max(200).nullable().optional(),
  harnessSessionId: z.string().trim().min(1).max(200).nullable().optional(),
  executionPattern: executionPatternSchema.nullable().optional(),
  baseRevision: z.string().trim().min(1).max(300).nullable().optional(),
  result: runResultSchema.nullable().optional(),
  completionSummary: z.string().max(5000).nullable().optional(),
})

export const updateRunBodySchema = z
  .strictObject({
    declaredWait: z
      .object({
        reason: z.string().trim().min(1).max(300),
        expectedUntil: z.number().int().positive(),
      })
      .nullable()
      .optional(),
    title: z.string().max(300).optional(),
    status: runStatusSchema.optional(),
    strategy: runStrategySchema.optional(),
    baseBranch: z.string().trim().min(1).max(200).nullable().optional(),
    workingBranch: z.string().trim().min(1).max(200).nullable().optional(),
    targets: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
    startedAt: z.number().int().nullable().optional(),
    completedAt: z.number().int().nullable().optional(),
    planId: z.string().trim().min(1).max(200).nullable().optional(),
    planRevisionId: z.string().trim().min(1).max(200).nullable().optional(),
    expectedCurrentRevisionId: z.string().trim().min(1).nullable().optional(),
    planAdoptionReason: z.string().trim().max(1000).nullable().optional(),
    stepId: z.string().trim().min(1).nullable().optional(),
    harnessSessionId: z.string().trim().min(1).max(200).nullable().optional(),
    executionPattern: executionPatternSchema.nullable().optional(),
    baseRevision: z.string().trim().min(1).max(300).nullable().optional(),
    result: runResultSchema.nullable().optional(),
    completionSummary: z.string().max(5000).nullable().optional(),
    ...executionIdField,
  })
  .refine(
    (body) =>
      body.planRevisionId === undefined ||
      body.expectedCurrentRevisionId !== undefined,
    {
      message:
        'expectedCurrentRevisionId is required when adopting a plan revision.',
    }
  )
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one run field must be provided.',
  })

export const projectDevelopmentPolicyParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1).max(200),
  projectId: z.string().trim().min(1).max(200),
})

export const updateDevelopmentPolicyBodySchema = z
  .strictObject({
    closePolicy: z.enum(['on-run-complete', 'manual']).optional(),
    startedStateId: z.string().trim().min(1).nullable().optional(),
    completedStateId: z.string().trim().min(1).nullable().optional(),
    trackingMode: z.enum(['light', 'standard', 'strict']).optional(),
    planPolicy: z.enum(['off', 'on-demand', 'required']).optional(),
    nativeTaskSync: z.boolean().optional(),
    briefPolicy: z.enum(['off', 'delegated-only', 'required']).optional(),
    reportPolicy: z
      .enum(['none', 'delegated-only', 'all-executions'])
      .optional(),
    verificationPolicy: z.enum(['off', 'recommended', 'required']).optional(),
    docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']).optional(),
    docsEnforcementPolicy: z
      .enum(['advisory', 'required-for-health'])
      .optional(),
    docsRigor: z.enum(['lightweight', 'standard', 'regulated']).optional(),
    docsSignoffPolicy: z.enum(['off', 'required']).optional(),
    decisionApproval: z.enum(['agent', 'human']).optional(),
    reconciliationPolicy: z.enum(['off', 'recommended', 'required']).optional(),
    developmentLinkPolicy: z
      .enum(['off', 'when-known', 'required-for-health'])
      .optional(),
    childResultVisibility: z
      .enum(['status-only', 'summary', 'full-report'])
      .optional(),
    repositoryBootstrapPolicy: z
      .enum(['manual', 'link-if-known', 'auto-create-on-first-use'])
      .optional(),
    transcriptCapture: z.enum(['off', 'metadata-only', 'redacted']).optional(),
    traceCapture: z.enum(['off', 'lifecycle', 'tool-metadata']).optional(),
    liveCapture: z.enum(TAP_LEVELS).optional(),
    captureMainAgent: z.boolean().optional(),
    captureSubagents: z.boolean().optional(),
    transcriptRetentionDays: z
      .number()
      .int()
      .min(1)
      .max(3650)
      .nullable()
      .optional(),
    traceRetentionDays: z.number().int().min(1).max(3650).nullable().optional(),
    captureToolPayloads: z.literal(false).optional(),
    workItemRoles: workItemRolesSchema.optional(),
    verificationReuse: z.enum(['allowed', 'never']).optional(),
    executionRules: executionRulesSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one development tracking policy field is required.',
  })

export type UpdateDevelopmentPolicyBody = z.infer<
  typeof updateDevelopmentPolicyBodySchema
>

// The service requires a truthful result and summary for every finalization.
export const completeRunBodySchema = z.strictObject({
  cancelChildren: z.boolean().optional(),
  supersededByRunId: z.string().trim().min(1).optional(),
  result: runResultSchema.nullable().optional(),
  completionSummary: z.string().max(5000).nullable().optional(),
  // The coordinator terminalizes this admitted root in the same transaction.
  finalizingExecutionId: z.string().trim().min(1).optional(),
  taskResolutions: z.array(finalTaskResolutionSchema).max(100).optional(),
  /** Close tasks left open as canceled and record them as unfinished work. */
  recordOpenTasksUnfinished: z.boolean().optional(),
  /** Complete although Briefs are unfinished, and record why. */
  openBriefsReason: z.string().trim().min(1).max(1000).optional(),
  waivers: z.array(finalizationWaiverSchema).max(100).optional(),
  /** Optional behaviour changes drafted by the finishing agent on Run completion. */
  behaviourChanges: z
    .array(
      z.strictObject({
        entity: z.string().trim().min(1).max(200).nullable().optional(),
        statement: z.string().trim().min(1).max(200).nullable().optional(),
        category: z.enum(['added', 'changed', 'fixed', 'removed']),
        summary: z.string().trim().min(1).max(1000),
        before: z.string().trim().max(2000).nullable().optional(),
        after: z.string().trim().max(2000).nullable().optional(),
        risk: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        pullRequest: z.string().trim().max(300).nullable().optional(),
        commit: z.string().trim().max(80).nullable().optional(),
        issueId: z.string().trim().min(1).max(200).nullable().optional(),
        needsReview: z.boolean().optional(),
      })
    )
    .max(50)
    .optional(),
  /** Explicit internal-only explanation when no user- or record-visible behaviour changed. */
  noBehaviourChangeReason: z.string().trim().max(2000).nullable().optional(),
})
export type CompleteRunBody = z.infer<typeof completeRunBodySchema>
export const closeFinishedRunsBodySchema = z.strictObject({
  dryRun: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).default(25),
  cursor: z.string().trim().min(1).optional(),
})
export const operatorActorBodySchema = z.strictObject({
  actorUserId: z.string().trim().min(1),
})
export const humanRunFinalizationSchema = completeRunBodySchema
  .omit({ finalizingExecutionId: true })
  .extend({
    actorUserId: operatorActorBodySchema.shape.actorUserId,
    result: runResultSchema,
    completionSummary: z.string().trim().min(1).max(5000),
  })

export const createStepBodySchema = z.strictObject({
  key: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
      message: 'A step key must be kebab-case.',
    }),
  title: requiredText(300),
  descriptionMarkdown: z.string().max(50000).optional(),
  status: stepStatusSchema.optional(),
  kind: stepKindSchema.nullable().optional(),
  objectiveMarkdown: z.string().max(50000).nullable().optional(),
  completionCriteria: z
    .array(z.string().trim().min(1).max(500))
    .max(100)
    .nullable()
    .optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
  position: z.number().int().min(0).optional(),
  startedAt: z.number().int().nonnegative().nullable().optional(),
  ...executionIdField,
})

export const updateStepBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300).optional(),
    descriptionMarkdown: z.string().max(50000).nullable().optional(),
    status: stepStatusSchema.optional(),
    kind: stepKindSchema.nullable().optional(),
    objectiveMarkdown: z.string().max(50000).nullable().optional(),
    completionCriteria: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .nullable()
      .optional(),
    sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
    position: z.number().int().min(0).optional(),
    startedAt: z.number().int().nonnegative().nullable().optional(),
    finishedAt: z.number().int().nonnegative().nullable().optional(),
    ...executionIdField,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one step field must be provided.',
  })

export const upsertPlanBodySchema = z.strictObject({
  title: z.string().trim().min(1).max(300).optional(),
  summary: z.string().max(5000).nullable().optional(),
  bodyMarkdown: z.string().min(1).max(100000).optional(),
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
  source: z.string().min(1).max(100000).optional(),
  dryRun: z.boolean().optional(),
  contentPatch: planContentPatchSchema.optional(),
  expectedRevisionId: z.string().trim().min(1).optional(),
  status: z.enum(['draft', 'active', 'superseded', 'completed']).optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
  createdByUserId: z.string().trim().min(1).max(200).nullable().optional(),
  createdByExecutionId: z.string().trim().min(1).max(200).nullable().optional(),
  runId: z.string().trim().min(1).max(200).nullable().optional(),
})

export const planQuerySchema = z.strictObject({
  include_body: z.coerce.boolean().optional(),
})

export const planHistoryQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export type UpsertPlanBody = z.infer<typeof upsertPlanBodySchema>
export type PlanQuery = z.infer<typeof planQuerySchema>
export type PlanHistoryQuery = z.infer<typeof planHistoryQuerySchema>

export const createBriefBodySchema = z
  .strictObject({
    kind: briefKindSchema.optional(),
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
        message: 'A brief key must be kebab-case.',
      }),
    title: requiredText(300),
    bodyMarkdown: z.string().trim().min(1).max(100000),
    objective: z.string().trim().min(1).max(500).nullable().optional(),
    stepId: z.string().trim().min(1).nullable().optional(),
    /** Plan phase this Brief implements; survives across Runs. */
    phaseId: z.string().trim().min(1).nullable().optional(),
    status: briefStatusSchema.optional(),
    scopePaths: z.array(z.string().trim().min(1).max(500)).max(100).optional(),
    forbiddenPaths: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .optional(),
    recommendedCapability: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional(),
    position: z.number().int().min(0).optional(),
    size: z.enum(['small', 'medium', 'large']).nullable().optional(),
    dataLevel: dataLevelSchema.nullable().optional(),
    parentBriefId: z.string().trim().min(1).nullable().optional(),
    parentSections: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .optional(),
    ...executionIdField,
  })
  .refine((b) => !b.parentSections?.length || Boolean(b.parentBriefId), {
    message: 'parentSections require parentBriefId.',
    path: ['parentSections'],
  })

export const updateBriefBodySchema = z
  .strictObject({
    kind: briefKindSchema.optional(),
    title: z.string().trim().min(1).max(300).optional(),
    bodyMarkdown: z.string().trim().min(1).max(100000).optional(),
    objective: z.string().trim().min(1).max(500).nullable().optional(),
    stepId: z.string().trim().min(1).nullable().optional(),
    status: briefStatusSchema.optional(),
    scopePaths: z.array(z.string().trim().min(1).max(500)).max(100).optional(),
    forbiddenPaths: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .optional(),
    recommendedCapability: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional(),
    position: z.number().int().min(0).optional(),
    size: z.enum(['small', 'medium', 'large']).nullable().optional(),
    dataLevel: dataLevelSchema.nullable().optional(),
    parentBriefId: z.string().trim().min(1).nullable().optional(),
    parentSections: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .optional(),
    revisionNote: z.string().trim().max(1000).nullable().optional(),
    ...executionIdField,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one brief field must be provided.',
  })

export const createBriefNoteBodySchema = z.strictObject({
  kind: z.enum(PHASE_NOTE_KINDS),
  bodyMarkdown: z.string().trim().min(1).max(50000),
  briefRevisionId: z.string().trim().min(1).nullable().optional(),
  briefRevision: z.number().int().positive().nullable().optional(),
  issueId: z.string().trim().min(1).nullable().optional(),
  authorExecutionId: z.string().trim().min(1).nullable().optional(),
  authorUserId: z.string().trim().min(1).nullable().optional(),
})
export type CreateBriefNoteBody = z.infer<typeof createBriefNoteBodySchema>

export const briefNotesQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(500).optional(),
})

export const createDependencyBodySchema = z.strictObject({
  fromType: dependencyNodeTypeSchema,
  fromId: z.string().trim().min(1),
  toType: dependencyNodeTypeSchema,
  toId: z.string().trim().min(1),
  ...executionIdField,
})

export const createDecisionBodySchema = z.strictObject({
  title: requiredText(300),
  kind: z
    .enum([
      'decision',
      'deviation',
      'constraint',
      'assumption',
      'open-question',
    ])
    .default('decision'),
  bodyMarkdown: z.string().trim().min(1).max(50000),
  category: decisionCategorySchema.nullable().optional(),
  alternatives: decisionAlternativesSchema.optional(),
  consequencesMarkdown: z.string().max(50000).optional(),
  provenance: z.enum(['native', 'imported']).optional(),
  sourceRef: z.string().trim().min(1).max(500).optional(),
  stepId: z.string().trim().min(1).nullable().optional(),
  planId: z.string().trim().min(1).nullable().optional(),
  phaseId: z.string().trim().min(1).nullable().optional(),
  status: decisionStatusSchema.optional(),
  ...executionIdField,
})

/** Plan- or phase-scoped Decision: no Run, so no step. */
export const createScopedDecisionBodySchema = createDecisionBodySchema.omit({
  stepId: true,
  planId: true,
  phaseId: true,
})

export const planDecisionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  planId: z.string().trim().min(1),
})

export const goalApprovalParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  goalId: z.string().trim().min(1),
})

/**
 * A body may name a person; it is read and dropped, because the person of an
 * approval comes from the session alone.
 */
export const recordApprovalBodySchema = recordDeliveryApprovalInputSchema
  .extend({ approvedByUserId: z.unknown().optional() })
  .transform((body) => {
    delete body.approvedByUserId
    return body
  })

export const approvalParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  approvalId: z.string().trim().min(1),
})

export const planDecisionNumberParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  planId: z.string().trim().min(1),
  number: z.string().trim().min(1),
})

export const projectDecisionNumberParamsSchema =
  projectDevelopmentPolicyParamsSchema.extend({ number: requiredText(32) })
export const projectDecisionNumberQuerySchema = z.strictObject({
  legacyPlanKey: requiredText(100).optional(),
})

export const phaseParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  phaseId: z.string().trim().min(1),
})

export const workContextQuerySchema = z
  .strictObject({
    planId: z.string().trim().min(1).optional(),
    phaseId: z.string().trim().min(1).optional(),
  })
  .refine((query) => Boolean(query.planId) !== Boolean(query.phaseId), {
    message: 'Provide exactly one of planId or phaseId.',
  })

export const orgParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const claimCoordinatorBodySchema = z.strictObject({
  executionId: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(500),
})

export const phaseBriefsQuerySchema = z.strictObject({
  current: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
})

export const updateDecisionBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300).optional(),
    kind: z
      .enum([
        'decision',
        'deviation',
        'constraint',
        'assumption',
        'open-question',
      ])
      .optional(),
    bodyMarkdown: z.string().trim().min(1).max(50000).optional(),
    category: decisionCategorySchema.nullable().optional(),
    alternatives: decisionAlternativesSchema.optional(),
    consequencesMarkdown: z.string().max(50000).optional(),
    stepId: z.string().trim().min(1).nullable().optional(),
    status: decisionStatusSchema.optional(),
    supersededById: z.string().trim().min(1).nullable().optional(),
    /** Short note from a person accepting or rejecting; appended to the body. */
    reviewNote: z.string().trim().max(500).optional(),
    revisionNote: z.string().trim().max(500).optional(),
    ...executionIdField,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one decision field must be provided.',
  })

export const executionRuntimeOptionSchema = runtimeOptionSelectionSchema
export const executionRuntimeSchema = runtimeSelectionInputSchema
export const executionUsageSchema = executionUsageInputSchema

export const createExecutionBodySchema = z.strictObject({
  taskId: z.string().trim().min(1).nullable().optional(),
  role: executionRoleSchema,
  issueId: z.string().trim().min(1).nullable().optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
  /** Display title; the server falls back to Brief, Task, then Issue title. */
  sessionTitle: z.string().trim().min(1).max(200).nullable().optional(),
  stepId: z.string().trim().min(1).nullable().optional(),
  briefId: z.string().trim().min(1).nullable().optional(),
  parentExecutionId: z.string().trim().min(1).nullable().optional(),
  harnessSessionId: z.string().trim().min(1).max(200).nullable().optional(),
  harnessKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_HARNESS_KEY_MAX)
    .nullable()
    .optional(),
  harnessVersion: z.string().trim().min(1).max(100).nullable().optional(),
  controllerHarnessKey: z.string().trim().min(1).max(100).nullable().optional(),
  routeKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_ROUTE_KEY_MAX)
    .nullable()
    .optional(),
  modelKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_MODEL_KEY_MAX)
    .nullable()
    .optional(),
  rawModelIdentifier: z
    .string()
    .min(1)
    .max(AI_RAW_MODEL_IDENTIFIER_MAX)
    .nullable()
    .optional(),
  reasoningEffort: canonicalReasoningEffortSchema.nullable().optional(),
  rawReasoningEffort: z.string().trim().min(1).max(100).nullable().optional(),
  runtime: executionRuntimeSchema.nullable().optional(),
  usage: executionUsageSchema.nullable().optional(),
  startedAt: z.number().int().nullable().optional(),
  allowOpenDecisions: z.boolean().optional(),
})

export const updateExecutionBodySchema = z
  .strictObject({
    status: executionStatusSchema.optional(),
    expectedUpdatedAt: z.number().int().nonnegative().nullable().optional(),
    harnessSessionId: z.string().trim().min(1).max(200).nullable().optional(),
    harnessVersion: z.string().trim().min(1).max(100).nullable().optional(),
    controllerHarnessKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional(),
    routeKey: z
      .string()
      .trim()
      .min(1)
      .max(AI_ROUTE_KEY_MAX)
      .nullable()
      .optional(),
    rawModelIdentifier: z
      .string()
      .min(1)
      .max(AI_RAW_MODEL_IDENTIFIER_MAX)
      .nullable()
      .optional(),
    rawReasoningEffort: z.string().trim().min(1).max(100).nullable().optional(),
    runtime: executionRuntimeSchema.nullable().optional(),
    usage: executionUsageSchema.nullable().optional(),
    startedAt: z.number().int().nullable().optional(),
    finishedAt: z.number().int().nullable().optional(),
    exitCode: z.number().int().nullable().optional(),
    terminationReason: optionalText(1000),
    outcome: sessionOutcomeSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one execution field must be provided.',
  })

export const submitReportBodySchema = z
  .strictObject({
    reportMarkdown: z.string().trim().min(1).max(100000).optional(),
    reportSummary: z.string().trim().min(1).max(5000).optional(),
    reportResult: reportResultSchema.optional(),
    status: executionStatusSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one report field must be provided.',
  })

export const createCheckBodySchema = z.strictObject({
  name: requiredText(300),
  kind: checkKindSchema,
  /** Proves one statement or example of agreed behaviour instead of the Run. */
  subject: z
    .strictObject({
      type: z.enum(['statement', 'example']),
      id: z.string().trim().min(1),
    })
    .optional(),
  level: checkLevelSchema.optional(),
  command: z.string().max(2000).optional(),
  stepId: z.string().trim().min(1).nullable().optional(),
  briefId: z.string().trim().min(1).nullable().optional(),
  executionId: z.string().trim().min(1).nullable().optional(),
  status: checkStatusSchema.optional(),
  summary: z.string().max(10000).optional(),
  testCount: z.number().int().min(0).nullable().optional(),
  failureCount: z.number().int().min(0).nullable().optional(),
  durationMs: z.number().int().min(0).nullable().optional(),
  externalUrl: z.url().max(2000).nullable().optional(),
  verifiedAt: z.number().int().nullable().optional(),
  evidenceProvenance: evidenceProvenanceSchema.nullable().optional(),
  fingerprint: z.string().trim().min(1).max(256).nullable().optional(),
  machineId: z.string().trim().min(1).max(200).nullable().optional(),
  exitCode: z.number().int().nullable().optional(),
  startedAt: z.number().int().nullable().optional(),
  finishedAt: z.number().int().nullable().optional(),
  toolchain: verificationToolchainSchema.nullable().optional(),
  outputDigest: z.string().trim().min(1).max(256).nullable().optional(),
})

export const updateCheckBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(300).optional(),
    status: checkStatusSchema.optional(),
    summary: z.string().max(10000).nullable().optional(),
    command: z.string().max(2000).nullable().optional(),
    testCount: z.number().int().min(0).nullable().optional(),
    failureCount: z.number().int().min(0).nullable().optional(),
    durationMs: z.number().int().min(0).nullable().optional(),
    externalUrl: z.url().max(2000).nullable().optional(),
    verifiedAt: z.number().int().nullable().optional(),
    evidenceProvenance: evidenceProvenanceSchema.nullable().optional(),
    fingerprint: z.string().trim().min(1).max(256).nullable().optional(),
    machineId: z.string().trim().min(1).max(200).nullable().optional(),
    exitCode: z.number().int().nullable().optional(),
    startedAt: z.number().int().nullable().optional(),
    finishedAt: z.number().int().nullable().optional(),
    toolchain: verificationToolchainSchema.nullable().optional(),
    outputDigest: z.string().trim().min(1).max(256).nullable().optional(),
    ...executionIdField,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one check field must be provided.',
  })

export const createCriterionBodySchema = z.strictObject({
  description: requiredText(2000),
  position: z.number().int().min(0).optional(),
  status: criterionStatusSchema.optional(),
  ...executionIdField,
})

export const updateCriterionBodySchema = z
  .strictObject({
    description: z.string().trim().min(1).max(2000).optional(),
    position: z.number().int().min(0).optional(),
    status: criterionStatusSchema.optional(),
    verifiedByUserId: z.string().trim().min(1).max(200).nullable().optional(),
    verifiedByExecutionId: z.string().trim().min(1).nullable().optional(),
    ...executionIdField,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one criterion field must be provided.',
  })

export type CreateRepositoryBody = z.infer<typeof createRepositoryBodySchema>
export type UpdateRepositoryBody = z.infer<typeof updateRepositoryBodySchema>
export type CreateRunBody = z.infer<typeof createRunBodySchema>
export type UpdateRunBody = z.infer<typeof updateRunBodySchema>
export type CreateStepBody = z.infer<typeof createStepBodySchema>
export type UpdateStepBody = z.infer<typeof updateStepBodySchema>
export type CreateBriefBody = z.infer<typeof createBriefBodySchema>
export type UpdateBriefBody = z.infer<typeof updateBriefBodySchema>
export type CreateDependencyBody = z.infer<typeof createDependencyBodySchema>
export type CreateDecisionBody = z.infer<typeof createDecisionBodySchema>
export type CreateScopedDecisionBody = z.infer<
  typeof createScopedDecisionBodySchema
>
export type ClaimCoordinatorBody = z.infer<typeof claimCoordinatorBodySchema>
export type UpdateDecisionBody = z.infer<typeof updateDecisionBodySchema>
export type IssueDelegationTokenBody = z.infer<
  typeof issueDelegationTokenBodySchema
>
export type VerifyDelegationTokenBody = z.infer<
  typeof verifyDelegationTokenBodySchema
>
export const attachExecutionBodySchema = z.strictObject({
  machineId: z.string().min(1).max(500).optional(),
  delegationToken: z.string().trim().min(1),
  nativeSessionId: z.string().trim().min(1).max(300),
  harnessKey: z.string().trim().min(1).max(100),
  harnessVersion: z.string().trim().max(100).optional(),
  credentialTtlSeconds: z
    .number()
    .int()
    .min(60)
    .max(24 * 3600)
    .optional(),
})
const nativeRefValueSchema = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .regex(
    /^[a-z0-9][a-z0-9_-]*:[^#\s]+(?:#[^\s]+)?$/i,
    'nativeRef must match <harness>:<nativeSessionId>[#<agentId>]'
  )

export const briefAttemptParentSchema = z.union([
  z.strictObject({ sessionId: requiredText(200) }),
  z.strictObject({ nativeRef: nativeRefValueSchema }),
])

export const briefAttemptIdentitySchema = z.strictObject({
  harness: requiredText(200).transform(harnessCatalogKey).optional(),
  harnessVersion: requiredText(200).optional(),
  model: requiredText(200).optional(),
  reasoningEffort: requiredText(200).optional(),
  role: requiredText(200).optional(),
  source: z.enum(['observed', 'reported']).optional(),
})

export const joinBriefAttemptBodySchema = z.strictObject({
  sessionId: requiredText(200).optional(),
  nativeRef: nativeRefValueSchema.optional(),
  requireBriefRun: z.boolean().optional(),
  parent: briefAttemptParentSchema.optional(),
  continuationOfExecutionId: requiredText(200).nullish(),
  continuationNote: z.string().trim().max(2000).nullish(),
  correction: requiredText(200).nullish(),
  identity: briefAttemptIdentitySchema.optional(),
  allowOpenDecisions: z.boolean().optional(),
  /** Issue claim details: which account and machine run the work, where, and whether to share a claimed Issue. */
  accountLabel: requiredText(200).optional(),
  machineId: requiredText(200).optional(),
  repository: requiredText(300).optional(),
  branch: requiredText(300).optional(),
  join: z.boolean().optional(),
})

export const delegationTargetBodySchema = z.strictObject({
  harness: requiredText(100).optional(),
  account: requiredText(200).optional(),
  model: requiredText(200).optional(),
  effort: requiredText(50).optional(),
})

/** The parent rule of a built-in type; null for a custom type, resolved later. */
const builtInParent = (role: string | undefined) => {
  if (!role) return null
  const resolved = resolveAgentType(role)
  return 'type' in resolved ? resolved.type.parent : null
}

export const createDelegationBodySchema = z
  .strictObject({
    /** The launcher. With `independent` it is recorded, never made the parent. */
    parentExecutionId: requiredText(200).optional(),
    /** Launch a top-level orchestrator on a Brief, Issue or Run of its own. */
    independent: z.boolean().optional(),
    task: z.string().trim().min(1).max(100000).optional(),
    briefId: requiredText(200).optional(),
    title: requiredText(300).optional(),
    /** The agent type: a built-in key, `writer`, or a custom type. */
    role: agentTypeNameSchema.optional(),
    runId: requiredText(200).optional(),
    issue: requiredText(200).optional(),
    scopePaths: z.array(requiredText(500)).max(200).optional(),
    forbiddenPaths: z.array(requiredText(500)).max(200).optional(),
    dataLevel: dataLevelSchema.optional(),
    target: delegationTargetBodySchema.optional(),
    after: z.array(requiredText(200)).max(100).optional(),
    continuationNote: z.string().trim().min(1).max(10000).optional(),
    clientRequestId: requiredText(200).optional(),
    allowOpenDecisions: z.boolean().optional(),
    /** Issue claim details: which account and machine run the work, where, and whether to share a claimed Issue. */
    accountLabel: requiredText(200).optional(),
    /** Name teammates see on the worker's Issue claim; the claim's owner user is the caller. */
    holderName: requiredText(200).optional(),
    machineId: requiredText(200).optional(),
    repository: requiredText(300).optional(),
    branch: requiredText(300).optional(),
    join: z.boolean().optional(),
  })
  .refine((data) => Boolean(data.task || data.briefId), {
    message: 'Provide task or briefId when creating a delegation.',
    path: ['task'],
  })
  // TODO(guidance): refusal for a delegation with no launcher.
  .refine((data) => data.independent || Boolean(data.parentExecutionId), {
    message: 'parentExecutionId is required unless independent is true.',
    path: ['parentExecutionId'],
  })
  // TODO(guidance): refusal for an independent launch of another role.
  .refine(
    (data) => !data.independent || builtInParent(data.role) !== 'caller',
    { message: 'An independent launch is an orchestrator.', path: ['role'] }
  )
  // TODO(guidance): refusal for an independent launch with no work of its own.
  .refine(
    (data) =>
      !data.independent || Boolean(data.briefId || data.issue || data.runId),
    {
      message: 'An independent launch needs a briefId, issue or runId.',
      path: ['briefId'],
    }
  )

export const listDelegationsQuerySchema = z.strictObject({
  taskId: requiredText(200).optional(),
})

export const listNoticesQuerySchema = z.strictObject({
  unseen: z
    .union([
      z.literal('1'),
      z.literal('0'),
      z.literal('true'),
      z.literal('false'),
      z.coerce.number(),
      z.boolean(),
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const markNoticesSeenBodySchema = z.strictObject({
  ids: z.array(requiredText(200)).min(1),
})

export const upsertRouteHealthBodySchema = upsertRouteHealthInputSchema
export const listRouteHealthQueryParamsSchema = listRouteHealthQuerySchema

export const cleanupReceiptParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  receiptId: z.string().trim().min(1),
})

export const upsertCleanupReceiptBodySchema = upsertCleanupReceiptInputSchema
export const runFinalizeBodySchema = runFinalizeInputSchema

export type UpsertCleanupReceiptBody = z.infer<
  typeof upsertCleanupReceiptBodySchema
>
export type RunFinalizeBody = z.infer<typeof runFinalizeBodySchema>
export type CreateDelegationBody = z.infer<typeof createDelegationBodySchema>
export type ListDelegationsQuery = z.infer<typeof listDelegationsQuerySchema>
export type ListNoticesQuery = z.infer<typeof listNoticesQuerySchema>
export type MarkNoticesSeenBody = z.infer<typeof markNoticesSeenBodySchema>
export type UpsertRouteHealthBody = z.infer<typeof upsertRouteHealthBodySchema>
export type ListRouteHealthQueryParams = z.infer<
  typeof listRouteHealthQueryParamsSchema
>
export type JoinBriefAttemptBody = z.infer<typeof joinBriefAttemptBodySchema>
export type CreateExecutionBody = z.infer<typeof createExecutionBodySchema>
export type UpdateExecutionBody = z.infer<typeof updateExecutionBodySchema>
export type SubmitReportBody = z.infer<typeof submitReportBodySchema>
export type VerificationToolchain = z.infer<typeof verificationToolchainSchema>
export type ListChecksQuery = z.infer<typeof listChecksQuerySchema>
export type CreateCheckBody = z.infer<typeof createCheckBodySchema>
export type UpdateCheckBody = z.infer<typeof updateCheckBodySchema>
export type CreateCriterionBody = z.infer<typeof createCriterionBodySchema>
export type UpdateCriterionBody = z.infer<typeof updateCriterionBodySchema>
