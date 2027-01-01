import { getError } from '../../http/errors.js'
import { parseProjectDecisionNumber } from '@876/projects/decision-mentions'
import { resolveProject } from '../projects/index.js'
import { briefCapabilities } from './delivery.brief-policy.js'
import {
  BriefParentChangedError,
  BriefStructureLockedError,
} from './delivery.delegation-errors.js'
import { checkPlanningCompleteness } from '../plans/plans.service.js'
import { findPlanByKey } from '../plans/index.js'
import { generateId } from '../../platform/ids.js'
import { validateRecordWriting } from '../../platform/record-writing.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { emitDeliveryEvent, resolveEventActor } from './delivery.event-write.js'
import { snapshotJson, takeBriefSnapshot } from './delivery.brief-snapshot.js'
import { produceBriefChangedNotices } from './delivery.notice-service.js'
import { reconcileAgentNotifications } from './delivery.agent-notifications.js'
import * as repository from './delivery.repository.js'
import {
  syncDecisionMentions,
  markDecisionDocsStale,
  withDecisionPhases,
} from './delivery.decision-references.js'
import {
  assertDecisionApprovalAllowed,
  NOT_A_PERSON,
  type DecisionCaller,
} from './delivery.decision-approval.js'
import { resolveDecisionScope } from './delivery.decision-scope.js'
import {
  buildScopeOverlapWarnings,
  collectBriefFamilyIds,
  isActiveBrief,
  type ScopeOverlapWarning,
} from './delivery.scope-overlap.js'
import {
  serializeNote,
  type SerializedPhaseNote,
} from '../plans/plan-phases.service.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  validateExecution,
  type ServiceResult,
} from './delivery.service.js'
import type {
  CreateBriefBody,
  CreateBriefNoteBody,
  CreateDecisionBody,
  CreateDependencyBody,
  CreateStepBody,
  UpdateBriefBody,
  UpdateDecisionBody,
  UpdateStepBody,
} from './delivery.schemas.js'
import {
  serializeBrief,
  serializeBriefRevision,
  serializeDecision,
  serializeExecution,
  serializeRunDependency,
  serializeRunStep,
  type BriefRow,
  type RunDependencyRow,
  type SerializedBrief,
  type SerializedBriefRevision,
  type SerializedDecision,
  type SerializedExecution,
  type SerializedRunDependency,
  type SerializedRunStep,
} from './delivery.serializers.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export type BriefWithWarnings = SerializedBrief & {
  warnings: ScopeOverlapWarning[]
  writingWarnings?: string[]
  missingSections?: string[]
}

function validateBriefWriting(
  body: Pick<UpdateBriefBody, 'title' | 'bodyMarkdown' | 'objective'>
) {
  return validateRecordWriting('brief', {
    title: body.title,
    description: body.bodyMarkdown,
    summary: body.objective,
  })
}

/**
 * Advisory scope-overlap warnings against other active briefs in the project,
 * excluding the brief's own family (itself, its ancestors and every
 * descendant of them, so siblings and grandchildren too). Never throws.
 */
async function computeOverlapWarnings(
  tenantId: string,
  projectId: string,
  brief: {
    id: string
    parentBriefId?: string | null
    status: string
    closedAt: bigint | number | null
    scopePaths: readonly string[]
    forbiddenPaths: readonly string[]
  }
): Promise<ScopeOverlapWarning[]> {
  if (
    brief.scopePaths.length === 0 ||
    (brief.status !== 'draft' && !isActiveBrief(brief))
  )
    return []
  try {
    const [candidates, edges] = await Promise.all([
      repository.listActiveProjectBriefs(tenantId, projectId),
      repository.listProjectBriefParentEdges(tenantId, projectId),
    ])
    const seeds = [brief.id, ...(brief.parentBriefId ? [brief.parentBriefId] : [])]
    const family = collectBriefFamilyIds(
      [
        ...edges,
        // The brief may not be saved with this parent yet.
        { id: brief.id, parentBriefId: brief.parentBriefId ?? null },
      ],
      seeds
    )
    return buildScopeOverlapWarnings(
      brief,
      candidates
        .filter((other) => !family.has(other.id) && isActiveBrief(other))
        .map((other) => ({
          id: other.id,
          key: other.key,
          title: other.title,
          phaseNumber: other.phase?.number ?? null,
          scopePaths: other.scopePaths,
          forbiddenPaths: other.forbiddenPaths,
        }))
    )
  } catch {
    return []
  }
}

async function resolveEnabledRun(tenantId: string, runId: string) {
  return resolveRun(tenantId, runId)
}

async function resolveNode(
  tenantId: string,
  run: { id: string; planId?: string | null },
  type: string,
  id: string
): Promise<boolean> {
  if (type === 'step') {
    const step = await repository.retrieveStep(tenantId, id)
    return step !== null && step.runId === run.id
  }
  const brief = await repository.retrieveBrief(tenantId, id)
  if (!brief) return false
  if (brief.runId === run.id) return true
  if (await repository.hasBriefAttemptInRun(tenantId, brief.id, run.id))
    return true
  // A phase Brief belongs to the Plan across Runs (D06 / S2): a Run on that
  // Plan may depend on another phase's Brief even after that Brief moved to a
  // retry Run or before it has been placed in any Run.
  if (brief.phaseId && run.planId) {
    const phase = await repository.retrievePlanPhase(tenantId, brief.phaseId)
    if (phase && phase.planId === run.planId) return true
  }
  return false
}

function nodeKey(type: string, id: string): string {
  return `${type}:${id}`
}

export function wouldCreateCycle(
  edges: ReadonlyArray<{
    fromType: string
    fromId: string
    toType: string
    toId: string
  }>,
  fromType: string,
  fromId: string,
  toType: string,
  toId: string
): boolean {
  if (fromType === toType && fromId === toId) return true
  const adjacency = new Map<string, string[]>()
  for (const edge of edges) {
    const from = nodeKey(edge.fromType, edge.fromId)
    const to = nodeKey(edge.toType, edge.toId)
    const list = adjacency.get(from) ?? []
    list.push(to)
    adjacency.set(from, list)
  }
  const start = nodeKey(toType, toId)
  const target = nodeKey(fromType, fromId)
  const visited = new Set<string>()
  const stack = [start]
  while (stack.length > 0) {
    const current = stack.pop() as string
    if (current === target) return true
    if (visited.has(current)) continue
    visited.add(current)
    for (const next of adjacency.get(current) ?? []) stack.push(next)
  }
  return false
}

export async function listSteps(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedRunStep[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listStepsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeRunStep), error: null }
}

