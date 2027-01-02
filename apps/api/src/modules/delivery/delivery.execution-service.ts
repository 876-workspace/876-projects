import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import {
  canonicalExternalPullRequest,
  EXTERNAL_WORK_SOURCE_PREFIX,
  EXTERNAL_WORKER_LABELS,
  readExternalExecutionEvidence,
  type RecordExternalExecutionBody,
  type ExternalExecutionEvidence,
} from '@876/projects/contracts'
import type { AcceptExecutionInput } from '@876/projects/contracts'
import {
  effectiveRuntimeSelection,
  hasRuntimeAttributionChange,
  canonicalRuntimeIntent,
  hasBoundExecutionIdentityChange,
  runtimeSelectionsFromSnapshot,
  type RuntimeSelectionInput,
  type ExecutionUsageInput,
} from '@876/projects/ai-execution-runtime'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { claimIssue, claimRefusal } from '../issue-claims/index.js'
import {
  assertSemanticGateProvenance,
  isExternalProvenance,
} from '@876/projects/runtime/trust'
import {
  formatEndReason,
  sanitizeTerminationReason,
} from '@876/projects/agent-end-reason'
import { normalizeExecutionRole } from '@876/projects/contracts'
import {
  redactSecretShapes,
  redactSecretsIn,
} from '@876/projects/secret-shapes'
import {
  isBriefClosedForAttempts,
  resolveLatestBriefAttemptId,
  roleForBriefKind,
} from './brief-attempts.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import {
  BriefAttemptConflictError,
  BriefAttemptRunConflictError,
  BriefClosedError,
  BriefLiveAttemptInOtherRunError,
  BriefRunKeyConflictError,
  ExecutionTerminalError,
} from './delivery.delegation-errors.js'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { reconcileAgentNotifications } from './delivery.agent-notifications.js'
import * as repository from './delivery.repository.js'
import { closeRunsOfEndedSessionsSafely } from './delivery.run-auto-close.js'
import { recordClientUsage } from './delivery.usage-records.js'
import {
  deliveredGuidance,
  mergeSnapshotGuidance,
  parseBriefSnapshot,
  snapshotJson,
} from './delivery.brief-snapshot.js'
import { resolveIssue } from '../issues/index.js'
import { resolveBriefIssueId } from './delivery.brief-issue.js'
import { resolveWorkerTask } from '../run-tasks/run-task.worker.repository.js'
import { bindExecutionToCorrection } from '../reviews/reviews.service.js'
import {
  withParentRights,
  type SessionAnswer,
  NO_PERSON_PROOF,
  personOfNewSession,
  type PersonProof,
  type SessionGrant,
} from '../agent-sessions/agent-session.owner.js'
import { emitDeliveryEvent, resolveEventActor } from './delivery.event-write.js'
import { resolveTenantSession } from '../harness-sessions/index.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import type {
  CreateCheckBody,
  CreateExecutionBody,
  JoinBriefAttemptBody,
  ListChecksQuery,
  SubmitReportBody,
  UpdateCheckBody,
  UpdateExecutionBody,
} from './delivery.schemas.js'
import * as policyRepository from './delivery.policy-repository.js'
import { checkAcceptance } from './delivery.execution-policy-service.js'
import { executionStatusSchema } from './delivery.schemas.js'
import {
  canTransitionExecution,
  executionLifecycleTimestamps,
  EXECUTION_STATUS_EVENTS,
  isTerminalExecutionStatus,
} from './delivery.lifecycle.js'
import * as plans from '../plans/index.js'
import {
  extractRuntimeConfiguration,
  serializeBrief,
  serializeExecution,
  type BriefRow,
  type RunRow,
  type ExecutionRow,
  serializeVerification,
  type SerializedBrief,
  type SerializedExecution,
  type SerializedVerification,
  type VerificationRow,
} from './delivery.serializers.js'
import { reconcileExecutionArtifacts } from '../agent-capture/agent-capture.reconciliation-service.js'
import {
  attributeExecutionRuntime,
  isKnownHarnessRoute,
  listHarnesses,
  listModels,
  resolveExecutionDisplayAttribution,
} from '../ai-catalog/index.js'
import {
  cascadeBriefExecutionBoundSafely,
  cascadeExecutionReportFinalSafely,
  findOpenDecisionBlockersForBrief,
  formatOpenDecisionBlockerList,
} from './delivery.status-cascade.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

const log = getLogger('delivery-executions')

/** Called only after authenticated, successful writes; this never touches a lease. */
export async function recordAuthenticatedExecutionActivity(
  organizationId: string,
  executionId: string
): Promise<void> {
  try {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) return
    await repository.recordExecutionServerActivity(
      tenant.data.id,
      executionId,
      now()
    )
    // Corroborating MCP activity for blind-observer detection. Best
    // effort: a missing projection row simply means no runtime plane.
    const { recordMcpActivity } = await import('../runtime/index.js')
    await recordMcpActivity(tenant.data.id, executionId, nowUnixSeconds())
  } catch (error) {
    log.warn(
      { executionId, error },
      'authenticated execution activity could not be recorded'
    )
  }
}

async function applyUsage(
  tenantId: string,
  executionId: string,
  usage: ExecutionUsageInput | null | undefined
) {
  if (!usage) return
  await recordClientUsage(tenantId, executionId, usage)
}

function previousRuntime(execution: ExecutionRow): RuntimeSelectionInput {
  const snapshot = extractRuntimeConfiguration(execution.runtimeConfiguration)
  return { ...execution, options: runtimeSelectionsFromSnapshot(snapshot) }
}

function executionTransitionEvent(
  fromStatus: string,
  toStatus: string,
  occurredAt: bigint
) {
  if (fromStatus === toStatus) return null
  const eventType =
    EXECUTION_STATUS_EVENTS[toStatus as keyof typeof EXECUTION_STATUS_EVENTS]
  if (!eventType) return null
  return {
    id: generateId('deliveryEvent'),
    eventType,
    actorType: 'system',
    metadata: { fromStatus, toStatus },
    occurredAt,
  }
}

export async function validateExecutionParent(
  tenantId: string,
  runId: string,
  executionId: string,
  parentExecutionId: string | null | undefined
) {
  const resolved = await resolveDelegationDepth(
    tenantId,
    runId,
    executionId,
    parentExecutionId
  )
  return 'error' in resolved ? resolved.error : null
}

/**
 * Walks the parent chain to validate ancestry (cycle-free, same tenant) and to
 * compute the delegation depth the child would occupy: roots sit at 0, each
 * delegated level adds one. The walked ancestry is a lower bound because
 * migrated executions may still carry the default stored depth of zero.
 * Lineage may cross Runs (e.g. a coordinator in one Run delegating into another).
 */
export async function resolveDelegationDepth(
  tenantId: string,
  _runId: string,
  executionId: string,
  parentExecutionId: string | null | undefined
): Promise<{ depth: number } | { error: ReturnType<typeof getError> }> {
  if (!parentExecutionId) return { depth: 0 }
  const visited = new Set([executionId])
  let ancestorId: string | null | undefined = parentExecutionId
  let walked = 0
  let parentDepth: number | null = null
  while (ancestorId) {
    if (visited.has(ancestorId))
      return { error: getError('projects/execution-parent-cycle') }
    visited.add(ancestorId)
    const ancestor = await repository.retrieveExecution(tenantId, ancestorId)
    if (!ancestor) return { error: getError('projects/execution-not-found') }
    if (walked === 0) parentDepth = ancestor.delegationDepth ?? null
    walked += 1
    ancestorId = ancestor.parentExecutionId
  }
  return { depth: Math.max((parentDepth ?? 0) + 1, walked) }
}

async function resolveScopedStep(
  tenantId: string,
  runId: string,
  stepId: string | null | undefined
) {
  if (stepId === null || stepId === undefined) return null
  const step = await repository.retrieveStep(tenantId, stepId)
  if (!step || step.runId !== runId)
    return getError('projects/run-step-not-found')
  return null
}

async function invalidExecutionRoute(
  harnessKey: string | null,
  routeKey: string | null
) {
  if (!harnessKey || !routeKey) return null
  if ((await isKnownHarnessRoute(harnessKey, routeKey)) === false)
    return getError('projects/invalid-execution-route')
  return null
}

export function mapBriefPlacementTxError(error: unknown): ProjectsError | null {
  if (error instanceof BriefAttemptRunConflictError) {
    return getError('projects/brief-attempt-run-conflict', {
      params: {
        briefKey: error.briefKey,
        runId: error.runId,
        briefRunId: error.briefRunId ?? 'unassigned',
      },
    })
  }
  if (error instanceof BriefLiveAttemptInOtherRunError) {
    return getError('projects/brief-live-attempt', {
      params: { briefKey: error.briefKey },
    })
  }
  if (error instanceof BriefRunKeyConflictError) {
    return getError('projects/invalid-request', {
      param: 'runId',
      description:
        'That Run already has a Brief with the same key; rename one before placing this Brief there.',
    })
  }
  if (error instanceof BriefClosedError) {
    return getError('projects/brief-closed', {
      params: { briefKey: error.briefKey, status: error.briefStatus },
    })
  }
  if (error instanceof BriefAttemptConflictError) {
    return getError('projects/brief-attempt-conflict', {
      params: {
        executionId: error.executionId,
        currentBriefKey: error.currentBriefId,
        briefKey: error.targetBriefKey,
      },
    })
  }
  if (error instanceof ExecutionTerminalError) {
    return getError('projects/delegation-execution-terminal')
  }
  return null
}

