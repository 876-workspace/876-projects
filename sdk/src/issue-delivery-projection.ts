import { z } from 'zod'
import { isSemanticTaskClass } from './work-structure.js'
import { isSuccessfulRun, isFailedRun } from './run-outcome.js'

export const DELIVERY_STATES = [
  'not-started',
  'active',
  'verifying',
  'reviewing',
  'completed-evidence',
  'blocked',
  'tracking-degraded',
] as const
export const deliveryStateSchema = z.enum(DELIVERY_STATES)
export type DeliveryState = z.infer<typeof deliveryStateSchema>

export const DELIVERY_DRIFTS = [
  'workflow-behind-delivery',
  'workflow-ahead-of-evidence',
  'task-state-stale',
  'missing-runtime-tracking',
  'evidence-withdrawn',
  'attribution-gap',
] as const
export const deliveryDriftSchema = z.enum(DELIVERY_DRIFTS)
export type DeliveryDrift = z.infer<typeof deliveryDriftSchema>

export const DELIVERY_TRANSITION_REASONS = [
  'run-started',
  'verification-started',
  'evidence-complete',
  'evidence-complete-acceptance-undeclared',
] as const
export const deliveryTransitionReasonSchema = z.enum(
  DELIVERY_TRANSITION_REASONS
)
export type DeliveryTransitionReason = z.infer<
  typeof deliveryTransitionReasonSchema
>

export const deliveryEvidenceSchema = z.object({
  activeRunIds: z.array(z.string()),
  completedRunIds: z.array(z.string()),
  openPullRequests: z.array(z.string()),
  mergedPullRequests: z.array(z.string()),
  verificationPassed: z.number().int().nonnegative(),
  verificationFailed: z.number().int().nonnegative(),
  semanticTasksPending: z.number().int().nonnegative(),
  semanticTasksCompleted: z.number().int().nonnegative(),
  reportsPresent: z.boolean(),
})
export type DeliveryEvidence = z.infer<typeof deliveryEvidenceSchema>

export const deliveryAcceptanceSchema = z.object({
  declared: z.boolean(),
  requiredVerifications: z.array(z.string()),
  satisfied: z.boolean(),
})
export type DeliveryAcceptance = z.infer<typeof deliveryAcceptanceSchema>

export const unattributedCandidateSchema = z.object({
  sha: z.string(),
  paths: z.array(z.string()),
  repository: z.string().nullable(),
  url: z.string().nullable(),
})
export type UnattributedCandidate = z.infer<typeof unattributedCandidateSchema>

export const deliveryRecommendedTransitionSchema = z.object({
  from: z.string(),
  to: z.string(),
  reasonCode: deliveryTransitionReasonSchema,
})
export type DeliveryRecommendedTransition = z.infer<
  typeof deliveryRecommendedTransitionSchema
>

export const issueDeliveryProjectionSchema = z.object({
  issueId: z.string(),
  identifier: z.string(),
  workflowState: z.string(),
  deliveryState: deliveryStateSchema,
  evidence: deliveryEvidenceSchema,
  acceptance: deliveryAcceptanceSchema,
  scope: z.array(z.string()),
  unattributed: z.array(unattributedCandidateSchema),
  attributionStatus: z.enum(['available', 'unavailable']),
  drift: deliveryDriftSchema.nullable(),
  recommendedTransition: deliveryRecommendedTransitionSchema.optional(),
})
export type IssueDeliveryProjection = z.infer<
  typeof issueDeliveryProjectionSchema
>
export const issueRunProjectionSchema = issueDeliveryProjectionSchema
export type IssueRunProjection = IssueDeliveryProjection

const ACTIVE_RUN_STATUSES = new Set([
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
  'blocked',
])

const IN_FLIGHT_RUN_STATUSES = new Set([
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
])

const TRACKED_RUN_STATUSES = new Set(['implementing', 'verifying', 'blocked'])

const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'canceled'])

const OPEN_TASK_STATUSES = new Set(['pending', 'in-progress', 'blocked'])

export type DeliveryProjectionRunInput = {
  id: string
  status: string
  targets: string[]
  result?: string | null
}

export type DeliveryProjectionPullRequestInput = {
  url: string
  state: string | null
}

export type DeliveryProjectionCheckInput = {
  name: string
  status: string
}

export type DeliveryProjectionTaskInput = {
  status: string
  taskClass?: string | null
}

export type DeliveryProjectionCriterionInput = {
  status: string
}

export type DeliveryProjectionCommitInput = {
  sha: string
  paths: string[]
  repository: string | null
  url: string | null
}

export type DeliveryProjectionInput = {
  issueId: string
  identifier: string
  workflowState: string
  runs: DeliveryProjectionRunInput[]
  pullRequests: DeliveryProjectionPullRequestInput[]
  checks: DeliveryProjectionCheckInput[]
  tasks: DeliveryProjectionTaskInput[]
  criteria: DeliveryProjectionCriterionInput[]
  reportsPresent: boolean
  executionsPerRun: { runId: string; count: number }[]
  commits: DeliveryProjectionCommitInput[] | null
  attributedShas: string[]
}