export async function createStep(
  organizationId: string,
  runId: string,
  body: CreateStepBody
): Promise<ServiceResult<SerializedRunStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateExecution(
    tenantId,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const timestamp = now()
  const existing = await repository.listStepsByRun(tenantId, run.data.id)
  if (body.sourceRef) {
    const bySourceRef = await repository.retrieveStepBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (bySourceRef) {
      if (bySourceRef.runId !== run.data.id)
        return {
          data: null,
          error: getError('projects/step-source-conflict'),
        }
      return { data: serializeRunStep(bySourceRef), error: null }
    }
  }
  const row = await repository.createStep({
    id: generateId('runStep'),
    tenantId,
    runId: run.data.id,
    key: body.key,
    title: body.title,
    descriptionMarkdown: body.descriptionMarkdown ?? '',
    status: body.status ?? 'planned',
    kind: body.kind ?? null,
    objectiveMarkdown: body.objectiveMarkdown ?? null,
    completionCriteria: body.completionCriteria ?? null,
    sourceRef: body.sourceRef ?? null,
    position: body.position ?? existing.length,
    startedAt: nullableToDbUnixSeconds(body.startedAt),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  if (row === null)
    return { data: null, error: getError('projects/run-immutable') }
  await emitDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: run.data.id,
    subjectType: 'step',
    subjectId: row.id,
    stepId: row.id,
    eventType: 'step.created',
    ...resolveEventActor({ executionId: body.executionId }),
  })
  return { data: serializeRunStep(row), error: null }
}

export async function retrieveStep(
  organizationId: string,
  stepId: string
): Promise<ServiceResult<SerializedRunStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveStep(tenantId, stepId)
  if (!row)
    return {
      data: null,
      error: getError('projects/run-step-not-found'),
    }
  return { data: serializeRunStep(row), error: null }
}

export async function updateStep(
  organizationId: string,
  stepId: string,
  body: UpdateStepBody
): Promise<ServiceResult<SerializedRunStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveStep(tenantId, stepId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/run-step-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateExecution(
    tenantId,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const row = await repository.updateStep(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.descriptionMarkdown !== undefined
      ? { descriptionMarkdown: body.descriptionMarkdown }
      : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(body.objectiveMarkdown !== undefined
      ? { objectiveMarkdown: body.objectiveMarkdown }
      : {}),
    ...(body.completionCriteria !== undefined
      ? { completionCriteria: body.completionCriteria }
      : {}),
    ...(body.sourceRef !== undefined ? { sourceRef: body.sourceRef } : {}),
    ...(body.position !== undefined ? { position: body.position } : {}),
    ...(body.startedAt !== undefined
      ? { startedAt: nullableToDbUnixSeconds(body.startedAt) }
      : {}),
    ...(body.finishedAt !== undefined
      ? { finishedAt: nullableToDbUnixSeconds(body.finishedAt) }
      : body.status === 'completed' || body.status === 'canceled'
        ? { finishedAt: now() }
        : body.status === 'running'
          ? { finishedAt: null }
          : {}),
    ...(body.startedAt === undefined &&
    body.status === 'running' &&
    existing.startedAt === null
      ? { startedAt: now() }
      : {}),
    updatedAt: now(),
  })
  if (row === null)
    return { data: null, error: getError('projects/run-immutable') }
  if (body.status !== undefined && body.status !== existing.status)
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'step',
      subjectId: row.id,
      stepId: row.id,
      eventType: 'step.status-changed',
      ...resolveEventActor({ executionId: body.executionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })
  return { data: serializeRunStep(row), error: null }
}

export async function deleteStep(
  organizationId: string,
  stepId: string
): Promise<
  ServiceResult<{
    object: 'projects.run-step'
    id: string
    deleted: true
  }>
> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveStep(tenantId, stepId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/run-step-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  if ((await repository.deleteStep(existing.id)) === false)
    return { data: null, error: getError('projects/run-immutable') }
  return {
    data: {
      object: 'projects.run-step',
      id: stepId,
      deleted: true,
    },
    error: null,
  }
}

/**
 * The Briefs an import compares a folder with: those of the phases, whichever
 * Run holds them now, and those of the Run (which win on a shared key).
 */
export async function listBriefsForImport(
  organizationId: string,
  runId: string | null,
  phaseIds: readonly string[]
): Promise<ServiceResult<SerializedBrief[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const byId = new Map<string, Awaited<ReturnType<typeof repository.listBriefsByRun>>[number]>()
  for (const phaseId of phaseIds)
    for (const row of await repository.listBriefsByPhase(tenantId, phaseId))
      byId.set(row.id, row)
  if (runId) {
    const run = await resolveEnabledRun(tenantId, runId)
    if (run.error !== null) return run
    for (const row of await repository.listBriefsByRun(tenantId, run.data.id))
      byId.set(row.id, row)
  }
  return { data: [...byId.values()].map(serializeBrief), error: null }
}

export async function listBriefs(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedBrief[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listBriefsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeBrief), error: null }
}

async function resolveBriefStep(
  tenantId: string,
  runId: string,
  stepId: string | null | undefined
): Promise<ServiceResult<{ id: string } | null>> {
  if (stepId === null || stepId === undefined)
    return { data: null, error: null }
  const step = await repository.retrieveStep(tenantId, stepId)
  if (!step || step.runId !== runId)
    return {
      data: null,
      error: getError('projects/run-step-not-found'),
    }
  return { data: { id: step.id }, error: null }
}

export async function assertBriefParent(
  tenantId: string,
  runId: string | null,
  briefId: string | null,
  parentBriefId: string,
  phaseId?: string | null
) {
  if (briefId !== null && parentBriefId === briefId) {
    return getError('projects/brief-parent-invalid')
  }
  const parent = await repository.retrieveBrief(tenantId, parentBriefId)
  if (!parent) {
    return getError('projects/brief-parent-invalid')
  }
  // A phase's Briefs belong to the phase across Runs (D06), so a child Brief
  // may reference its phase's parent regardless of which Run holds each row.
  const samePhase = Boolean(phaseId && parent.phaseId === phaseId)
  if (!samePhase) {
    if (runId === null || parent.runId !== runId) {
      return getError('projects/brief-parent-invalid')
    }
  }
  if (briefId !== null) {
    const chain = await repository.retrieveBriefParentChain(
      tenantId,
      parentBriefId
    )
    if (chain.includes(briefId)) {
      return getError('projects/brief-parent-invalid')
    }
  }
  return null
}

function extractConstraintText(error: unknown): string {
  const err = error as {
    meta?: { target?: unknown; constraint?: unknown; driverAdapterError?: unknown }
    message?: unknown
  }
  const parts: string[] = []
  if (Array.isArray(err?.meta?.target)) parts.push(err.meta.target.join(','))
  else if (err?.meta?.target != null) parts.push(String(err.meta.target))
  if (err?.meta?.constraint != null) parts.push(String(err.meta.constraint))
  if (err?.meta?.driverAdapterError != null) {
    try {
      parts.push(JSON.stringify(err.meta.driverAdapterError))
    } catch {
      parts.push(String(err.meta.driverAdapterError))
    }
  }
  if (err?.message != null) parts.push(String(err.message))
  return parts.join(' ')
}

function isPhaseKeyUniqueConflict(error: unknown): boolean {
  const err = error as { code?: unknown }
  if (err?.code !== 'P2002') return false
  const text = extractConstraintText(error)
  return (
    text.includes('projects_briefs_phase_key_key') ||
    text.includes('phase_key_key') ||
    (text.includes('phase_id') && text.includes('key'))
  )
}

function isPhaseRootUniqueConflict(error: unknown): boolean {
  const err = error as { code?: unknown }
  if (err?.code !== 'P2002') return false
  const text = extractConstraintText(error)
  return (
    text.includes('projects_briefs_phase_root_key') ||
    text.includes('phase_root_key')
  )
}