/** Whether a Run already has an Execution attempt on a Brief. */
export async function hasBriefAttemptInRun(
  organizationId: string,
  briefId: string,
  runId: string
): Promise<boolean> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return false
  return repository.hasBriefAttemptInRun(
    tenantResolution.data.id,
    briefId,
    runId
  )
}

/** Whether an Execution other than `excludeExecutionId` ever attempted a Brief. */
export async function hasBriefAttemptByOtherExecution(
  organizationId: string,
  briefId: string,
  excludeExecutionId: string
): Promise<boolean> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return true
  return repository.hasBriefAttemptByOtherExecution(
    tenantResolution.data.id,
    briefId,
    excludeExecutionId
  )
}

/**
 * Validates that a Brief can accept an attempt in `run` without mutating
 * anything. Moving a phase Brief (and its descendants) happens atomically
 * inside the attempt-creation transaction.
 */
export async function validateBriefPlacement(
  tenantId: string,
  brief: BriefRow,
  run: RunRow,
  options?: { excludeExecutionId?: string | null }
): Promise<ProjectsError | null> {
  const moving = brief.runId !== run.id
  if (moving) {
    if (!brief.phaseId) {
      return brief.runId
        ? getError('projects/execution-brief-run-mismatch', {
            params: {
              briefKey: brief.key,
              briefRunId: brief.runId,
              runId: run.id,
            },
          })
        : getError('projects/brief-run-required')
    }
    const phase = await repository.retrievePlanPhase(tenantId, brief.phaseId)
    if (!phase || phase.projectId !== run.projectId) {
      return getError('projects/invalid-request', {
        param: 'runId',
        description: "The Run must belong to the Brief's project.",
      })
    }
    if (await repository.isPlanCompleted(tenantId, phase.planId)) {
      return getError('plan/completed')
    }
    const immutable = assertRunMutable(run)
    if (immutable !== null) return immutable
  }
  if (
    await repository.hasLiveBriefAttemptInOtherRun(tenantId, brief.id, run.id, {
      includeDescendants: moving,
      excludeExecutionId: options?.excludeExecutionId,
    })
  ) {
    return getError('projects/brief-live-attempt', {
      params: { briefKey: brief.key },
    })
  }
  return null
}

/**
 * Checks whether a verification check in `runId` may reference `briefId`.
 * Recording a check never moves a Brief; ownership follows the attempt's Run
 * or the Brief's current Run.
 */
async function validateBriefForCheck(
  tenantId: string,
  runId: string,
  briefId: string | null | undefined,
  execution: ExecutionRow | null
): Promise<ProjectsError | null> {
  if (briefId === null || briefId === undefined) return null
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief) return getError('projects/brief-not-found')
  if (execution && execution.briefId === brief.id) return null
  if (brief.runId === runId) return null
  if (await repository.hasBriefAttemptInRun(tenantId, brief.id, runId))
    return null
  return getError('projects/execution-brief-run-mismatch', {
    params: {
      briefKey: brief.key,
      briefRunId: brief.runId ?? 'none',
      runId,
    },
  })
}

/** Never store an untitled session: explicit, Brief, Task, then Issue title. */
export function fallbackSessionTitle(
  ...candidates: (string | null | undefined)[]
): string | null {
  for (const candidate of candidates) {
    const title = candidate?.trim().replace(/\s+/g, ' ')
    if (title) return title.slice(0, 200)
  }
  return null
}

async function decorateExecutionAttribution(
  organizationId: string,
  executions: SerializedExecution[]
): Promise<void> {
  if (executions.length === 0) return
  // Catalogue gaps must not block execution reads; unattributed fields keep
  // their null/unknown defaults and the UI falls back to raw identifiers.
  let models: Parameters<typeof resolveExecutionDisplayAttribution>[1] = []
  let harnesses: Parameters<typeof resolveExecutionDisplayAttribution>[2] = []
  try {
    const [modelsResult, harnessesResult] = await Promise.all([
      listModels(organizationId),
      listHarnesses(organizationId),
    ])
    models = modelsResult.data ?? []
    harnesses = harnessesResult.data ?? []
  } catch (error) {
    log.warn({ err: error }, 'execution_display_attribution_failed')
  }
  for (const execution of executions) {
    const display = resolveExecutionDisplayAttribution(
      execution,
      models,
      harnesses
    )
    execution.modelName = display.modelName
    execution.harnessName = display.harnessName
    execution.modelIconKey = display.modelIconKey
    execution.harnessIconKey = display.harnessIconKey
    execution.attributionResolution = display.attributionResolution
    // Executions recorded before prefixed ids were matched have no key stored.
    execution.canonicalModelKey ??= display.catalogModelKey
  }
}