function normalizeScopePath(path: string): string {
  return path.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '')
}

function pathInScope(scopePath: string, candidatePath: string): boolean {
  const scope = normalizeScopePath(scopePath)
  const candidate = normalizeScopePath(candidatePath)
  if (!scope || !candidate) return false
  return candidate === scope || candidate.startsWith(`${scope}/`)
}

/**
 * Matches merged commits against declared issue scope. Pure so the future
 * commit store can reuse it unchanged; the service passes an empty commit
 * list until that store lands, which yields no candidates rather than noise.
 */
export function matchUnattributedCommits(
  scopePaths: string[],
  commits: DeliveryProjectionCommitInput[],
  attributedShas: string[]
): UnattributedCandidate[] {
  if (scopePaths.length === 0) return []
  const attributed = new Set(attributedShas)
  const scope = scopePaths.map(normalizeScopePath).filter(Boolean)

  return commits
    .filter((commit) => !attributed.has(commit.sha))
    .filter((commit) =>
      commit.paths.some((path) =>
        scope.some((entry) => pathInScope(entry, path))
      )
    )
    .map((commit) => ({
      sha: commit.sha,
      paths: commit.paths,
      repository: commit.repository,
      url: commit.url,
    }))
}

function deriveDeliveryState(args: {
  evidenceComplete: boolean
  verifying: boolean
  degraded: boolean
  activeWork: boolean
  stuck: boolean
}): DeliveryState {
  if (args.evidenceComplete) return 'completed-evidence'
  if (args.verifying) return 'verifying'
  // `reviewing` needs a review-requested signal that pull-request links do
  // not track yet; open PRs count as active work until PROJ-746 adds it.
  if (args.stuck) return 'blocked'
  if (args.degraded) return 'tracking-degraded'
  if (args.activeWork) return 'active'
  return 'not-started'
}

function deriveDrift(args: {
  workflowState: string
  deliveryState: DeliveryState
  hasActiveRuns: boolean
  hasEvidence: boolean
  tasksStale: boolean
  runtimeMissing: boolean
  hasUnattributed: boolean
}): DeliveryDrift | null {
  const { workflowState, deliveryState } = args
  // `evidence-withdrawn` needs revert webhooks; reserved for PROJ-746.
  const unstarted = workflowState === 'backlog' || workflowState === 'todo'
  const started =
    workflowState === 'in-progress' || workflowState === 'in-review'
  if (
    (unstarted || started) &&
    (deliveryState === 'completed-evidence' ||
      (unstarted && args.hasActiveRuns))
  )
    return 'workflow-behind-delivery'
  if (
    (workflowState === 'done' && deliveryState !== 'completed-evidence') ||
    (started && !args.hasEvidence && !args.hasUnattributed)
  )
    return 'workflow-ahead-of-evidence'
  if (args.tasksStale) return 'task-state-stale'
  if (args.runtimeMissing) return 'missing-runtime-tracking'
  if (args.hasUnattributed) return 'attribution-gap'
  return null
}

function deriveRecommendedTransition(args: {
  workflowState: string
  deliveryState: DeliveryState
  hasActiveRuns: boolean
  acceptanceDeclared: boolean
}): DeliveryRecommendedTransition | undefined {
  const { workflowState } = args
  if (workflowState === 'done' || workflowState === 'canceled') return undefined
  // Tenant-custom workflow states are never transitioned automatically.
  if (
    workflowState !== 'backlog' &&
    workflowState !== 'todo' &&
    workflowState !== 'in-progress' &&
    workflowState !== 'in-review'
  )
    return undefined
  if (args.deliveryState === 'completed-evidence')
    return {
      from: workflowState,
      to: 'done',
      reasonCode: args.acceptanceDeclared
        ? 'evidence-complete'
        : 'evidence-complete-acceptance-undeclared',
    }
  if (
    (workflowState === 'backlog' || workflowState === 'todo') &&
    args.hasActiveRuns
  )
    return { from: workflowState, to: 'in-progress', reasonCode: 'run-started' }
  if (workflowState === 'in-progress' && args.deliveryState === 'verifying')
    return {
      from: workflowState,
      to: 'in-review',
      reasonCode: 'verification-started',
    }
  return undefined
}