function isRunKeyUniqueConflict(error: unknown): boolean {
  const err = error as { code?: unknown }
  if (err?.code !== 'P2002') return false
  const text = extractConstraintText(error)
  return (
    text.includes('projects_briefs_run_id_key_key') ||
    text.includes('run_id_key_key') ||
    ((text.includes('run_id') || text.includes('runId')) &&
      text.includes('key'))
  )
}

export async function createPhaseBrief(
  organizationId: string,
  phaseId: string,
  body: Omit<CreateBriefBody, 'phaseId' | 'stepId'>,
  folderContext?: { isIndex: boolean }
): Promise<ServiceResult<BriefWithWarnings>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const phase = await repository.retrievePlanPhase(tenantId, phaseId)
  if (!phase)
    return { data: null, error: getError('projects/plan-phase-not-found') }
  if (await repository.isPlanCompleted(tenantId, phase.planId))
    return { data: null, error: getError('plan/completed') }
  const writing = validateBriefWriting(body)
  if (writing.error) return { data: null, error: writing.error }
  if (body.executionId) {
    const author = await repository.retrieveExecution(tenantId, body.executionId)
    const authorRun = author
      ? await repository.retrieveRun(tenantId, author.runId)
      : null
    if (!author || !authorRun || authorRun.projectId !== phase.projectId)
      return { data: null, error: getError('projects/execution-not-found') }
  }
  const phaseBriefs = await repository.listBriefsByPhase(tenantId, phase.id)
  if (!body.parentBriefId && phaseBriefs.some((brief) => !brief.parentBriefId))
    return { data: null, error: getError('projects/brief-phase-has-brief') }
  if (phaseBriefs.some((brief) => brief.runId === null && brief.key === body.key))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'key',
        description: `Phase already has a Brief with key "${body.key}".`,
      }),
    }
  if (body.parentBriefId) {
    const parentError = await assertBriefParent(
      tenantId,
      null,
      null,
      body.parentBriefId,
      phase.id
    )
    if (parentError !== null) return { data: null, error: parentError }
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    phase.projectId,
    async () => [
      {
        document: body.key,
        templateKey: body.size === 'small' ? 'brief-small' : 'brief',
        body: body.bodyMarkdown,
        ...(folderContext?.isIndex ? { only: ['goal', 'scope'] } : {}),
      },
    ]
  )
  if (completeness.error) return completeness
  const timestamp = now()
  let row: BriefRow
  try {
    row = await repository.createBrief({
      kind: body.kind ?? 'implementation',
      id: generateId('brief'),
      tenantId,
      runId: null,
      phaseId: phase.id,
      stepId: null,
      key: body.key,
      title: body.title,
      bodyMarkdown: body.bodyMarkdown,
      objective: body.objective ?? null,
      issuedAt: body.status && body.status !== 'draft' ? timestamp : null,
      closedAt: body.status === 'completed' ? timestamp : null,
      authorExecutionId: body.executionId ?? null,
      status: body.status ?? 'draft',
      scopePaths: body.scopePaths ?? [],
      forbiddenPaths: body.forbiddenPaths ?? [],
      recommendedCapability:
        body.recommendedCapability ??
        (body.kind ? (briefCapabilities[body.kind] ?? null) : null),
      position: body.position ?? phaseBriefs.length,
      size: body.size ?? null,
      dataLevel: body.dataLevel ?? null,
      parentBriefId: body.parentBriefId ?? null,
      parentSections: body.parentSections ?? [],
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  } catch (error) {
    if (error instanceof BriefParentChangedError) {
      return { data: null, error: getError('projects/brief-parent-invalid') }
    }
    if (isPhaseKeyUniqueConflict(error)) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'key',
          description: `Phase already has a Brief with key "${body.key}".`,
        }),
      }
    }
    if (isPhaseRootUniqueConflict(error)) {
      return { data: null, error: getError('projects/brief-phase-has-brief') }
    }
    throw error
  }
  const warnings = await computeOverlapWarnings(tenantId, phase.projectId, row)
  await syncDecisionMentions(
    tenantId,
    {
      targetType: 'brief',
      targetId: row.id,
      projectId: phase.projectId,
      planId: phase.planId,
      markdown: row.bodyMarkdown,
    },
    {
      userId: null,
      executionId: body.executionId ?? null,
    }
  )
  const snapshot = await takeBriefSnapshot(
    organizationId,
    tenantId,
    { id: row.id, phaseId: row.phaseId ?? null, kind: row.kind },
    phase.projectId
  )
  const updatedRow = snapshot
    ? await repository.updateBrief(row.id, {
        snapshot: snapshotJson(snapshot),
        updatedAt: timestamp,
      })
    : row
  return {
    data: {
      ...serializeBrief(updatedRow),
      warnings,
      ...writing.fields,
      ...(completeness.data.length
        ? { missingSections: completeness.data[0].missingSections }
        : {}),
    },
    error: null,
  }
}

export async function createBrief(
  organizationId: string,
  runId: string,
  body: CreateBriefBody,
  folderContext?: { isIndex: boolean }
): Promise<ServiceResult<BriefWithWarnings>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const writing = validateBriefWriting(body)
  if (writing.error) return { data: null, error: writing.error }
  const attribution = await validateExecution(
    tenantId,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const step = await resolveBriefStep(tenantId, run.data.id, body.stepId)
  if (step.error !== null) return step
  let phaseId: string | null = null
  if (body.phaseId) {
    const phase = await repository.retrievePlanPhase(tenantId, body.phaseId)
    if (!phase)
      return { data: null, error: getError('projects/plan-phase-not-found') }
    if (phase.projectId !== run.data.projectId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'phaseId',
          description: 'The phase must belong to the run project.',
        }),
      }
    phaseId = phase.id
  }
  const timestamp = now()
  const existing = await repository.listBriefsByRun(tenantId, run.data.id)
  if (existing.some((brief) => brief.key === body.key))
    return {
      data: null,
      error: getError('projects/brief-key-conflict', {
        params: { briefKey: body.key },
      }),
    }
  if (phaseId && !body.parentBriefId) {
    const phaseBriefs = await repository.listBriefsByPhase(tenantId, phaseId)
    if (phaseBriefs.some((brief) => !brief.parentBriefId))
      return { data: null, error: getError('projects/brief-phase-has-brief') }
  }
  if (body.parentBriefId) {
    const parentError = await assertBriefParent(
      tenantId,
      run.data.id,
      null,
      body.parentBriefId,
      phaseId
    )
    if (parentError !== null) return { data: null, error: parentError }
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    run.data.projectId,
    async () => [
      {
        document: body.key,
        templateKey: body.size === 'small' ? 'brief-small' : 'brief',
        body: body.bodyMarkdown,
        ...(folderContext?.isIndex ? { only: ['goal', 'scope'] } : {}),
      },
    ]
  )
  if (completeness.error) return completeness
  let row: BriefRow
  try {
    row = await repository.createBrief({
      kind: body.kind ?? 'implementation',
      id: generateId('brief'),
      tenantId,
      runId: run.data.id,
      phaseId,
      stepId: step.data?.id ?? null,
      key: body.key,
      title: body.title,
      bodyMarkdown: body.bodyMarkdown,
      objective: body.objective ?? null,
      issuedAt: body.status && body.status !== 'draft' ? timestamp : null,
      closedAt: body.status === 'completed' ? timestamp : null,
      authorExecutionId: body.executionId ?? null,
      status: body.status ?? 'draft',
      scopePaths: body.scopePaths ?? [],
      forbiddenPaths: body.forbiddenPaths ?? [],
      recommendedCapability:
        body.recommendedCapability ??
        (body.kind ? (briefCapabilities[body.kind] ?? null) : null),
      position: body.position ?? existing.length,
      size: body.size ?? null,
      dataLevel: body.dataLevel ?? null,
      parentBriefId: body.parentBriefId ?? null,
      parentSections: body.parentSections ?? [],
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  } catch (error) {
    if (error instanceof BriefParentChangedError) {
      return { data: null, error: getError('projects/brief-parent-invalid') }
    }
    if (isRunKeyUniqueConflict(error)) {
      return {
        data: null,
        error: getError('projects/brief-key-conflict', {
          params: { briefKey: body.key },
        }),
      }
    }
    if (phaseId && !body.parentBriefId && isPhaseRootUniqueConflict(error)) {
      return { data: null, error: getError('projects/brief-phase-has-brief') }
    }
    throw error
  }
  await emitDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: run.data.id,
    subjectType: 'brief',
    subjectId: row.id,
    stepId: row.stepId,
    briefId: row.id,
    eventType: 'brief.created',
    ...resolveEventActor({ executionId: body.executionId }),
  })
  const warnings = await computeOverlapWarnings(
    tenantId,
    run.data.projectId,
    row
  )
  await syncDecisionMentions(
    tenantId,
    {
      targetType: 'brief',
      targetId: row.id,
      projectId: run.data.projectId,
      planId: run.data.planId ?? null,
      markdown: row.bodyMarkdown,
    },
    {
      userId: null,
      executionId: body.executionId ?? null,
    }
  )
  const snapshot = await takeBriefSnapshot(
    organizationId,
    tenantId,
    { id: row.id, phaseId: row.phaseId ?? null, kind: row.kind },
    run.data.projectId
  )
  const updatedRow = snapshot
    ? await repository.updateBrief(row.id, {
        snapshot: snapshotJson(snapshot),
        updatedAt: timestamp,
      })
    : row
  return {
    data: {
      ...serializeBrief(updatedRow),
      warnings,
      ...writing.fields,
      ...(completeness.data.length
        ? { missingSections: completeness.data[0].missingSections }
        : {}),
    },
    error: null,
  }
}