export async function listExecutions(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedExecution[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listExecutionsByRun(tenantId, run.data.id)
  const executions = rows.map(serializeExecution)
  await decorateExecutionAttribution(organizationId, executions)
  return { data: executions, error: null }
}

/**
 * Issue ids assigned to executions of a Run, read straight from rows.
 * Worker authorization only needs ids; it must not depend on every
 * execution row passing full response serialization, because one row that
 * fails `executionSchema` would otherwise reject every delegated read in the
 * Run as `projects/invalid-request` (ZodError reaching the error handler).
 */
export async function listRunAssignedIssueIds(
  organizationId: string,
  runId: string
): Promise<ServiceResult<string[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listExecutionsByRun(tenantId, run.data.id)
  return {
    data: rows.flatMap((row) =>
      row.assignedIssueId ? [row.assignedIssueId] : []
    ),
    error: null,
  }
}

/** Records evidence supplied by a trusted Projects caller; never registers a live process. */
export async function recordExternalExecution(
  organizationId: string,
  runId: string,
  input: RecordExternalExecutionBody,
  options: {
    recordedByUserId: string | null
    canReadIssue: (id: string) => Promise<boolean>
    askParent?: (sessionId: string) => Promise<SessionAnswer>
    proof?: PersonProof
  }
) {
  const pullRequestUrl = canonicalExternalPullRequest(input.pullRequestUrl)
  if (!pullRequestUrl || (!input.issueId && !input.briefId))
    return { data: null, error: getError('projects/invalid-request') }
  return createExecution(
    organizationId,
    runId,
    {
      role: 'implementer',
      ...(input.issueId ? { issueId: input.issueId } : {}),
      briefId: input.briefId,
      parentExecutionId: input.parentExecutionId,
      sourceRef: EXTERNAL_WORK_SOURCE_PREFIX + pullRequestUrl,
      harnessKey: input.harness,
      rawModelIdentifier: input.model,
    },
    {
      ...(options.askParent ? { askParent: options.askParent } : {}),
      ...(options.proof ? { proof: options.proof } : {}),
      externalWork: {
        evidence: {
          harness: input.harness,
          pullRequestUrl,
          model: input.model,
          recordedByUserId: options.recordedByUserId,
        },
        reportMarkdown: redactSecretShapes(input.reportMarkdown),
        canReadIssue: options.canReadIssue,
      },
    }
  )
}

/** The stored person of a session that gets a child. */
async function personOfExecution(
  tenantId: string,
  executionId: string | null
): Promise<string | null> {
  if (!executionId) return null
  const execution = await repository.retrieveExecution(tenantId, executionId)
  return execution?.personUserId ?? null
}

/** Creates the Execution, and asks for the rights once more when the parent's owner changed meanwhile. */
export async function createExecution(
  organizationId: string,
  runId: string | null | undefined,
  body: CreateExecutionBody & { allowOpenDecisions?: boolean },
  options: CreateExecutionOptions = {}
): ReturnType<typeof writeExecution> {
  return withParentRights(() =>
    writeExecution(organizationId, runId, body, options)
  )
}

type CreateExecutionOptions = {
  /** Whether the caller may put an Execution under this session. */
  askParent?: (sessionId: string) => Promise<SessionAnswer>
  /** What the request proves about the person of the new Execution. */
  proof?: PersonProof
  exclusiveTask?: boolean
  externalWork?: {
    evidence: ExternalExecutionEvidence
    reportMarkdown: string
    canReadIssue: (id: string) => Promise<boolean>
  }
  launchProvenance?: Parameters<
    typeof repository.createExecution
  >[0]['launchProvenance']
  identitySources?: Parameters<
    typeof repository.createExecution
  >[0]['identitySources']
}

async function writeExecution(
  organizationId: string,
  runId: string | null | undefined,
  body: CreateExecutionBody & { allowOpenDecisions?: boolean },
  options: CreateExecutionOptions
): Promise<ServiceResult<SerializedExecution>> {
  const external = options.externalWork
  if (body.sourceRef?.startsWith(EXTERNAL_WORK_SOURCE_PREFIX) && !external)
    return {
      data: null,
      error: getError('projects/invalid-request', { param: 'sourceRef' }),
    }
  const selection = effectiveRuntimeSelection(body)
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  let effectiveRunId = runId
  if (!effectiveRunId && body.briefId) {
    const brief = await repository.retrieveBrief(tenantId, body.briefId)
    if (!brief)
      return { data: null, error: getError('projects/brief-not-found') }
    effectiveRunId = brief.runId
  }
  if (!effectiveRunId)
    return { data: null, error: getError('projects/run-not-found') }
  const run = await resolveRun(tenantId, effectiveRunId)
  if (run.error !== null) return run
  const task = body.taskId
    ? await resolveWorkerTask(
        tenantId,
        run.data.id,
        body.parentExecutionId,
        body.taskId
      )
    : null
  if (body.taskId && !task)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'taskId',
        description:
          'taskId must belong to the parent orchestrator in this Run.',
      }),
    }
  body = {
    ...body,
    issueId:
      body.issueId ??
      task?.issueId ??
      (external ? run.data.issueId : undefined),
  }
  if (external && body.issueId && !(await external.canReadIssue(body.issueId)))
    return { data: null, error: getError('projects/issue-not-found') }

  const answer = body.parentExecutionId
    ? await options.askParent?.(body.parentExecutionId)
    : undefined
  if (answer?.error) return { data: null, error: answer.error }
  const confirmParent = answer?.confirm

  const assignedIssue = body.issueId
    ? await resolveIssue(tenantId, body.issueId)
    : null
  // A Brief's phase may name an Issue of another Project; its worker keeps it.
  const phaseIssueIds =
    assignedIssue &&
    assignedIssue.projectId !== run.data.projectId &&
    body.briefId
      ? await repository.listBriefPhaseIssueIds(tenantId, body.briefId)
      : []
  if (
    body.issueId &&
    (!assignedIssue ||
      (assignedIssue.projectId !== run.data.projectId &&
        !phaseIssueIds.includes(assignedIssue.id)) ||
      assignedIssue.deletedAt ||
      assignedIssue.archivedAt)
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'issueId',
        description:
          'issueId must identify an active issue in the Run project.',
      }),
    }
  if (options.exclusiveTask && task && assignedIssue?.id !== task.issueId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'issueId',
        description: 'The delegated issue must match the task issue.',
      }),
    }
  body = { ...body, issueId: assignedIssue?.id ?? null }
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const stepError = await resolveScopedStep(tenantId, run.data.id, body.stepId)
  if (stepError !== null) return { data: null, error: stepError }
  let targetBrief: BriefRow | null = null
  if (body.briefId !== null && body.briefId !== undefined) {
    targetBrief = await repository.retrieveBrief(tenantId, body.briefId)
    if (!targetBrief)
      return { data: null, error: getError('projects/brief-not-found') }
    if (external && targetBrief.runId !== run.data.id)
      return { data: null, error: getError('projects/brief-not-found') }
    const placementError = await validateBriefPlacement(
      tenantId,
      targetBrief,
      run.data
    )
    if (placementError !== null) return { data: null, error: placementError }
  }
  const sessionTitle = fallbackSessionTitle(
    body.sessionTitle ??
      (external
        ? EXTERNAL_WORKER_LABELS[external.evidence.harness] + ' · Outside work'
        : undefined),
    targetBrief?.title,
    task?.title,
    assignedIssue?.title
  )
  const executionId = generateId('execution')
  const ancestry = await resolveDelegationDepth(
    tenantId,
    run.data.id,
    executionId,
    body.parentExecutionId
  )
  if ('error' in ancestry) return { data: null, error: ancestry.error }
  if (ancestry.depth > (run.data.delegationMaxDepth ?? 2))
    return { data: null, error: getError('projects/execution-max-depth') }
  const delegationDepth = ancestry.depth
  if (run.data.executionPattern === 'direct' && body.parentExecutionId) {
    log.warn(
      {
        runId: run.data.id,
        executionId,
        parentExecutionId: body.parentExecutionId,
      },
      'direct execution pattern has a child execution topology'
    )
  }
  const sessionError = await resolveTenantSession(
    tenantId,
    body.harnessSessionId,
    run.data.projectId
  )
  if (sessionError) return { data: null, error: sessionError }
  const routeError = await invalidExecutionRoute(
    selection.harnessKey,
    selection.routeKey
  )
  if (routeError !== null) return { data: null, error: routeError }
  if (body.sourceRef) {
    const existing = await repository.retrieveExecutionBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (existing) {
      if (
        !(external
          ? sameExternalPlacement(existing, run.data.id, body)
          : sameExecutionIntent(existing, run.data.id, body))
      )
        return {
          data: null,
          error: getError('projects/execution-source-conflict'),
        }
      if (
        external &&
        !(await matchesExternalSubmission(tenantId, existing, external))
      )
        return {
          data: null,
          error: getError('projects/execution-source-conflict'),
        }
      if (!external) await reconcileExecutionArtifacts(tenantId, existing)
      await applyUsage(tenantId, existing.id, body.usage)
      return { data: serializeExecution(existing), error: null }
    }
  }
  if (targetBrief && body.allowOpenDecisions !== true) {
    const blockers = await findOpenDecisionBlockersForBrief(tenantId, {
      id: targetBrief.id,
      runId: run.data.id,
      phaseId: targetBrief.phaseId ?? null,
      stepId:
        targetBrief.runId === run.data.id ? (targetBrief.stepId ?? null) : null,
    })
    if (blockers.length > 0) {
      return {
        data: null,
        error: getError('projects/brief-blocked-by-decision', {
          params: {
            briefKey: targetBrief.key,
            decisions: formatOpenDecisionBlockerList(blockers),
          },
          details: {
            briefId: targetBrief.id,
            briefKey: targetBrief.key,
            blockers,
          },
        }),
      }
    }
  }
  const timestamp = now()
  const parentExecutionId = body.parentExecutionId ?? null
  const creationEvent = {
    id: generateId('deliveryEvent'),
    eventType: 'execution.created',
    actorType: external?.evidence.recordedByUserId ? 'user' : 'system',
    ...(external?.evidence.recordedByUserId
      ? { actorUserId: external.evidence.recordedByUserId }
      : {}),
    metadata: {
      role: body.role,
      ...(external
        ? {
            origin: 'external-work',
            pullRequestUrl: external.evidence.pullRequestUrl,
          }
        : {}),
      ...(parentExecutionId ? { parentExecutionId, delegationDepth } : {}),
    },
    occurredAt: timestamp,
  }
  let row: Awaited<ReturnType<typeof repository.createExecution>>
  // Catalogue attribution never blocks creation: unknown models, harnesses,
  // and options resolve to null + observations, never errors.
  const attribution = await attributeExecutionRuntime(tenantId, selection)
  const personUserId = await personOfNewSession({
    ...(options.proof ?? NO_PERSON_PROOF),
    hasParent: Boolean(parentExecutionId),
    parentPersonUserId: await personOfExecution(tenantId, parentExecutionId),
  })
  try {
    row = await repository.createExecution({
      id: executionId,
      tenantId,
      runId: run.data.id,
      personUserId,
      assignedIssueId: assignedIssue?.id ?? null,
      stepId: body.stepId ?? null,
      briefId: body.briefId ?? null,
      parentExecutionId,
      delegationDepth,
      harnessSessionId: body.harnessSessionId ?? null,
      taskId: body.taskId ?? null,
      exclusiveTask: options.exclusiveTask,
      launchProvenance: options.launchProvenance
        ? {
            ...options.launchProvenance,
            resolvedHarness: attribution.harnessKey,
            resolvedModel: attribution.modelKey,
            resolvedEffort: attribution.reasoningCanonical ?? null,
          }
        : undefined,
      sourceRef: body.sourceRef ?? null,
      sessionTitle,
      ...(targetBrief && !external
        ? {
            placeBrief: {
              briefId: targetBrief.id,
              updatedAt: timestamp,
            },
          }
        : {}),
      event: creationEvent,
      beforeCreate: async (tx) => confirmParent?.(tx, tenantId),
      role: body.role,
      harnessKey: external?.evidence.harness ?? attribution.harnessKey,
      harnessVersion: attribution.harnessVersion,
      controllerHarnessKey: attribution.controllerHarnessKey,
      routeKey: attribution.routeKey,
      modelKey: attribution.modelKey,
      modelProviderKey: attribution.modelProviderKey,
      gatewayProviderKey: attribution.gatewayProviderKey,
      rawModelIdentifier: attribution.rawModelIdentifier,
      reasoningEffort: attribution.reasoningEffort,
      rawReasoningEffort: attribution.rawReasoningEffort,
      reasoningCanonical: attribution.reasoningCanonical,
      canonicalModelKey: attribution.canonicalModelKey,
      modelFamily: attribution.modelFamily,
      modelDeveloperOrgKey: attribution.modelDeveloperOrgKey,
      harnessOrgKey: attribution.harnessOrgKey,
      runtimeConfiguration: attribution.runtimeConfiguration,
      ...(external
        ? {
            identitySources: { externalWork: external.evidence },
            finishedAt: timestamp,
            reportSummary: 'External report, recorded for review',
            reportResult: 'partial',
            afterCreate: async (tx: Prisma.TransactionClient) => {
              if (
                targetBrief &&
                !(await tx.brief.findFirst({
                  where: { id: targetBrief.id, tenantId, runId: run.data.id },
                  select: { id: true },
                }))
              )
                throw new BriefAttemptRunConflictError(
                  targetBrief.key,
                  run.data.id,
                  null
                )
              await tx.executionReport.create({
                data: {
                  id: generateId('executionReport'),
                  tenantId,
                  executionId,
                  sequence: 1,
                  kind: 'implementation',
                  status: 'final',
                  result: 'partial',
                  title: 'External report',
                  summary: 'Recorded outside Projects; not verified.',
                  bodyMarkdown: external.reportMarkdown,
                  sourceRef: body.sourceRef,
                  artifactType: 'external-work',
                  artifactMetadata: external.evidence,
                  submittedAt: timestamp,
                  finalizedAt: timestamp,
                  createdAt: timestamp,
                  updatedAt: timestamp,
                },
              })
            },
          }
        : options.identitySources
          ? { identitySources: options.identitySources }
          : {}),
      status: external ? 'completed' : 'queued',
      startedAt: nullableToDbUnixSeconds(body.startedAt),
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  } catch (error) {
    const placementTxError = mapBriefPlacementTxError(error)
    if (placementTxError !== null)
      return { data: null, error: placementTxError }
    if (error instanceof Error && error.name === 'TaskAlreadyDelegatedError') {
      if (body.sourceRef) {
        const existing = await repository.retrieveExecutionBySourceRef(
          tenantId,
          body.sourceRef
        )
        if (existing && sameExecutionIntent(existing, run.data.id, body))
          return { data: serializeExecution(existing), error: null }
      }
      return { data: null, error: getError('projects/task-already-delegated') }
    }
    if (!body.sourceRef || (error as { code?: unknown }).code !== 'P2002')
      throw error
    const raced = await repository.retrieveExecutionBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (
      !raced ||
      !(external
        ? sameExternalPlacement(raced, run.data.id, body)
        : sameExecutionIntent(raced, run.data.id, body))
    )
      return {
        data: null,
        error: getError('projects/execution-source-conflict'),
      }
    if (
      external &&
      !(await matchesExternalSubmission(tenantId, raced, external))
    )
      return {
        data: null,
        error: getError('projects/execution-source-conflict'),
      }
    if (!external) await reconcileExecutionArtifacts(tenantId, raced)
    await applyUsage(tenantId, raced.id, body.usage)
    return { data: serializeExecution(raced), error: null }
  }
  if (!row) return { data: null, error: getError('projects/run-immutable') }
  if (external) return { data: serializeExecution(row), error: null }
  await applyUsage(tenantId, row.id, body.usage)
  await reconcileExecutionArtifacts(tenantId, row)
  if (parentExecutionId) {
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'execution',
      subjectId: row.id,
      stepId: row.stepId,
      briefId: row.briefId,
      executionId: row.id,
      eventType: 'execution.delegated',
      ...resolveEventActor({ executionId: parentExecutionId }),
      metadata: { parentExecutionId, delegationDepth },
    })
  }
  if (row.briefId) {
    await cascadeBriefExecutionBoundSafely(tenantId, run.data.id, row.id)
  }
  return { data: serializeExecution(row), error: null }
}