export function deriveIssueDeliveryProjection(
  input: DeliveryProjectionInput
): IssueDeliveryProjection {
  const activeRunIds = input.runs
    .filter((run) => ACTIVE_RUN_STATUSES.has(run.status))
    .map((run) => run.id)
  const completedRunIds = input.runs
    .filter(isSuccessfulRun)
    .map((run) => run.id)
  const verifying = input.runs.some((run) => run.status === 'verifying')
  const terminalRuns = input.runs.filter((run) =>
    TERMINAL_RUN_STATUSES.has(run.status)
  )
  const failedRuns = input.runs.filter(isFailedRun)
  const blockedRuns = input.runs.filter((run) => run.status === 'blocked')

  const openPullRequests = input.pullRequests
    .filter((pr) => pr.state === 'open' || pr.state === null)
    .map((pr) => pr.url)
  const mergedPullRequests = input.pullRequests
    .filter((pr) => pr.state === 'merged')
    .map((pr) => pr.url)
  const closedPullRequests = input.pullRequests.filter(
    (pr) => pr.state === 'merged' || pr.state === 'closed'
  )

  const verificationPassed = input.checks.filter(
    (check) => check.status === 'passed'
  ).length
  const failedChecks = input.checks.filter((check) => check.status === 'failed')
  const verificationFailed = failedChecks.length
  const unresolvedChecks = input.checks.filter(
    (check) => check.status === 'failed' || check.status === 'pending'
  )
  const requiredVerifications = [
    ...new Set(unresolvedChecks.map((check) => check.name)),
  ].sort()

  const semanticTasks = input.tasks.filter((task) =>
    isSemanticTaskClass(task.taskClass)
  )
  const semanticTasksPending = semanticTasks.filter((task) =>
    OPEN_TASK_STATUSES.has(task.status)
  ).length
  const semanticTasksCompleted = semanticTasks.filter(
    (task) => task.status === 'completed'
  ).length

  const declared = input.criteria.length > 0
  const satisfied =
    declared &&
    input.criteria.every(
      (criterion) =>
        criterion.status === 'passed' || criterion.status === 'waived'
    ) &&
    unresolvedChecks.length === 0

  const scope = [
    ...new Set(
      input.runs
        .flatMap((run) => run.targets)
        .map(normalizeScopePath)
        .filter(Boolean)
    ),
  ].sort()
  const unattributed = matchUnattributedCommits(
    scope,
    input.commits ?? [],
    input.attributedShas
  )

  const evidenceComplete =
    (input.runs.some(isSuccessfulRun) || mergedPullRequests.length > 0) &&
    activeRunIds.length === 0 &&
    openPullRequests.length === 0 &&
    unresolvedChecks.length === 0 &&
    (!declared || satisfied) &&
    semanticTasksPending === 0
  const trackedRuns = input.runs.filter((run) =>
    TRACKED_RUN_STATUSES.has(run.status)
  )
  const trackingFootprint =
    semanticTasks.length + input.checks.length + (input.reportsPresent ? 1 : 0)
  const degraded = trackedRuns.length > 0 && trackingFootprint === 0
  const activeWork = activeRunIds.length > 0 || openPullRequests.length > 0
  const inFlightWork =
    input.runs.some((run) => IN_FLIGHT_RUN_STATUSES.has(run.status)) ||
    openPullRequests.length > 0
  const terminalEvidence =
    terminalRuns.length > 0 || closedPullRequests.length > 0
  const stuck =
    !inFlightWork &&
    (blockedRuns.length > 0 ||
      failedRuns.length > 0 ||
      verificationFailed > 0 ||
      (terminalEvidence && semanticTasksPending > 0))
  const deliveryState = deriveDeliveryState({
    evidenceComplete,
    verifying,
    degraded,
    activeWork,
    stuck,
  })

  const executionsByRun = new Map(
    input.executionsPerRun.map((entry) => [entry.runId, entry.count])
  )
  const runtimeMissing = trackedRuns.some(
    (run) => (executionsByRun.get(run.id) ?? 0) === 0
  )
  const tasksStale =
    semanticTasksPending > 0 && !inFlightWork && terminalEvidence
  const hasEvidence =
    input.runs.length > 0 ||
    input.pullRequests.length > 0 ||
    input.tasks.length > 0 ||
    input.checks.length > 0 ||
    input.reportsPresent

  const drift = deriveDrift({
    workflowState: input.workflowState,
    deliveryState,
    hasActiveRuns: activeRunIds.length > 0,
    hasEvidence,
    tasksStale,
    runtimeMissing,
    hasUnattributed: unattributed.length > 0,
  })

  const recommendedTransition = deriveRecommendedTransition({
    workflowState: input.workflowState,
    deliveryState,
    hasActiveRuns: activeRunIds.length > 0,
    acceptanceDeclared: declared,
  })

  const projection: IssueDeliveryProjection = {
    issueId: input.issueId,
    identifier: input.identifier,
    workflowState: input.workflowState,
    deliveryState,
    evidence: {
      activeRunIds,
      completedRunIds,
      openPullRequests,
      mergedPullRequests,
      verificationPassed,
      verificationFailed,
      semanticTasksPending,
      semanticTasksCompleted,
      reportsPresent: input.reportsPresent,
    },
    acceptance: {
      declared,
      requiredVerifications,
      satisfied,
    },
    scope,
    unattributed,
    attributionStatus: input.commits === null ? 'unavailable' : 'available',
    drift,
    ...(recommendedTransition ? { recommendedTransition } : {}),
  }

  return issueDeliveryProjectionSchema.parse(projection)
}