/** Whether a phase belongs to a project; false when either is unknown. */
export async function phaseIsInProject(
  organizationId: string,
  phaseId: string,
  projectId: string
): Promise<boolean> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return false
  const phase = await repository.retrievePlanPhase(
    tenantResolution.data.id,
    phaseId
  )
  return phase !== null && phase.projectId === projectId
}

export async function retrieveBrief(
  organizationId: string,
  briefId: string
): Promise<ServiceResult<SerializedBrief>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveBrief(tenantId, briefId)
  if (!row)
    return {
      data: null,
      error: getError('projects/brief-not-found'),
    }
  return { data: serializeBrief(row), error: null }
}

type BriefScope = {
  run: Awaited<ReturnType<typeof resolveEnabledRun>> extends {
    data: infer R | null
  }
    ? NonNullable<R> | null
    : never
  projectId: string
  planId: string | null
}

/**
 * Where a Brief lives. A Brief placed in a Run is scoped by that Run; a
 * phase-only Brief (no Run yet) is scoped by its phase, its project and plan.
 */
async function resolveBriefScope(
  tenantId: string,
  brief: { runId: string | null; phaseId?: string | null }
): Promise<ServiceResult<BriefScope>> {
  if (brief.runId) {
    const run = await resolveEnabledRun(tenantId, brief.runId)
    if (run.error !== null) return run
    // A phase's Brief outlives its Run: once that Run is finished the Brief is
    // scoped by its phase, so it stays editable for the next attempt.
    if (assertRunMutable(run.data) === null || !brief.phaseId)
      return {
        data: {
          run: run.data,
          projectId: run.data.projectId,
          planId: run.data.planId ?? null,
        },
        error: null,
      }
  }
  const phase = brief.phaseId
    ? await repository.retrievePlanPhase(tenantId, brief.phaseId)
    : null
  if (!phase)
    return { data: null, error: getError('projects/brief-run-required') }
  return {
    data: { run: null, projectId: phase.projectId, planId: phase.planId },
    error: null,
  }
}

async function assertBriefScopeMutable(tenantId: string, scope: BriefScope) {
  if (scope.run) return assertRunMutable(scope.run)
  if (scope.planId && (await repository.isPlanCompleted(tenantId, scope.planId))) {
    return getError('plan/completed')
  }
  return null
}

/**
 * Validates Execution attribution on a Brief mutation or note. An attempt on
 * this Brief always attributes to it, even if the Brief moved to another Run.
 */
async function validateBriefExecutionAttribution(
  tenantId: string,
  brief: { id: string; phaseId?: string | null },
  scope: BriefScope,
  executionId: string | null | undefined
) {
  if (executionId === null || executionId === undefined) return null
  const author = await repository.retrieveExecution(tenantId, executionId)
  if (!author) return getError('projects/execution-not-found')
  if (author.briefId === brief.id) return null
  if (scope.run && author.runId === scope.run.id) return null
  if (!scope.run || brief.phaseId) {
    const authorRun = await repository.retrieveRun(tenantId, author.runId)
    if (authorRun && authorRun.projectId === scope.projectId) return null
  }
  return getError('projects/execution-not-found')
}

/** Fields a running worker was dispatched with; they change only when no attempt is live. */
const STRUCTURAL_BRIEF_FIELDS = [
  'kind',
  'size',
  'dataLevel',
  'parentBriefId',
  'parentSections',
  'stepId',
] as const