function sameExternalPlacement(
  execution: ExecutionRow,
  runId: string,
  input: CreateExecutionBody
) {
  return (
    execution.runId === runId &&
    (execution.assignedIssueId ?? null) === (input.issueId ?? null) &&
    execution.briefId === (input.briefId ?? null) &&
    execution.parentExecutionId === (input.parentExecutionId ?? null)
  )
}

async function matchesExternalSubmission(
  tenantId: string,
  execution: ExecutionRow,
  input: { evidence: ExternalExecutionEvidence; reportMarkdown: string }
) {
  const evidence = readExternalExecutionEvidence(
    execution.sourceRef,
    execution.identitySources
  )
  if (
    !evidence ||
    evidence.harness !== input.evidence.harness ||
    evidence.model !== input.evidence.model
  )
    return false
  const report = await repository.findExternalExecutionReport(
    tenantId,
    execution.id,
    execution.sourceRef
  )
  return report?.bodyMarkdown === input.reportMarkdown
}

function sameExecutionIntent(
  execution: ExecutionRow,
  runId: string,
  body: CreateExecutionBody
) {
  const fields = [
    'taskId',
    'stepId',
    'briefId',
    'parentExecutionId',
    'harnessSessionId',
  ] as const
  return (
    execution.runId === runId &&
    (execution.assignedIssueId ?? null) === (body.issueId ?? null) &&
    execution.role === body.role &&
    canonicalRuntimeIntent(previousRuntime(execution)) ===
      canonicalRuntimeIntent(effectiveRuntimeSelection(body)) &&
    fields.every(
      (field) => (execution[field] ?? null) === (body[field] ?? null)
    )
  )
}

export async function retrieveExecution(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<SerializedExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveExecution(tenantId, executionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  const execution = serializeExecution(row)
  await decorateExecutionAttribution(organizationId, [execution])
  return { data: execution, error: null }
}

/** The Run and the parent of an Execution, for a check that needs no more. */
export async function retrieveExecutionPlace(
  organizationId: string,
  executionId: string
): Promise<{
  runId: string
  parentExecutionId: string | null
  launchedByExecutionId: string | null
} | null> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return null
  return repository.retrieveExecutionPlace(tenant.data.id, executionId)
}

/**
 * Whether an Execution has a process that is still alive (starting, connected
 * or running). An in-process sub-agent has no runtime binding and never does.
 */
export async function hasLiveProcess(
  organizationId: string,
  executionId: string
): Promise<boolean> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return true
  const [binding] = await repository.listRuntimeBindingsByExecutionIds(
    tenantResolution.data.id,
    [executionId]
  )
  return (
    binding !== undefined &&
    ['pending', 'starting', 'connected', 'running'].includes(
      binding.runtimeStatus
    )
  )
}

