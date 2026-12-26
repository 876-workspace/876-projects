import { AGENT_TYPE_KEYS } from './agent-types.js'
import { z } from 'zod'
import { STEP_KINDS_LEGACY, STEP_KINDS_V3 } from './work-structure.js'

export {
  AUTHORIZED_ACTIONS,
  TASK_CLASSES,
  authorizedActionSchema,
  taskClassSchema,
} from './work-structure.js'
export type {
  AuthorizedAction,
  StepKindV3,
  TaskClass,
} from './work-structure.js'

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
export const EXECUTION_PATTERNS = [
  'direct',
  'orchestrated',
  'parallel',
  'continued',
  'mixed',
] as const
export const executionPatternSchema = z.enum(EXECUTION_PATTERNS)
export const RUN_RESULTS = [
  'completed',
  'partial',
  'blocked',
  'failed',
  'canceled',
  'interrupted',
] as const
export const runResultSchema = z.enum(RUN_RESULTS)
export const STEP_STATUSES = [
  'planned',
  'ready',
  'running',
  'blocked',
  'completed',
  'canceled',
] as const
export const stepStatusSchema = z.enum(STEP_STATUSES)
export const STEP_KINDS = [...STEP_KINDS_V3, ...STEP_KINDS_LEGACY] as const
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
export const DECISION_CATEGORIES = [
  'architecture',
  'domain',
  'product',
  'operations',
  'implementation',
] as const
export const decisionCategorySchema = z.enum(DECISION_CATEGORIES)
/** The agent type keys; their rules live in `agent-types.ts`. */
export const EXECUTION_ROLES = AGENT_TYPE_KEYS
export const executionRoleSchema = z.enum(EXECUTION_ROLES)
/**
 * Execution.role is free text at write time, and the server itself stores
 * `worker` for delegated children and an empty string for unclassified roots.
 * Reads map the `worker` alias to `implementer` and anything else outside the
 * canonical set to null, so one legacy row cannot fail a whole list.
 */
export function normalizeExecutionRole(value: unknown): ExecutionRole | null {
  if (value === 'worker') return 'implementer'
  const parsed = executionRoleSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
export const executionRoleReadSchema = z.preprocess(
  normalizeExecutionRole,
  executionRoleSchema.nullable()
)
export const REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  // Legacy write value: still accepted on reads so historical executions keep
  // resolving, but never used for new canonical writes. See
  // CANONICAL_REASONING_EFFORTS and AiRuntime option descriptors.
  'ultra',
] as const
export const reasoningEffortSchema = z.enum(REASONING_EFFORTS)

// Canonical AI Runtime Catalogue reasoning scale. New canonical writes must
// use one of these; `ultra` is a harness-specific raw value (e.g. Amp's
// harness mode), not a universal effort level.
export const CANONICAL_REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const
export const canonicalReasoningEffortSchema = z.enum(
  CANONICAL_REASONING_EFFORTS
)
export type CanonicalReasoningEffort = z.infer<
  typeof canonicalReasoningEffortSchema
>

export const LEGACY_REASONING_EFFORTS = ['ultra'] as const

export function isCanonicalReasoningEffort(
  value: string
): value is CanonicalReasoningEffort {
  return (CANONICAL_REASONING_EFFORTS as readonly string[]).includes(value)
}

export function isLegacyReasoningEffort(value: string): boolean {
  return (LEGACY_REASONING_EFFORTS as readonly string[]).includes(value)
}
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
/** Statuses that count as a failure. `canceled` is not one. */
export const FAILED_EXECUTION_STATUSES = [
  'failed',
  'killed',
  'interrupted',
  'quota-exhausted',
] as const satisfies readonly (typeof EXECUTION_STATUSES)[number][]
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
export const VERIFICATION_SUBJECT_TYPES = [
  'run',
  'repository',
  'statement',
  'example',
  'release',
] as const
export const verificationSubjectTypeSchema = z.enum(
  VERIFICATION_SUBJECT_TYPES
)
export type VerificationSubjectType = z.infer<
  typeof verificationSubjectTypeSchema
>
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
export const CRITERION_STATUSES = [
  'pending',
  'passed',
  'failed',
  'waived',
] as const
export const criterionStatusSchema = z.enum(CRITERION_STATUSES)

export type RunStatus = z.infer<typeof runStatusSchema>
export type RunStrategy = z.infer<typeof runStrategySchema>
export type ExecutionPattern = z.infer<typeof executionPatternSchema>
export type RunResult = z.infer<typeof runResultSchema>
export type ExecutionRole = z.infer<typeof executionRoleSchema>
export type ExecutionStatus = z.infer<typeof executionStatusSchema>
export type ReportResult = z.infer<typeof reportResultSchema>
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>

/**
 * What was paid beyond a subscription: `none` is 0, `billed` is a provider's
 * own amount, `estimated` is the list price of requests that are paid per use,
 * `mixed` holds both or several currencies, and `unknown` is not 0.
 */
export const usageCashStateSchema = z.enum([
  'none',
  'billed',
  'estimated',
  'mixed',
  'unknown',
])
export type UsageCashState = z.infer<typeof usageCashStateSchema>