export async function updateBrief(
  organizationId: string,
  briefId: string,
  body: UpdateBriefBody,
  options?: { isIndex?: boolean; actorUserId?: string | null }
): Promise<ServiceResult<BriefWithWarnings>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveBrief(tenantId, briefId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/brief-not-found'),
    }
  const scope = await resolveBriefScope(tenantId, existing)
  if (scope.error !== null) return { data: null, error: scope.error }
  const { run, projectId, planId } = scope.data
  const immutable = await assertBriefScopeMutable(tenantId, scope.data)
  if (immutable !== null) return { data: null, error: immutable }
  const writing = validateBriefWriting(body)
  if (writing.error) return { data: null, error: writing.error }
  const attribution = await validateBriefExecutionAttribution(
    tenantId,
    existing,
    scope.data,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const changedStructure = STRUCTURAL_BRIEF_FIELDS.filter((field) => {
    const next = body[field]
    if (next === undefined) return false
    const current =
      field === 'kind'
        ? (existing.kind ?? 'implementation')
        : field === 'parentSections'
          ? (existing.parentSections ?? [])
          : (existing[field] ?? null)
    return JSON.stringify(next) !== JSON.stringify(current)
  })
  if (changedStructure.length > 0) {
    const live = await repository.listLiveBriefExecutions(tenantId, existing.id)
    if (live.length > 0)
      return {
        data: null,
        error: getError('projects/brief-structure-locked', {
          params: {
            briefKey: existing.key,
            fields: changedStructure.join(', '),
          },
        }),
      }
  }
  const effectiveParentBriefId =
    body.parentBriefId !== undefined
      ? body.parentBriefId
      : (existing.parentBriefId ?? null)
  const effectiveParentSections =
    body.parentSections !== undefined
      ? body.parentSections
      : (existing.parentSections ?? [])
  if (effectiveParentSections.length > 0 && !effectiveParentBriefId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'parentSections',
        description: 'parentSections require parentBriefId.',
      }),
    }
  }
  if (body.parentBriefId !== undefined && body.parentBriefId !== null) {
    const parentError = await assertBriefParent(
      tenantId,
      run?.id ?? existing.runId,
      existing.id,
      body.parentBriefId,
      existing.phaseId ?? null
    )
    if (parentError !== null) return { data: null, error: parentError }
  }
  if (
    existing.phaseId &&
    existing.parentBriefId !== null &&
    body.parentBriefId === null
  ) {
    const phaseBriefs = await repository.listBriefsByPhase(
      tenantId,
      existing.phaseId
    )
    if (
      phaseBriefs.some(
        (brief) => brief.id !== existing.id && !brief.parentBriefId
      )
    ) {
      return { data: null, error: getError('projects/brief-phase-has-brief') }
    }
  }
  if (body.stepId !== undefined && body.stepId !== null) {
    if (!run)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'stepId',
          description: 'A phase-only Brief has no Run, so it has no step.',
        }),
      }
    const step = await resolveBriefStep(tenantId, run.id, body.stepId)
    if (step.error !== null) return step
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    projectId,
    async () => {
      const siblings = existing.phaseId
        ? await repository.listBriefsByPhase(tenantId, existing.phaseId)
        : run
          ? await repository.listBriefsByRun(tenantId, run.id)
          : []
      const isIndex =
        options?.isIndex ||
        siblings.some((brief) => brief.parentBriefId === existing.id)
      return [
        {
          document: existing.key,
          templateKey:
            (body.size !== undefined ? body.size : existing.size) === 'small'
              ? 'brief-small'
              : 'brief',
          body: body.bodyMarkdown ?? existing.bodyMarkdown,
          ...(isIndex ? { only: ['goal', 'scope'] } : {}),
        },
      ]
    }
  )
  if (completeness.error) return completeness

  const revisionContentChanged =
    (body.title !== undefined && body.title !== existing.title) ||
    (body.objective !== undefined && body.objective !== existing.objective) ||
    (body.bodyMarkdown !== undefined &&
      body.bodyMarkdown !== existing.bodyMarkdown) ||
    (body.scopePaths !== undefined &&
      body.scopePaths.join('\n') !== existing.scopePaths.join('\n')) ||
    (body.forbiddenPaths !== undefined &&
      body.forbiddenPaths.join('\n') !== existing.forbiddenPaths.join('\n'))

  const executionCount = await repository.countBriefExecutions(
    tenantId,
    existing.id
  )
  const snapshot =
    revisionContentChanged || executionCount === 0
      ? await takeBriefSnapshot(
          organizationId,
          tenantId,
          {
            id: existing.id,
            phaseId: existing.phaseId ?? null,
            kind: body.kind ?? existing.kind,
          },
          projectId
        )
      : null

  const updatedTimestamp = now()
  let row: BriefRow
  try {
    row = await repository.updateBrief(existing.id, {
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.bodyMarkdown !== undefined
        ? { bodyMarkdown: body.bodyMarkdown }
        : {}),
      ...(body.objective !== undefined ? { objective: body.objective } : {}),
      ...(body.stepId !== undefined ? { stepId: body.stepId } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.scopePaths !== undefined ? { scopePaths: body.scopePaths } : {}),
      ...(body.forbiddenPaths !== undefined
        ? { forbiddenPaths: body.forbiddenPaths }
        : {}),
      ...(body.recommendedCapability !== undefined
        ? { recommendedCapability: body.recommendedCapability }
        : {}),
      ...(body.position !== undefined ? { position: body.position } : {}),
      ...(body.size !== undefined ? { size: body.size } : {}),
      ...(body.dataLevel !== undefined ? { dataLevel: body.dataLevel } : {}),
      ...(body.parentBriefId !== undefined
        ? { parentBriefId: body.parentBriefId }
        : {}),
      ...(body.parentSections !== undefined
        ? { parentSections: body.parentSections }
        : {}),
      ...(snapshot ? { snapshot: snapshotJson(snapshot) } : {}),
      ...(body.status === 'dispatched' && existing.status !== 'dispatched'
        ? { issuedAt: updatedTimestamp }
        : {}),
      ...(body.status === 'completed' && !existing.closedAt
        ? { closedAt: updatedTimestamp }
        : body.status !== undefined &&
            body.status !== 'completed' &&
            existing.closedAt
          ? { closedAt: null }
          : {}),
      revision: {
        note: body.revisionNote ?? null,
        userId: options?.actorUserId ?? null,
        executionId: body.executionId ?? null,
      },
      updatedAt: updatedTimestamp,
    })
  } catch (error) {
    if (error instanceof BriefParentChangedError) {
      return { data: null, error: getError('projects/brief-parent-invalid') }
    }
    if (error instanceof BriefStructureLockedError) {
      return {
        data: null,
        error: getError('projects/brief-structure-locked', {
          params: {
            briefKey: error.briefKey,
            fields: error.fields.join(', '),
          },
        }),
      }
    }
    if (
      existing.phaseId &&
      body.parentBriefId === null &&
      isPhaseRootUniqueConflict(error)
    ) {
      return { data: null, error: getError('projects/brief-phase-has-brief') }
    }
    throw error
  }
  // Decision mentions follow the text that was saved, never text that failed to save.
  if (
    body.bodyMarkdown !== undefined &&
    body.bodyMarkdown !== existing.bodyMarkdown
  ) {
    await syncDecisionMentions(
      tenantId,
      {
        targetType: 'brief',
        targetId: existing.id,
        projectId,
        planId,
        markdown: row.bodyMarkdown,
      },
      {
        userId: options?.actorUserId ?? null,
        executionId: body.executionId ?? null,
      }
    )
  }
  if (
    revisionContentChanged &&
    (row.currentRevision ?? 1) > (existing.currentRevision ?? 1)
  ) {
    await produceBriefChangedNotices({
      tenantId,
      brief: { id: row.id, key: row.key, title: row.title },
      toRevision: row.currentRevision ?? 1,
      note: body.revisionNote ?? null,
      actorExecutionId: body.executionId ?? null,
      timestamp: updatedTimestamp,
    })
  }
  if (run && body.status === 'dispatched' && existing.status !== 'dispatched')
    await emitDeliveryEvent(tenantId, {
      projectId: run.projectId,
      issueId: run.issueId,
      runId: run.id,
      subjectType: 'brief',
      subjectId: row.id,
      stepId: row.stepId,
      briefId: row.id,
      eventType: 'brief.dispatched',
      ...resolveEventActor({ executionId: body.executionId }),
    })
  const warnings = await computeOverlapWarnings(tenantId, projectId, row)
  if (
    body.status !== undefined &&
    body.status !== existing.status &&
    ['completed', 'failed'].includes(body.status)
  ) {
    const { cascadeBriefTerminalSafely } =
      await import('./delivery.status-cascade.js')
    await cascadeBriefTerminalSafely(tenantId, row.id)
  }
  return {
    data: {
      ...serializeBrief(row),
      warnings,
      ...writing.fields,
      ...(completeness.data.length
        ? { missingSections: completeness.data[0].missingSections }
        : {}),
    },
    error: null,
  }
}