export async function updateExecution(
  organizationId: string,
  executionId: string,
  body: UpdateExecutionBody
): Promise<ServiceResult<SerializedExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  const existingStatus = executionStatusSchema.parse(existing.status)
  const status = body.status ?? existingStatus
  if (
    immutable &&
    existing.parentExecutionId === null &&
    existingStatus === 'completed' &&
    status === 'completed' &&
    Object.keys(body).every((key) =>
      ['status', 'expectedUpdatedAt', 'finishedAt'].includes(key)
    )
  )
    return { data: serializeExecution(existing), error: null }
  const isFinalizerCompletion =
    immutable !== null &&
    existing.parentExecutionId === null &&
    existingStatus === 'running' &&
    status === 'completed' &&
    Object.keys(body).every((key) =>
      ['status', 'expectedUpdatedAt'].includes(key)
    )
  if (immutable !== null && !isFinalizerCompletion)
    return { data: null, error: immutable }
  if (!canTransitionExecution(existingStatus, status))
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  if (
    status === 'running' &&
    run.data.executionPattern === 'orchestrated' &&
    existing.role !== 'orchestrator'
  ) {
    const executions = await repository.listExecutionsByRun(
      tenantId,
      run.data.id
    )
    if (
      !executions.some(
        (execution) =>
          execution.role === 'orchestrator' &&
          ['queued', 'running'].includes(execution.status)
      )
    ) {
      log.warn(
        { runId: run.data.id, executionId: existing.id },
        'orchestrated run started a worker before registering its orchestrator'
      )
    }
  }
  const runtimeChanged = hasRuntimeAttributionChange(body)
  if (runtimeChanged && !['queued', 'running'].includes(existing.status))
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  const previous = previousRuntime(existing)
  const selection = effectiveRuntimeSelection(body, previous)
  if (hasBoundExecutionIdentityChange(previous, selection))
    return {
      data: null,
      error: getError('projects/identity-immutable'),
    }
  const routeError = await invalidExecutionRoute(
    selection.harnessKey,
    selection.routeKey
  )
  if (routeError !== null) return { data: null, error: routeError }
  if (body.harnessSessionId !== undefined) {
    const sessionError = await resolveTenantSession(
      tenantId,
      body.harnessSessionId,
      run.data.projectId
    )
    if (sessionError) return { data: null, error: sessionError }
  }
  const timestamp = now()
  // Re-attribute when the harness refines identity mid-run. Catalogue gaps
  // resolve to null + observations, never errors.
  let reattribution: Awaited<
    ReturnType<typeof attributeExecutionRuntime>
  > | null = null
  if (runtimeChanged) {
    reattribution = await attributeExecutionRuntime(tenantId, {
      ...selection,
      modelProviderKey: existing.modelProviderKey,
      gatewayProviderKey: existing.gatewayProviderKey,
    })
  }
  const row = await repository.updateExecutionIfStatus(
    tenantId,
    existing.id,
    existing.status,
    {
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.harnessSessionId !== undefined
        ? { harnessSessionId: body.harnessSessionId }
        : {}),
      ...(reattribution
        ? {
            harnessKey: reattribution.harnessKey,
            modelProviderKey: reattribution.modelProviderKey,
            gatewayProviderKey: reattribution.gatewayProviderKey,
            harnessVersion: reattribution.harnessVersion,
            controllerHarnessKey: reattribution.controllerHarnessKey,
            modelKey: reattribution.modelKey,
            rawModelIdentifier: reattribution.rawModelIdentifier,
            routeKey: reattribution.routeKey,
            reasoningEffort: reattribution.reasoningEffort,
            rawReasoningEffort: reattribution.rawReasoningEffort,
            reasoningCanonical: reattribution.reasoningCanonical,
            canonicalModelKey: reattribution.canonicalModelKey,
            modelFamily: reattribution.modelFamily,
            modelDeveloperOrgKey: reattribution.modelDeveloperOrgKey,
            harnessOrgKey: reattribution.harnessOrgKey,
            // The agent type is kept as it was at launch.
            runtimeConfiguration: keepAgentType(
              reattribution.runtimeConfiguration,
              existing.runtimeConfiguration
            ),
          }
        : {}),
      ...executionLifecycleTimestamps(
        existing,
        {
          status,
          startedAt: nullableToDbUnixSeconds(body.startedAt),
          finishedAt: nullableToDbUnixSeconds(body.finishedAt),
        },
        timestamp
      ),
      ...(body.exitCode !== undefined ? { exitCode: body.exitCode } : {}),
      ...(body.terminationReason !== undefined
        ? {
            terminationReason: sanitizeTerminationReason(
              body.terminationReason
            ),
          }
        : {}),
      // The worker's own projects_session end wins: never overwrite a recorded outcome.
      ...(body.outcome !== undefined && !existing.sessionOutcome
        ? { sessionOutcome: body.outcome }
        : {}),
      updatedAt: timestamp,
    },
    [
      ...(body.status !== undefined && existing.status !== status
        ? [executionTransitionEvent(existing.status, status, timestamp)].filter(
            (event): event is NonNullable<typeof event> => event !== null
          )
        : []),
      ...(reattribution
        ? [
            {
              id: generateId('deliveryEvent'),
              eventType: 'execution.runtime-attribution-changed',
              actorType: 'system',
              occurredAt: timestamp,
              metadata: {
                before: extractRuntimeConfiguration(
                  existing.runtimeConfiguration
                ),
                after: reattribution.runtimeConfiguration,
              },
            },
          ]
        : []),
    ],
    body.expectedUpdatedAt != null
      ? toDbUnixSeconds(body.expectedUpdatedAt)
      : null
  )
  if (!row)
    return {
      data: null,
      error: getError(
        body.expectedUpdatedAt != null
          ? 'projects/execution-update-conflict'
          : 'projects/invalid-execution-transition'
      ),
    }
  await applyUsage(tenantId, row.id, body.usage)
  if (existing.status !== row.status && isTerminalExecutionStatus(row.status)) {
    await plans.recordEndCheckpointSafely(tenantId, [row.id])
    await closeRunsOfEndedSessionsSafely(tenantId, [row.id])
  }
  if (existing.status !== row.status)
    await reconcileAgentNotifications(tenantId, row.runId)
  return { data: serializeExecution(row), error: null }
}

export async function submitExecutionReport(
  organizationId: string,
  executionId: string,
  body: SubmitReportBody
): Promise<ServiceResult<SerializedExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const before = executionStatusSchema.parse(existing.status)
  const status =
    body.status ??
    (body.reportResult === 'completed'
      ? 'completed'
      : body.reportResult === 'failed'
        ? 'failed'
        : body.reportResult === 'partial'
          ? 'running'
          : before)
  // The existing report convenience operation implicitly starts queued work.
  // Keep that compatibility path while granular status updates remain strict.
  const implicitStart =
    before === 'queued' && (status === 'completed' || status === 'failed')
  if (
    !canTransitionExecution(
      implicitStart ? 'running' : before,
      executionStatusSchema.parse(status)
    )
  )
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  const timestamp = now()
  const row = await repository.updateExecutionIfStatus(
    tenantId,
    existing.id,
    existing.status,
    {
      status,
      ...(body.reportMarkdown !== undefined
        ? { reportMarkdown: redactSecretsIn(body.reportMarkdown) }
        : {}),
      ...(body.reportSummary !== undefined
        ? { reportSummary: redactSecretsIn(body.reportSummary) }
        : {}),
      ...(body.reportResult !== undefined
        ? { reportResult: body.reportResult }
        : {}),
      ...executionLifecycleTimestamps(
        existing,
        {
          status,
          ...(implicitStart ? { startedAt: timestamp } : {}),
        },
        timestamp
      ),
      updatedAt: timestamp,
    },
    executionTransitionEvent(existing.status, status, timestamp)
  )
  if (!row)
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  if (row.briefId && body.reportResult) {
    await cascadeExecutionReportFinalSafely(tenantId, row.id, body.reportResult)
  }
  if (isTerminalExecutionStatus(row.status))
    await closeRunsOfEndedSessionsSafely(tenantId, [row.id])
  return { data: serializeExecution(row), error: null }
}

export async function acceptExecution(
  organizationId: string,
  executionId: string,
  actor: AcceptExecutionInput = {}
): Promise<ServiceResult<SerializedExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  if (actor.acceptedByUserId && actor.acceptedByExecutionId)
    return { data: null, error: getError('projects/invalid-request') }
  if (!existing.accepted) {
    const policy = await checkAcceptance(organizationId, executionId, actor)
    if (policy.error !== null) return { data: null, error: policy.error }
  }
  const result = await repository.withExecutionAcceptanceWrite(
    tenantId,
    run.data.id,
    executionId,
    async (store) => {
      if (store.execution.accepted)
        return { data: serializeExecution(store.execution), error: null }
      const immutable = assertRunMutable(store.run)
      if (immutable) return { data: null, error: immutable }
      if (actor.acceptedByExecutionId) {
        const acceptanceActor = await store.actor(actor.acceptedByExecutionId)
        if (!acceptanceActor || acceptanceActor.id === executionId)
          return {
            data: null,
            error: getError('projects/execution-acceptance-actor-invalid'),
          }
      }
      const timestamp = now()
      const row = await store.accept({
        acceptedAt: timestamp,
        acceptedByUserId: actor.acceptedByUserId ?? null,
        acceptedByExecutionId: actor.acceptedByExecutionId ?? null,
        updatedAt: timestamp,
      })
      await store.recordEvent({
        id: generateId('deliveryEvent'),
        eventType: 'execution.accepted',
        actorType: actor.acceptedByUserId
          ? 'user'
          : actor.acceptedByExecutionId
            ? 'execution'
            : 'system',
        actorUserId: actor.acceptedByUserId ?? null,
        actorExecutionId: actor.acceptedByExecutionId ?? null,
        occurredAt: timestamp,
      })
      return { data: serializeExecution(row), error: null }
    }
  )
  return (
    result ?? {
      data: null,
      error: getError('projects/execution-not-found'),
    }
  )
}

async function resolveVerificationReuse(projectId: string): Promise<string> {
  if (typeof policyRepository.retrieveVerificationReuse !== 'function')
    return 'allowed'
  return (
    (await policyRepository.retrieveVerificationReuse(projectId)) ?? 'allowed'
  )
}

function serializeCheckWithFreshness(
  row: VerificationRow,
  fingerprint?: string,
  verificationReuse?: string
): SerializedVerification {
  if (fingerprint === undefined) return serializeVerification(row)
  const fresh =
    verificationReuse !== 'never' &&
    Boolean(row.fingerprint && row.fingerprint === fingerprint)
  return serializeVerification(row, { fresh })
}

export async function listChecks(
  organizationId: string,
  runId: string,
  query?: ListChecksQuery
): Promise<ServiceResult<SerializedVerification[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listChecksByRun(tenantId, run.data.id)
  const fingerprint = query?.fingerprint
  const verificationReuse =
    fingerprint !== undefined && rows.length > 0
      ? await resolveVerificationReuse(run.data.projectId)
      : undefined
  return {
    data: rows.map((row) =>
      serializeCheckWithFreshness(row, fingerprint, verificationReuse)
    ),
    error: null,
  }
}