export async function listBriefRevisions(
  organizationId: string,
  briefId: string
): Promise<ServiceResult<SerializedBriefRevision[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief)
    return { data: null, error: getError('projects/brief-not-found') }
  const rows = await repository.listBriefRevisions(tenantId, brief.id)
  return { data: rows.map(serializeBriefRevision), error: null }
}

/** Every attempt on a Brief, in whichever Run it ran, oldest first. */
export async function listBriefAttempts(
  organizationId: string,
  briefId: string
): Promise<ServiceResult<SerializedExecution[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief)
    return { data: null, error: getError('projects/brief-not-found') }
  const rows = await repository.listBriefExecutions(tenantId, brief.id)
  return { data: rows.map(serializeExecution), error: null }
}

export async function listBriefNotes(
  organizationId: string,
  briefId: string,
  limit = 50
): Promise<ServiceResult<SerializedPhaseNote[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief)
    return { data: null, error: getError('projects/brief-not-found') }
  const rows = await repository.listBriefNotes(
    tenantId,
    {
      briefId: brief.id,
      phaseId: brief.phaseId ?? null,
      parentBriefId: brief.parentBriefId ?? null,
    },
    limit
  )
  return { data: rows.map(serializeNote), error: null }
}

/** Marks a blocker note on a Brief resolved. */
export async function resolveBriefNote(
  organizationId: string,
  briefId: string,
  noteId: string
): Promise<ServiceResult<{ id: string; resolved: true }>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief)
    return { data: null, error: getError('projects/brief-not-found') }
  const scope = await resolveBriefScope(tenantId, brief)
  if (scope.error !== null) return { data: null, error: scope.error }
  const immutable = await assertBriefScopeMutable(tenantId, scope.data)
  if (immutable !== null) return { data: null, error: immutable }
  const outcome = await repository.resolveBriefBlocker(
    tenantId,
    {
      briefId: brief.id,
      phaseId: brief.phaseId ?? null,
      parentBriefId: brief.parentBriefId ?? null,
    },
    noteId,
    now()
  )
  if (outcome === 'not-found')
    return { data: null, error: getError('projects/not-found') }
  if (outcome === 'not-a-blocker')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'noteId',
        description: 'Only a blocker note can be resolved.',
      }),
    }
  return { data: { id: noteId, resolved: true }, error: null }
}

export async function addBriefNote(
  organizationId: string,
  briefId: string,
  body: CreateBriefNoteBody & { sourceRef?: string | null },
  options?: { actorUserId?: string | null; resolved?: boolean }
): Promise<ServiceResult<SerializedPhaseNote>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief)
    return { data: null, error: getError('projects/brief-not-found') }
  const scope = await resolveBriefScope(tenantId, brief)
  if (scope.error !== null) return { data: null, error: scope.error }
  const immutable = await assertBriefScopeMutable(tenantId, scope.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateBriefExecutionAttribution(
    tenantId,
    brief,
    scope.data,
    body.authorExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  // A named revision must be a revision of this Brief; a named number must exist.
  let resolvedRev: { id: string; revision: number } | null
  if (body.briefRevisionId) {
    const named = await repository.retrieveBriefRevision(
      tenantId,
      body.briefRevisionId
    )
    if (!named || named.briefId !== brief.id)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'briefRevisionId',
          description: 'The revision must belong to this Brief.',
        }),
      }
    if (body.briefRevision != null && body.briefRevision !== named.revision)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'briefRevision',
          description: 'briefRevision does not match briefRevisionId.',
        }),
      }
    resolvedRev = { id: named.id, revision: named.revision }
  } else {
    const number = body.briefRevision ?? brief.currentRevision ?? 1
    const named = await repository.retrieveBriefRevisionByNumber(
      tenantId,
      brief.id,
      number
    )
    if (!named)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'briefRevision',
          description: 'This Brief has no such revision.',
        }),
      }
    resolvedRev = { id: named.id, revision: named.revision }
  }
  const created = await repository.createBriefNote({
    id: generateId('phaseNote'),
    tenantId,
    briefId: brief.id,
    phaseId: brief.phaseId ?? null,
    briefRevisionId: resolvedRev.id,
    briefRevision: resolvedRev.revision,
    kind: body.kind,
    bodyMarkdown: body.bodyMarkdown,
    issueId: body.issueId ?? null,
    authorExecutionId: body.authorExecutionId ?? null,
    authorUserId: options?.actorUserId ?? body.authorUserId ?? null,
    sourceRef: body.sourceRef ?? null,
    ...(options?.resolved && body.kind === 'blocker' ? { resolvedAt: now() } : {}),
    createdAt: now(),
  })
  return { data: serializeNote(created), error: null }
}

export async function deleteBrief(
  organizationId: string,
  briefId: string
): Promise<
  ServiceResult<{
    object: 'projects.brief'
    id: string
    deleted: true
  }>
> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveBrief(tenantId, briefId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/brief-not-found'),
    }
  const scope = await resolveBriefScope(tenantId, existing)
  if (scope.error !== null) return { data: null, error: scope.error }
  if (scope.data.run) {
    const immutable = assertRunMutable(scope.data.run)
    if (immutable !== null) return { data: null, error: immutable }
  }
  const attemptCount = await repository.countBriefExecutions(
    tenantId,
    existing.id
  )
  if (attemptCount > 0) {
    return {
      data: null,
      error: getError('projects/brief-has-attempts', {
        params: { briefKey: existing.key },
      }),
    }
  }
  const immutable = await assertBriefScopeMutable(tenantId, scope.data)
  if (immutable !== null) return { data: null, error: immutable }
  const outcome = await repository.deleteBrief(tenantId, existing.id)
  if (outcome === 'has-attempts') {
    return {
      data: null,
      error: getError('projects/brief-has-attempts', {
        params: { briefKey: existing.key },
      }),
    }
  }
  if (outcome === 'not-found') {
    return {
      data: null,
      error: getError('projects/brief-not-found'),
    }
  }
  return {
    data: {
      object: 'projects.brief',
      id: briefId,
      deleted: true,
    },
    error: null,
  }
}

export async function listDependencies(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedRunDependency[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listDependenciesByRun(tenantId, run.data.id)
  return { data: rows.map(serializeRunDependency), error: null }
}

export async function createDependency(
  organizationId: string,
  runId: string,
  body: CreateDependencyBody
): Promise<ServiceResult<SerializedRunDependency>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateExecution(
    tenantId,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const fromExists = await resolveNode(
    tenantId,
    run.data,
    body.fromType,
    body.fromId
  )
  const toExists = await resolveNode(
    tenantId,
    run.data,
    body.toType,
    body.toId
  )
  if (!fromExists || !toExists)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Both dependency endpoints must exist in this run.',
      }),
    }
  const edges: RunDependencyRow[] = await repository.listDependenciesByRun(
    tenantId,
    run.data.id
  )
  if (
    wouldCreateCycle(edges, body.fromType, body.fromId, body.toType, body.toId)
  )
    return { data: null, error: getError('projects/dependency-cycle') }
  const row = await repository.createDependency({
    id: generateId('runDependency'),
    tenantId,
    runId: run.data.id,
    fromType: body.fromType,
    fromId: body.fromId,
    toType: body.toType,
    toId: body.toId,
    createdAt: now(),
  })
  return { data: serializeRunDependency(row), error: null }
}

export async function deleteDependency(
  organizationId: string,
  dependencyId: string
): Promise<
  ServiceResult<{
    object: 'projects.run-dependency'
    id: string
    deleted: true
  }>
> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveDependency(tenantId, dependencyId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/run-dependency-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  await repository.deleteDependency(existing.id)
  return {
    data: {
      object: 'projects.run-dependency',
      id: dependencyId,
      deleted: true,
    },
    error: null,
  }
}

export async function listDecisions(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedDecision[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listDecisionsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeDecision), error: null }
}

export async function createDecision(
  organizationId: string,
  runId: string,
  body: CreateDecisionBody,
  options: DecisionCaller = NOT_A_PERSON
): Promise<ServiceResult<SerializedDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateExecution(
    tenantId,
    run.data.id,
    body.executionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  if (body.stepId !== null && body.stepId !== undefined) {
    const step = await repository.retrieveStep(tenantId, body.stepId)
    if (!step || step.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/run-step-not-found'),
      }
  }
  if (body.status === 'superseded') {
    return {
      data: null,
      error: getError('projects/decision-transition-invalid', {
        params: { from: 'new', to: 'superseded' },
      }),
    }
  }
  const approval = await assertDecisionApprovalAllowed({
    projectId: run.data.projectId,
    status: body.status,
    executionId: body.executionId,
    agentCaller: options.agentCaller,
    verifiedPersonId: options.verifiedPersonId,
  })
  if (approval !== null) return { data: null, error: approval }
  const scope = await resolveDecisionScope(tenantId, {
    runId: run.data.id,
    runProjectId: run.data.projectId,
    planId: body.planId,
    phaseId: body.phaseId,
  })
  if (scope.error !== null) return scope
  const timestamp = now()
  const isImported = body.provenance === 'imported'
  const isDecided =
    (body.status === 'accepted' || body.status === 'rejected') && !isImported
  const decidedAt = isDecided ? timestamp : null
  const decidedByExecutionId = isDecided ? (body.executionId ?? null) : null
  const decidedByUserId = isDecided ? (options.actorUserId ?? null) : null
  const revisionAuthor = {
    userId: options.actorUserId ?? null,
    executionId: body.executionId ?? null,
  }
  const row = await repository.createDecision({
    id: generateId('decision'),
    tenantId,
    projectId: run.data.projectId,
    runId: run.data.id,
    planId: scope.data.planId,
    phaseId: scope.data.phaseId,
    stepId: body.stepId ?? null,
    title: body.title,
    kind: body.kind,
    createdByExecutionId: body.executionId ?? null,
    bodyMarkdown: body.bodyMarkdown,
    category: body.category ?? null,
    alternatives: body.alternatives ?? [],
    consequencesMarkdown: body.consequencesMarkdown ?? '',
    status: body.status ?? 'proposed',
    decidedAt,
    decidedByUserId,
    decidedByExecutionId,
    ...(body.status === 'accepted'
      ? { acceptedVia: 'person', acceptedRevision: 1 }
      : {}),
    provenance: body.provenance ?? 'native',
    sourceRef: body.sourceRef ?? null,
    revisionAuthor,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  await emitDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: run.data.id,
    subjectType: 'decision',
    subjectId: row.id,
    stepId: row.stepId,
    eventType: 'decision.created',
    ...resolveEventActor({ executionId: body.executionId }),
  })
  // An open Decision waits on the Run's creator.
  if (row.runId) await reconcileAgentNotifications(tenantId, row.runId)
  return { data: serializeDecision(row), error: null }
}

export async function retrieveDecision(
  organizationId: string,
  decisionId: string
): Promise<ServiceResult<SerializedDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveDecision(tenantId, decisionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/decision-not-found'),
    }
  const knowledgeSource = await repository.findDecisionKnowledgeSource(
    tenantId,
    row.id
  )
  const [decision] = await withDecisionPhases(tenantId, [row])
  return {
    data: serializeDecision({
      ...decision!,
      ...(knowledgeSource ? { knowledgeSource } : {}),
    }),
    error: null,
  }
}

async function resolveDecisionProjectId(
  tenantId: string,
  decision: { planId?: string | null; phaseId?: string | null }
): Promise<string | null> {
  if (decision.phaseId) {
    const phase = await repository.retrievePlanPhase(tenantId, decision.phaseId)
    if (phase) return phase.projectId
  }
  if (decision.planId) {
    const plan = await repository.retrievePlanScope(tenantId, decision.planId)
    if (plan) return plan.projectId
  }
  return null
}