export async function createCheck(
  organizationId: string,
  runId: string,
  body: CreateCheckBody
): Promise<ServiceResult<SerializedVerification>> {
  if (body.status === 'waived')
    return {
      data: null,
      error: getError('projects/waiver-authorization-required'),
    }
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  let execution: ExecutionRow | null = null
  if (body.executionId !== null && body.executionId !== undefined) {
    execution = await repository.retrieveExecution(tenantId, body.executionId)
    if (!execution || execution.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
  }
  const stepError = await resolveScopedStep(tenantId, run.data.id, body.stepId)
  if (stepError !== null) return { data: null, error: stepError }
  const briefError = await validateBriefForCheck(
    tenantId,
    run.data.id,
    body.briefId,
    execution
  )
  if (briefError !== null) return { data: null, error: briefError }
  if (body.subject) {
    const subject = await repository.retrieveKnowledgeSubject(
      tenantId,
      run.data.projectId,
      body.subject.type,
      body.subject.id
    )
    if (!subject)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'subject',
          description: 'The statement or example is not in this Project.',
        }),
      }
  }
  // P9: runtime telemetry can inform display state but never satisfies
  // a semantic verification gate.
  const provenance = assertSemanticGateProvenance(body.evidenceProvenance)
  if (!provenance.ok)
    return {
      data: null,
      error: getError('projects/verification-provenance-invalid'),
    }
  const timestamp = now()
  const status = body.status ?? 'pending'
  const marksVerified = status === 'passed' || status === 'failed'
  const row = await repository.createCheck({
    id: generateId('verification'),
    tenantId,
    runId: run.data.id,
    stepId: body.stepId ?? null,
    briefId: body.briefId ?? null,
    executionId: body.executionId ?? null,
    ...(body.subject
      ? { subjectType: body.subject.type, subjectId: body.subject.id }
      : {}),
    name: body.name,
    kind: body.kind,
    level: body.level ?? 'worker',
    command: body.command ?? '',
    status,
    summary: body.summary ?? '',
    testCount: body.testCount ?? null,
    failureCount: body.failureCount ?? null,
    durationMs: body.durationMs ?? null,
    externalUrl: body.externalUrl ?? null,
    verifiedAt:
      body.verifiedAt !== undefined
        ? nullableToDbUnixSeconds(body.verifiedAt)
        : marksVerified
          ? timestamp
          : null,
    evidenceProvenance: body.evidenceProvenance ?? null,
    fingerprint: body.fingerprint ?? null,
    machineId: body.machineId ?? null,
    exitCode: body.exitCode ?? null,
    startedAt: nullableToDbUnixSeconds(body.startedAt),
    finishedAt: nullableToDbUnixSeconds(body.finishedAt),
    toolchain: body.toolchain ?? null,
    outputDigest: body.outputDigest ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  if (!row) return { data: null, error: getError('projects/run-immutable') }
  await emitDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: run.data.id,
    subjectType: 'verification',
    subjectId: row.id,
    stepId: row.stepId,
    briefId: row.briefId,
    executionId: row.executionId,
    eventType: 'verification.created',
    ...resolveEventActor({ executionId: body.executionId }),
    metadata: { kind: row.kind, level: row.level },
  })
  return { data: serializeVerification(row), error: null }
}

export async function retrieveCheck(
  organizationId: string,
  checkId: string,
  query?: ListChecksQuery
): Promise<ServiceResult<SerializedVerification>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveCheck(tenantId, checkId)
  if (!row)
    return {
      data: null,
      error: getError('projects/verification-not-found'),
    }
  const fingerprint = query?.fingerprint
  if (fingerprint === undefined)
    return { data: serializeVerification(row), error: null }
  // A Verification on another subject, such as a Repository standards check,
  // has no Run to read the Project's reuse setting from.
  const run = row.runId === null ? null : await resolveRun(tenantId, row.runId)
  const verificationReuse =
    run !== null && run.error === null
      ? await resolveVerificationReuse(run.data.projectId)
      : 'allowed'
  return {
    data: serializeCheckWithFreshness(row, fingerprint, verificationReuse),
    error: null,
  }
}

export async function updateCheck(
  organizationId: string,
  checkId: string,
  body: UpdateCheckBody
): Promise<ServiceResult<SerializedVerification>> {
  if (body.status === 'waived')
    return {
      data: null,
      error: getError('projects/waiver-authorization-required'),
    }
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveCheck(tenantId, checkId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/verification-not-found'),
    }
  // Only a Run's own Verification can be updated here.
  if (existing.runId === null)
    return { data: null, error: getError('projects/run-not-found') }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  if (body.executionId !== null && body.executionId !== undefined) {
    const execution = await repository.retrieveExecution(
      tenantId,
      body.executionId
    )
    if (!execution || execution.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
  }
  const provenance = assertSemanticGateProvenance(body.evidenceProvenance)
  if (!provenance.ok)
    return {
      data: null,
      error: getError('projects/verification-provenance-invalid'),
    }
  // GitHub evidence is owned by the provider sync. This API can neither move
  // its status nor relabel it as 876 proof.
  if (
    isExternalProvenance(existing.evidenceProvenance) &&
    ((body.status !== undefined && body.status !== existing.status) ||
      (body.evidenceProvenance !== undefined &&
        body.evidenceProvenance !== existing.evidenceProvenance))
  )
    return {
      data: null,
      error: getError('projects/verification-provenance-invalid'),
    }
  const marksVerified = body.status === 'passed' || body.status === 'failed'
  const row = await repository.updateCheck(tenantId, existing.id, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.summary !== undefined ? { summary: body.summary } : {}),
    ...(body.command !== undefined ? { command: body.command } : {}),
    ...(body.testCount !== undefined ? { testCount: body.testCount } : {}),
    ...(body.failureCount !== undefined
      ? { failureCount: body.failureCount }
      : {}),
    ...(body.durationMs !== undefined ? { durationMs: body.durationMs } : {}),
    ...(body.externalUrl !== undefined
      ? { externalUrl: body.externalUrl }
      : {}),
    ...(body.verifiedAt !== undefined
      ? { verifiedAt: nullableToDbUnixSeconds(body.verifiedAt) }
      : marksVerified && existing.verifiedAt === null
        ? { verifiedAt: now() }
        : {}),
    ...(body.evidenceProvenance !== undefined
      ? { evidenceProvenance: body.evidenceProvenance }
      : {}),
    ...(body.fingerprint !== undefined
      ? { fingerprint: body.fingerprint }
      : {}),
    ...(body.machineId !== undefined ? { machineId: body.machineId } : {}),
    ...(body.exitCode !== undefined ? { exitCode: body.exitCode } : {}),
    ...(body.startedAt !== undefined
      ? { startedAt: nullableToDbUnixSeconds(body.startedAt) }
      : {}),
    ...(body.finishedAt !== undefined
      ? { finishedAt: nullableToDbUnixSeconds(body.finishedAt) }
      : {}),
    ...(body.toolchain !== undefined ? { toolchain: body.toolchain } : {}),
    ...(body.outputDigest !== undefined
      ? { outputDigest: body.outputDigest }
      : {}),
    updatedAt: now(),
  })
  if (!row) return { data: null, error: getError('projects/run-immutable') }
  const checkEvent =
    body.status === 'passed' ||
    body.status === 'failed' ||
    body.status === 'skipped'
      ? (`verification.${body.status}` as const)
      : null
  if (checkEvent && body.status !== existing.status)
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'verification',
      subjectId: row.id,
      stepId: row.stepId,
      briefId: row.briefId,
      executionId: row.executionId,
      eventType: checkEvent,
      ...resolveEventActor({ executionId: body.executionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })
  return { data: serializeVerification(row), error: null }
}

type BriefAttemptRequest = JoinBriefAttemptBody & {
  allowOpenDecisions?: boolean
  /** What the request proves about the person of a new attempt. */
  proof?: PersonProof
  /** Whether the caller may put a new attempt under this session. */
  askParent?: (sessionId: string) => Promise<SessionAnswer>
  /** Whether the caller may change the session that it names as its own. */
  askSession?: (sessionId: string) => Promise<SessionAnswer>
  /** The caller writes to that session after the attempt is placed. */
  writesSession?: boolean
}

/** Places the attempt, and asks for the rights once more when a session's owner changed meanwhile. */
export async function joinBriefAttempt(
  organizationId: string,
  briefId: string,
  body: BriefAttemptRequest
): ReturnType<typeof placeBriefAttempt> {
  return withParentRights(() =>
    placeBriefAttempt(organizationId, briefId, body)
  )
}

async function placeBriefAttempt(
  organizationId: string,
  briefId: string,
  body: BriefAttemptRequest
): Promise<
  ServiceResult<{
    execution: SerializedExecution
    brief: SerializedBrief
    attempt: number
    created: boolean
  }>
> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const storedBrief = await repository.retrieveBrief(tenantId, briefId)
  if (!storedBrief)
    return { data: null, error: getError('projects/brief-not-found') }

  let caller: ExecutionRow | null = null
  if (body.sessionId) {
    caller = await repository.retrieveExecution(tenantId, body.sessionId)
    if (!caller)
      return { data: null, error: getError('projects/execution-not-found') }
  } else if (body.nativeRef) {
    caller = await repository.findOpenExecutionByNativeRef(
      tenantId,
      body.nativeRef
    )
  }

  // A session that is on this Brief already stays as it is, unless more is
  // written to it. Every other one is attached, moved or refused.
  let confirmCaller: SessionGrant['confirm'] | undefined
  if (
    caller &&
    (caller.briefId !== storedBrief.id || body.correction || body.writesSession)
  ) {
    const answer = await body.askSession?.(caller.id)
    if (answer?.error) return { data: null, error: answer.error }
    confirmCaller = answer?.confirm
  }

  if (
    body.requireBriefRun &&
    caller &&
    storedBrief.runId !== null &&
    caller.runId !== storedBrief.runId
  ) {
    return {
      data: null,
      error: mapBriefPlacementTxError(
        new BriefAttemptRunConflictError(
          storedBrief.key,
          caller.runId,
          storedBrief.runId
        )
      )!,
    }
  }

  // Rule 3: caller already on this Brief -> return it without moving the Brief.
  if (caller && caller.briefId === storedBrief.id) {
    if (body.correction) {
      const bound = await bindExecutionToCorrection(
        organizationId,
        { executionId: caller.id },
        { executionId: caller.id, correctionTaskId: body.correction }
      )
      if (bound.error !== null) return { data: null, error: bound.error }
      caller = { ...caller, taskId: body.correction }
    }
    const callerId = caller.id
    const attempts = await repository.listBriefExecutions(
      tenantId,
      storedBrief.id
    )
    const attempt = Math.max(
      1,
      attempts.findIndex((item) => item.id === callerId) + 1
    )
    return {
      data: {
        execution: serializeExecution(caller),
        brief: serializeBrief(storedBrief),
        attempt,
        created: false,
      },
      error: null,
    }
  }

  // Rule 5: caller on a different Brief -> projects/brief-attempt-conflict.
  if (caller && caller.briefId !== null && caller.briefId !== storedBrief.id) {
    const currentBrief = await repository.retrieveBrief(
      tenantId,
      caller.briefId
    )
    return {
      data: null,
      error: getError('projects/brief-attempt-conflict', {
        params: {
          executionId: caller.id,
          currentBriefKey: currentBrief?.key ?? caller.briefId,
          briefKey: storedBrief.key,
        },
      }),
    }
  }

  // A finished session cannot resume onto a Brief. Explicit delivery attempts
  // still support superseding a root as part of a transition to planned work.
  if (
    caller &&
    caller.briefId === null &&
    (caller.parentExecutionId !== null || body.requireBriefRun) &&
    (caller.finishedAt !== null || isTerminalExecutionStatus(caller.status))
  ) {
    return {
      data: null,
      error: getError('projects/delegation-execution-terminal'),
    }
  }

  if (isBriefClosedForAttempts(storedBrief)) {
    return {
      data: null,
      error: getError('projects/brief-closed', {
        params: { briefKey: storedBrief.key, status: storedBrief.status },
      }),
    }
  }

  // A phase Brief moves to the caller's Run inside the attempt transaction so a
  // retry in a new Run stays an attempt on the same Brief. A run-only Brief
  // stays in its own Run so Rule 4 can supersede an unattached root session.
  const canPlacePhaseBrief =
    storedBrief.phaseId && (!body.requireBriefRun || storedBrief.runId === null)
  const attemptRunId = canPlacePhaseBrief
    ? (caller?.runId ?? storedBrief.runId)
    : storedBrief.runId
  if (!attemptRunId)
    return { data: null, error: getError('projects/brief-run-required') }
  const run = await resolveRun(tenantId, attemptRunId)
  if (run.error !== null) return run

  if (
    body.requireBriefRun &&
    storedBrief.runId === null &&
    storedBrief.phaseId
  ) {
    const phase = await repository.retrievePlanPhase(
      tenantId,
      storedBrief.phaseId
    )
    if (!phase || phase.planId !== run.data.planId)
      return {
        data: null,
        error: getError('projects/brief-run-required'),
      }
  }

  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }

  const placementError = await validateBriefPlacement(
    tenantId,
    storedBrief,
    run.data,
    { excludeExecutionId: caller?.id }
  )
  if (placementError !== null) return { data: null, error: placementError }

  const targetStepId =
    storedBrief.runId === run.data.id ? storedBrief.stepId : null

  if (body.allowOpenDecisions !== true) {
    const blockers = await findOpenDecisionBlockersForBrief(tenantId, {
      id: storedBrief.id,
      runId: run.data.id,
      phaseId: storedBrief.phaseId ?? null,
      stepId: targetStepId,
    })
    if (blockers.length > 0) {
      return {
        data: null,
        error: getError('projects/brief-blocked-by-decision', {
          params: {
            briefKey: storedBrief.key,
            decisions: formatOpenDecisionBlockerList(blockers),
          },
          details: {
            briefId: storedBrief.id,
            briefKey: storedBrief.key,
            blockers,
          },
        }),
      }
    }
  }

  const priorAttempts = await repository.listBriefExecutions(
    tenantId,
    storedBrief.id
  )
  let continuationOfExecutionId: string | null = null
  if (body.continuationOfExecutionId !== undefined) {
    if (body.continuationOfExecutionId !== null) {
      const prior = await repository.retrieveExecution(
        tenantId,
        body.continuationOfExecutionId
      )
      if (!prior)
        return { data: null, error: getError('projects/execution-not-found') }
      continuationOfExecutionId = prior.id
    }
  } else {
    continuationOfExecutionId = resolveLatestBriefAttemptId(
      priorAttempts,
      caller?.id
    )
  }

  const timestamp = now()
  const nextBriefStatus =
    storedBrief.status === 'draft' ? 'ready' : storedBrief.status
  const briefStatusUpdate = {
    status: nextBriefStatus,
    issuedAt:
      storedBrief.issuedAt !== null ? BigInt(storedBrief.issuedAt) : timestamp,
  }

  const issueId =
    (await resolveBriefIssueId(tenantId, storedBrief, run.data)) ??
    run.data.issueId

  // The Issue claim shares the transaction that attaches or creates the
  // attempt, so a refused claim leaves no half-placed Brief or worker.
  const claimForBrief = (
    tx: Prisma.TransactionClient,
    executionId: string,
    parentExecutionId: string | null = caller?.parentExecutionId ?? null,
    harnessKey: string | null = body.identity?.harness ??
      caller?.harnessKey ??
      null
  ) =>
    claimIssue(tx, {
      organizationId,
      tenantId,
      projectId: run.data.projectId,
      issueId,
      runId: run.data.id,
      executionId,
      parentExecutionId,
      harnessKey,
      accountLabel: body.accountLabel ?? null,
      machineId: body.machineId ?? null,
      scopePaths: storedBrief.scopePaths ?? [],
      repository: body.repository ?? null,
      branch: body.branch ?? null,
      join: body.join ?? false,
      timestamp,
    })

  // Rule 2: attach an open unbound child. Strict resumes also keep an open
  // unbound root on the same Execution when it already belongs to this Run.
  if (
    caller &&
    caller.briefId === null &&
    (caller.parentExecutionId !== null || body.requireBriefRun) &&
    caller.finishedAt === null &&
    !isTerminalExecutionStatus(caller.status)
  ) {
    const role = body.identity?.role
      ? (normalizeExecutionRole(body.identity.role) ??
        roleForBriefKind(storedBrief.kind))
      : caller.role || roleForBriefKind(storedBrief.kind)
    let updatedCaller: ExecutionRow | null
    try {
      updatedCaller = await repository.attachChildExecutionToBrief({
        tenantId,
        id: caller.id,
        briefId: storedBrief.id,
        runId: run.data.id,
        assignedIssueId: issueId,
        stepId: targetStepId ?? caller.stepId,
        continuationOfExecutionId,
        continuationNote:
          body.continuationNote !== undefined
            ? redactSecretsIn(body.continuationNote)
            : (caller.continuationNote ?? null),
        sessionTitle: caller.sessionTitle ?? storedBrief.title,
        ...(body.nativeRef !== undefined ? { nativeRef: body.nativeRef } : {}),
        ...(body.identity?.harness !== undefined
          ? { harnessKey: body.identity.harness }
          : {}),
        ...(body.identity?.harnessVersion !== undefined
          ? { harnessVersion: body.identity.harnessVersion }
          : {}),
        ...(body.identity?.model !== undefined
          ? { rawModelIdentifier: body.identity.model }
          : {}),
        ...(body.identity?.reasoningEffort !== undefined
          ? { rawReasoningEffort: body.identity.reasoningEffort }
          : {}),
        role,
        briefStatusUpdate,
        ...(body.requireBriefRun ? { requireBriefRun: true } : {}),
        updatedAt: timestamp,
        afterAttach: async (tx) => {
          // Before the claim, which names an owner of its own.
          await confirmCaller?.(tx, tenantId)
          await claimForBrief(tx, caller!.id)
        },
      })
    } catch (error) {
      const claimRefused = claimRefusal(error)
      if (claimRefused) return { data: null, error: claimRefused }
      const placementTxError = mapBriefPlacementTxError(error)
      if (placementTxError !== null)
        return { data: null, error: placementTxError }
      throw error
    }
    if (!updatedCaller)
      return { data: null, error: getError('projects/run-immutable') }
    let finalCaller = updatedCaller
    if (body.correction) {
      const bound = await bindExecutionToCorrection(
        organizationId,
        { executionId: updatedCaller.id },
        { executionId: updatedCaller.id, correctionTaskId: body.correction }
      )
      if (bound.error !== null) return { data: null, error: bound.error }
      finalCaller = { ...updatedCaller, taskId: body.correction }
    }
    await cascadeBriefExecutionBoundSafely(
      tenantId,
      run.data.id,
      finalCaller.id
    )
    const updatedBrief =
      (await repository.retrieveBrief(tenantId, storedBrief.id)) ?? storedBrief
    const allAttempts = await repository.listBriefExecutions(
      tenantId,
      storedBrief.id
    )
    const attempt = Math.max(
      1,
      allAttempts.findIndex((item) => item.id === finalCaller.id) + 1
    )
    return {
      data: {
        execution: serializeExecution(finalCaller),
        brief: serializeBrief(updatedBrief),
        attempt,
        created: false,
      },
      error: null,
    }
  }

  // Rules 1 & 4: resolve parent and create a new attempt execution atomically with Brief placement.
  let parentExecutionId: string | null = null
  let confirmParent: SessionGrant['confirm'] | undefined
  if (body.parent) {
    if ('sessionId' in body.parent) {
      const parentExec = await repository.retrieveExecution(
        tenantId,
        body.parent.sessionId
      )
      if (!parentExec)
        return {
          data: null,
          error: getError('projects/execution-parent-not-found'),
        }
      parentExecutionId = parentExec.id
    } else {
      const openParent = await repository.findOpenExecutionByNativeRef(
        tenantId,
        body.parent.nativeRef
      )
      if (openParent) {
        parentExecutionId = openParent.id
      } else {
        const refHarness = harnessCatalogKey(
          body.parent.nativeRef.slice(0, body.parent.nativeRef.indexOf(':'))
        )
        const { start: startAgentSession } =
          await import('../agent-sessions/agent-session.service.js')
        const parentSessionResult = await startAgentSession(
          organizationId,
          {
            title: 'Agent session',
            projectId: run.data.projectId,
            nativeRef: body.parent.nativeRef,
            identity: { harness: refHarness, source: 'observed' },
          },
          undefined,
          undefined,
          undefined,
          undefined,
          body.proof
        )
        if (parentSessionResult.error)
          return { data: null, error: parentSessionResult.error }
        parentExecutionId = parentSessionResult.data.session.id
      }
    }
    const answer = await body.askParent?.(parentExecutionId)
    if (answer?.error) return { data: null, error: answer.error }
    confirmParent = answer?.confirm
  } else if (storedBrief.authorExecutionId) {
    parentExecutionId = storedBrief.authorExecutionId
  }

  const executionId = generateId('execution')
  const ancestry = await resolveDelegationDepth(
    tenantId,
    run.data.id,
    executionId,
    parentExecutionId
  )
  if ('error' in ancestry) return { data: null, error: ancestry.error }
  if (ancestry.depth > (run.data.delegationMaxDepth ?? 2))
    return { data: null, error: getError('projects/execution-max-depth') }

  // Rule 4: caller is a root with its own Issue/Run -> move nativeRef to the new attempt and end the root inside the same transaction.
  const movedNativeRef = body.nativeRef ?? caller?.nativeRef ?? null
  const supersedeRoot =
    caller && caller.briefId === null && caller.parentExecutionId === null
      ? (() => {
          const supersedeSummary = `Continued as attempt ${executionId} on Brief ${storedBrief.key}`
          return {
            id: caller.id,
            summary: supersedeSummary,
            terminationReason: formatEndReason('canceled', supersedeSummary),
            timestamp,
          }
        })()
      : undefined

  const role = body.identity?.role
    ? (normalizeExecutionRole(body.identity.role) ??
      roleForBriefKind(storedBrief.kind))
    : roleForBriefKind(storedBrief.kind)
  const inferredHarness =
    body.identity?.harness ??
    caller?.harnessKey ??
    (movedNativeRef
      ? movedNativeRef.slice(0, movedNativeRef.indexOf(':')).toLowerCase()
      : null)

  const briefSnapshot = parseBriefSnapshot(storedBrief.snapshot)
  // An attempt that replaces its caller is the same chat, so it keeps whose it
  // was when neither the request nor a parent names a person.
  const proof = body.proof ?? NO_PERSON_PROOF
  const personUserId =
    (await personOfNewSession({
      ...proof,
      // A person stored for this chat comes before one merely stated now.
      statedUserId: caller?.personUserId ? null : proof.statedUserId,
      hasParent: Boolean(parentExecutionId),
      parentPersonUserId: await personOfExecution(tenantId, parentExecutionId),
    })) ??
    caller?.personUserId ??
    null
  let createdRow: ExecutionRow | null
  try {
    createdRow = await repository.createExecution({
      id: executionId,
      tenantId,
      runId: run.data.id,
      personUserId,
      assignedIssueId: issueId,
      stepId: targetStepId,
      briefId: storedBrief.id,
      briefSnapshot: briefSnapshot ? snapshotJson(briefSnapshot) : null,
      parentExecutionId,
      delegationDepth: ancestry.depth,
      harnessSessionId: caller?.harnessSessionId ?? null,
      nativeRef: movedNativeRef,
      ...(movedNativeRef ? { reuseNativeBriefAttempt: true } : {}),
      continuationOfExecutionId,
      continuationNote: redactSecretsIn(body.continuationNote ?? null),
      sourceRef: null,
      sessionTitle: storedBrief.title,
      sessionStage: 'implementing',
      lastServerActivityAt: timestamp,
      role,
      harnessKey: inferredHarness,
      harnessVersion:
        body.identity?.harnessVersion ?? caller?.harnessVersion ?? null,
      routeKey: caller?.routeKey ?? null,
      modelKey: caller?.modelKey ?? null,
      rawModelIdentifier:
        body.identity?.model ?? caller?.rawModelIdentifier ?? null,
      reasoningEffort: caller?.reasoningEffort ?? null,
      rawReasoningEffort:
        body.identity?.reasoningEffort ?? caller?.rawReasoningEffort ?? null,
      status: 'running',
      startedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
      placeBrief: {
        briefId: storedBrief.id,
        updatedAt: timestamp,
        requireOpen: true,
        ...(body.requireBriefRun ? { requireBriefRun: true } : {}),
        excludeExecutionId: caller?.id,
        briefStatusUpdate,
        ...(supersedeRoot ? { supersedeRoot } : {}),
      },
      beforeCreate: async (tx) => {
        await confirmParent?.(tx, tenantId)
        await confirmCaller?.(tx, tenantId)
      },
      afterCreate: async (tx) => {
        await claimForBrief(tx, executionId, parentExecutionId, inferredHarness)
      },
      event: {
        id: generateId('deliveryEvent'),
        eventType: 'execution.created',
        actorType: 'system',
        metadata: {
          role,
          ...(parentExecutionId
            ? { parentExecutionId, delegationDepth: ancestry.depth }
            : {}),
        },
        occurredAt: timestamp,
      },
    })
  } catch (error) {
    const claimRefused = claimRefusal(error)
    if (claimRefused) return { data: null, error: claimRefused }
    const placementTxError = mapBriefPlacementTxError(error)
    if (placementTxError !== null)
      return { data: null, error: placementTxError }
    throw error
  }
  if (!createdRow)
    return { data: null, error: getError('projects/run-immutable') }

  let executionRow = createdRow
  const created = !movedNativeRef || createdRow.id === executionId
  if (created) {
    // A Brief without a snapshot still records the guidance it delivered. If
    // the update fails the Execution keeps the Brief's copy: it must not be
    // lost, and a retry would create a second one.
    try {
      const delivered = await deliveredGuidance(organizationId, createdRow.id)
      executionRow = await repository.updateExecutionSnapshot(
        tenantId,
        createdRow.id,
        snapshotJson({
          takenAt: briefSnapshot?.takenAt ?? Number(timestamp),
          preferences: briefSnapshot?.preferences ?? [],
          decisions: briefSnapshot?.decisions ?? [],
          guidance: mergeSnapshotGuidance(
            briefSnapshot?.guidance ?? [],
            delivered
          ),
        })
      )
    } catch (error) {
      log.warn(
        { err: error, executionId: createdRow.id },
        'delivered guidance could not be recorded on the Execution'
      )
    }
  }

  if (body.correction) {
    const bound = await bindExecutionToCorrection(
      organizationId,
      { executionId: executionRow.id },
      { executionId: executionRow.id, correctionTaskId: body.correction }
    )
    if (bound.error !== null) return { data: null, error: bound.error }
    executionRow = { ...executionRow, taskId: body.correction }
  }

  if (created)
    await cascadeBriefExecutionBoundSafely(tenantId, run.data.id, createdRow.id)
  const updatedBrief =
    (await repository.retrieveBrief(tenantId, storedBrief.id)) ?? storedBrief
  const allAttempts = await repository.listBriefExecutions(
    tenantId,
    storedBrief.id
  )
  const attempt = Math.max(
    1,
    allAttempts.findIndex((item) => item.id === createdRow.id) + 1
  )
  return {
    data: {
      execution: serializeExecution(executionRow),
      brief: serializeBrief(updatedBrief),
      attempt,
      created,
    },
    error: null,
  }
}

/** A new runtime configuration that keeps the agent type stored at launch. */
function keepAgentType<T>(next: T, previous: unknown): T {
  const agentType = (previous as { agentType?: unknown } | null)?.agentType
  if (!agentType || !next || typeof next !== 'object') return next
  return { ...next, agentType } as T
}