export async function updateDecision(
  organizationId: string,
  decisionId: string,
  body: UpdateDecisionBody,
  options: DecisionCaller = NOT_A_PERSON
): Promise<ServiceResult<SerializedDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveDecision(tenantId, decisionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/decision-not-found'),
    }
  const gitSource = await repository.findDecisionKnowledgeSource(
    tenantId,
    existing.id
  )
  if (gitSource || existing.provenance === 'git') {
    return {
      data: null,
      error: getError('projects/knowledge-git-owned', {
        params: {
          record: 'decision',
          path: gitSource?.path ?? existing.sourceRef ?? '.agents/adr/',
        },
      }),
    }
  }
  // Plan- and phase-scoped decisions have no Run to resolve or lock.
  let run: Awaited<ReturnType<typeof resolveEnabledRun>> | null = null
  if (existing.runId !== null) {
    run = await resolveEnabledRun(tenantId, existing.runId)
    if (run.error !== null) return run
    // A person may review a Decision after its Run has finished.
    // Only a server-verified person: an agent or a bare service call cannot
    // change a finished Run's Decisions by leaving the Execution out.
    const personReview =
      !body.executionId &&
      !options.agentCaller &&
      !options.systemActor &&
      typeof options.verifiedPersonId === 'string' &&
      options.verifiedPersonId.length > 0 &&
      Object.keys(body).every((key) => key === 'status' || key === 'reviewNote' || (key === 'supersededById' && body.status === 'superseded'))
    const immutable = personReview ? null : assertRunMutable(run.data)
    if (immutable !== null) return { data: null, error: immutable }
    const attribution = await validateExecution(
      tenantId,
      run.data.id,
      body.executionId
    )
    if (attribution !== null) return { data: null, error: attribution }
  } else if (body.stepId !== undefined && body.stepId !== null)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'stepId',
        description: 'A plan- or phase-scoped decision cannot have a step.',
      }),
    }
  else if (body.executionId) {
    const execution = await repository.retrieveExecution(
      tenantId,
      body.executionId
    )
    if (!execution)
      return { data: null, error: getError('projects/execution-not-found') }
  }
  if (run && body.stepId !== undefined && body.stepId !== null) {
    const step = await repository.retrieveStep(tenantId, body.stepId)
    if (!step || step.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/run-step-not-found'),
      }
  }

  if (body.status !== undefined && body.status !== existing.status) {
    const isAllowedTransition =
      (existing.status === 'proposed' &&
        (body.status === 'accepted' || body.status === 'rejected')) ||
      (existing.status === 'accepted' && body.status === 'superseded')
    if (!isAllowedTransition) {
      return {
        data: null,
        error: getError('projects/decision-transition-invalid', {
          params: { from: existing.status, to: body.status },
        }),
      }
    }
  }

  const finalStatus = body.status ?? existing.status
  const effectiveSupersededById =
    body.supersededById !== undefined
      ? body.supersededById
      : existing.supersededById
  if (finalStatus === 'superseded' && !effectiveSupersededById) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Superseding a decision requires supersededById.',
      }),
    }
  }
  const supersededByIdToValidate =
    finalStatus === 'superseded'
      ? effectiveSupersededById
      : (body.supersededById ?? null)
  if (supersededByIdToValidate) {
    const target = await repository.retrieveDecision(
      tenantId,
      supersededByIdToValidate
    )
    const existingProjectId =
      existing.projectId ??
      run?.data.projectId ??
      (await resolveDecisionProjectId(tenantId, existing))
    if (
      !target ||
      target.projectId !== existingProjectId ||
      target.id === existing.id ||
      !(target.status === 'proposed' || target.status === 'accepted')
    ) {
      return {
        data: null,
        error: getError('projects/decision-supersede-invalid'),
      }
    }
  }

  const projectId =
    run?.data.projectId ??
    existing.projectId ??
    (await resolveDecisionProjectId(tenantId, existing))
  const approval = await assertDecisionApprovalAllowed({
    projectId,
    status: finalStatus === 'superseded' && body.supersededById !== undefined
      ? finalStatus
      : body.status,
    executionId: body.executionId,
    agentCaller: options.agentCaller,
    verifiedPersonId: options.verifiedPersonId,
    systemActor: options.systemActor,
  })
  if (approval !== null) return { data: null, error: approval }
  const noteText = body.reviewNote?.trim()
  const nextBody = noteText
    ? `${(body.bodyMarkdown ?? existing.bodyMarkdown).trimEnd()}\n\nReview note: ${noteText}`
    : body.bodyMarkdown

  const isTransitionToDecided =
    (body.status === 'accepted' || body.status === 'rejected') &&
    body.status !== existing.status
  const decidedFields = isTransitionToDecided
    ? {
        decidedAt: now(),
        decidedByExecutionId: body.executionId ?? null,
        decidedByUserId: options.actorUserId ?? null,
      }
    : {}

  const hasTextDiff =
    (body.title !== undefined && body.title !== existing.title) ||
    (body.bodyMarkdown !== undefined &&
      body.bodyMarkdown !== existing.bodyMarkdown) ||
    (body.alternatives !== undefined &&
      JSON.stringify(body.alternatives) !==
        JSON.stringify(existing.alternatives ?? [])) ||
    (body.consequencesMarkdown !== undefined &&
      body.consequencesMarkdown !== (existing.consequencesMarkdown ?? ''))

  const revision = hasTextDiff
    ? {
        note: body.revisionNote ?? null,
        userId: options.actorUserId ?? null,
        executionId: body.executionId ?? null,
      }
    : undefined

  // Only a verified person reaches this point with `accepted`.
  const acceptance =
    body.status === 'accepted' && isTransitionToDecided
      ? {
          acceptedVia: 'person',
          acceptedRevision:
            (existing.currentRevision ?? 1) + (revision ? 1 : 0),
        }
      : {}

  const row = await repository.updateDecision(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(nextBody !== undefined ? { bodyMarkdown: nextBody } : {}),
    ...(body.category !== undefined ? { category: body.category } : {}),
    ...(body.alternatives !== undefined
      ? { alternatives: body.alternatives }
      : {}),
    ...(body.consequencesMarkdown !== undefined
      ? { consequencesMarkdown: body.consequencesMarkdown }
      : {}),
    ...(body.stepId !== undefined ? { stepId: body.stepId } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.supersededById !== undefined
      ? { supersededById: body.supersededById }
      : {}),
    ...decidedFields,
    ...acceptance,
    ...(revision ? { revision } : {}),
    updatedAt: now(),
  })
  const decisionEvent =
    body.status === 'accepted' ||
    body.status === 'rejected' ||
    body.status === 'superseded'
      ? (`decision.${body.status}` as const)
      : null
  if (run && decisionEvent && body.status !== existing.status)
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'decision',
      subjectId: row.id,
      stepId: row.stepId,
      eventType: decisionEvent,
      ...resolveEventActor({ executionId: body.executionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })

  const statusChangedToStale =
    body.status !== undefined &&
    body.status !== existing.status &&
    (body.status === 'superseded' || body.status === 'rejected')
  if (statusChangedToStale || revision) {
    await markDecisionDocsStale(tenantId, row.id)
  }

  if (
    body.status !== undefined &&
    body.status !== existing.status &&
    (body.status === 'accepted' || body.status === 'rejected')
  ) {
    const { clearOpenDecisionBlockerNoticesSafely } =
      await import('./delivery.status-cascade.js')
    await clearOpenDecisionBlockerNoticesSafely(tenantId, row.id)
  }
  // A resolved Decision no longer waits on anyone.
  if (row.runId) await reconcileAgentNotifications(tenantId, row.runId)

  return { data: serializeDecision(row), error: null }
}

export async function retrieveDecisionByNumber(
  organizationId: string,
  planId: string,
  numberText: string
): Promise<ServiceResult<SerializedDecision>> {
  const decisionNumber = parseProjectDecisionNumber(numberText.trim().replace(/^D/i, ''))
  if (decisionNumber === null) {
    return {
      data: null,
      error: getError('projects/decision-number-unknown', {
        params: { plan: planId, number: numberText },
      }),
    }
  }
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.retrieveDecisionByNumber(
    tenantResolution.data.id,
    planId,
    decisionNumber
  )
  if (!row) {
    return {
      data: null,
      error: getError('projects/decision-number-unknown', {
        params: { plan: planId, number: numberText },
      }),
    }
  }
  return { data: serializeDecision(row), error: null }
}

export async function retrieveProjectDecisionByNumber(
  organizationId: string,
  projectRef: string,
  numberText: string,
  legacyPlanKey?: string
): Promise<ServiceResult<SerializedDecision>> {
  const number = parseProjectDecisionNumber(numberText)
  if (number === null) return { data: null, error: getError('projects/decision-not-found') }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const project = await resolveProject(tenant.data.id, projectRef)
  if (!project) return { data: null, error: getError('projects/project-not-found') }
  const plan = legacyPlanKey
    ? await findPlanByKey(tenant.data.id, project.id, legacyPlanKey) ??
      await findPlanByKey(tenant.data.id, project.id, legacyPlanKey.toUpperCase())
    : null
  if (legacyPlanKey && !plan) return { data: null, error: getError('projects/decision-not-found') }
  const row = await repository.retrieveDecisionByNumber(
    tenant.data.id,
    plan?.id ?? { projectId: project.id },
    number
  )
  if (!row || row.projectId !== project.id) return { data: null, error: getError('projects/decision-not-found') }
  const knowledgeSource = await repository.findDecisionKnowledgeSource(tenant.data.id, row.id)
  const [decision] = await withDecisionPhases(tenant.data.id, [row])
  return { data: serializeDecision({ ...decision!, ...(knowledgeSource ? { knowledgeSource } : {}) }), error: null }
}
