import { getError } from '../../http/errors.js'
import { briefCapabilities } from './delivery.brief-policy.js'
import { checkPlanningCompleteness } from '../plans/plans.service.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { emitDeliveryEvent, resolveEventActor } from './delivery.event-write.js'
import { takeBriefSnapshot } from './delivery.brief-snapshot.js'
import * as repository from './delivery.repository.js'
import {
  syncDecisionMentions,
  markDecisionDocsStale,
} from './delivery.decision-references.js'
import { assertDecisionApprovalAllowed } from './delivery.decision-approval.js'
import { resolveDecisionScope } from './delivery.decision-scope.js'
import {
  buildScopeOverlapWarnings,
  collectLineageIds,
  isActiveBrief,
  type ScopeOverlapWarning,
} from './delivery.scope-overlap.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  validateExecution,
  type ServiceResult,
} from './delivery.service.js'
import type {
  CreateBriefBody,
  CreateDecisionBody,
  CreateDependencyBody,
  CreateStepBody,
  UpdateBriefBody,
  UpdateDecisionBody,
  UpdateStepBody,
} from './delivery.schemas.js'
import {
  serializeBrief,
  serializeDecision,
  serializeRunDependency,
  serializeRunStep,
  type RunDependencyRow,
  type SerializedBrief,
  type SerializedDecision,
  type SerializedRunDependency,
  type SerializedRunStep,
} from './delivery.serializers.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export type BriefWithWarnings = SerializedBrief & {
  warnings: ScopeOverlapWarning[]
  missingSections?: string[]
}

/**
 * Advisory scope-overlap warnings against other active briefs in the project,
 * excluding the brief's own lineage. Never throws: a failure yields no warnings.
 */
async function computeOverlapWarnings(
  tenantId: string,
  projectId: string,
  brief: {
    id: string
    status: string
    closedAt: bigint | number | null
    scopePaths: readonly string[]
    forbiddenPaths: readonly string[]
  },
  lineageSeedIds: readonly string[]
): Promise<ScopeOverlapWarning[]> {
  if (
    brief.scopePaths.length === 0 ||
    (brief.status !== 'draft' && !isActiveBrief(brief))
  )
    return []
  try {
    const [candidates, edges] = await Promise.all([
      repository.listActiveProjectBriefs(tenantId, projectId),
      repository.listProjectBriefLineage(tenantId, projectId),
    ])
    const lineage = collectLineageIds(edges, lineageSeedIds)
    lineage.add(brief.id)
    return buildScopeOverlapWarnings(
      brief,
      candidates
        .filter((other) => !lineage.has(other.id) && isActiveBrief(other))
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
  runId: string,
  type: string,
  id: string
): Promise<boolean> {
  if (type === 'step') {
    const step = await repository.retrieveStep(tenantId, id)
    return step !== null && step.runId === runId
  }
  const brief = await repository.retrieveBrief(tenantId, id)
  return brief !== null && brief.runId === runId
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
  runId: string,
  briefId: string | null,
  parentBriefId: string
) {
  if (briefId !== null && parentBriefId === briefId) {
    return getError('projects/brief-parent-invalid')
  }
  const parent = await repository.retrieveBrief(tenantId, parentBriefId)
  if (!parent || parent.runId !== runId) {
    return getError('projects/brief-parent-invalid')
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
  let predecessor: Awaited<ReturnType<typeof repository.retrieveBrief>> = null
  if (body.predecessorBriefId) {
    predecessor = await repository.retrieveBrief(
      tenantId,
      body.predecessorBriefId
    )
    // A phase brief may be revised from a later Run: the predecessor is then
    // in another Run but must belong to the same phase.
    const samePhase = phaseId !== null && predecessor?.phaseId === phaseId
    if (!predecessor || (predecessor.runId !== run.data.id && !samePhase))
      return {
        data: null,
        error: getError('projects/brief-not-found'),
      }
    if (!body.lineageKind)
      return {
        data: null,
        error: getError('projects/brief-lineage-invalid'),
      }
    if (body.lineageKind === 'replacement') {
      const siblings = await repository.listBriefsByRun(tenantId, run.data.id)
      if (
        siblings.some(
          (brief) =>
            brief.predecessorBriefId === predecessor?.id &&
            brief.lineageKind === 'replacement' &&
            brief.status !== 'superseded'
        )
      )
        return {
          data: null,
          error: getError('projects/brief-lineage-invalid'),
        }
    }
  } else if (body.lineageKind || body.continuationReason) {
    return {
      data: null,
      error: getError('projects/brief-lineage-invalid'),
    }
  }
  if (body.parentBriefId) {
    const parentError = await assertBriefParent(
      tenantId,
      run.data.id,
      null,
      body.parentBriefId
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
  const row = await repository.createBrief({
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
    predecessorBriefId: predecessor?.id ?? null,
    lineageKind: body.lineageKind ?? null,
    continuationReason: body.continuationReason ?? null,
    issuedAt: body.status && body.status !== 'draft' ? timestamp : null,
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
  if (predecessor && body.lineageKind === 'replacement') {
    await repository.updateBrief(predecessor.id, {
      status: 'superseded',
      closedAt: timestamp,
      updatedAt: timestamp,
    })
    if (predecessor.stepId || predecessor.phaseId) {
      const { cascadeBriefTerminalSafely } =
        await import('./delivery.status-cascade.js')
      await cascadeBriefTerminalSafely(tenantId, predecessor.id)
    }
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
    row,
    predecessor ? [predecessor.id] : []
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
    ? await repository.updateBrief(row.id, { snapshot, updatedAt: timestamp })
    : row
  return {
    data: {
      ...serializeBrief(updatedRow),
      warnings,
      ...(completeness.data.length
        ? { missingSections: completeness.data[0].missingSections }
        : {}),
    },
    error: null,
  }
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

export async function updateBrief(
  organizationId: string,
  briefId: string,
  body: UpdateBriefBody,
  folderContext?: { isIndex: boolean }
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
  const started = await repository.briefHasRunningExecution(
    tenantId,
    existing.id
  )
  const contentChanged =
    (body.kind !== undefined &&
      body.kind !== (existing.kind ?? 'implementation')) ||
    (body.bodyMarkdown !== undefined &&
      body.bodyMarkdown !== existing.bodyMarkdown) ||
    (body.objective !== undefined && body.objective !== existing.objective) ||
    (body.scopePaths !== undefined &&
      JSON.stringify(body.scopePaths) !==
        JSON.stringify(existing.scopePaths)) ||
    (body.size !== undefined && body.size !== (existing.size ?? null)) ||
    (body.dataLevel !== undefined &&
      body.dataLevel !== (existing.dataLevel ?? null)) ||
    (body.parentBriefId !== undefined &&
      body.parentBriefId !== (existing.parentBriefId ?? null)) ||
    (body.parentSections !== undefined &&
      JSON.stringify(body.parentSections) !==
        JSON.stringify(existing.parentSections ?? []))
  if (started && contentChanged)
    return {
      data: null,
      error: getError('projects/brief-immutable'),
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
      run.data.id,
      existing.id,
      body.parentBriefId
    )
    if (parentError !== null) return { data: null, error: parentError }
  }
  if (body.stepId !== undefined) {
    const step = await resolveBriefStep(tenantId, run.data.id, body.stepId)
    if (step.error !== null) return step
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    run.data.projectId,
    async () => {
      const siblings = await repository.listBriefsByRun(tenantId, run.data.id)
      const isIndex =
        folderContext?.isIndex ||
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
  const row = await repository.updateBrief(existing.id, {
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
    ...(body.status === 'dispatched' && existing.status !== 'dispatched'
      ? { issuedAt: now() }
      : {}),
    ...(['completed', 'superseded', 'canceled'].includes(body.status ?? '') &&
    !existing.closedAt
      ? { closedAt: now() }
      : body.status !== undefined &&
          !['completed', 'superseded', 'canceled'].includes(body.status) &&
          existing.closedAt
        ? { closedAt: null }
        : {}),
    updatedAt: now(),
  })
  if (body.status === 'dispatched' && existing.status !== 'dispatched')
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'brief',
      subjectId: row.id,
      stepId: row.stepId,
      briefId: row.id,
      eventType: 'brief.dispatched',
      ...resolveEventActor({ executionId: body.executionId }),
    })
  const warnings = await computeOverlapWarnings(
    tenantId,
    run.data.projectId,
    row,
    [row.id]
  )
  if (
    body.bodyMarkdown !== undefined &&
    body.bodyMarkdown !== existing.bodyMarkdown
  ) {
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
  }
  let finalRow = row
  const executionCount = await repository.countBriefExecutions(
    tenantId,
    existing.id
  )
  if (executionCount === 0) {
    const snapshot = await takeBriefSnapshot(
      organizationId,
      tenantId,
      { id: row.id, phaseId: row.phaseId ?? null, kind: row.kind },
      run.data.projectId
    )
    if (snapshot) {
      finalRow = await repository.updateBrief(row.id, {
        snapshot,
        updatedAt: now(),
      })
    }
  }
  if (
    body.status !== undefined &&
    body.status !== existing.status &&
    ['completed', 'failed', 'superseded', 'canceled'].includes(body.status)
  ) {
    const { cascadeBriefTerminalSafely } =
      await import('./delivery.status-cascade.js')
    await cascadeBriefTerminalSafely(tenantId, finalRow.id)
  }
  return {
    data: {
      ...serializeBrief(finalRow),
      warnings,
      ...(completeness.data.length
        ? { missingSections: completeness.data[0].missingSections }
        : {}),
    },
    error: null,
  }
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
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  await repository.deleteBrief(existing.id)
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
    run.data.id,
    body.fromType,
    body.fromId
  )
  const toExists = await resolveNode(
    tenantId,
    run.data.id,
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
  options: { agentCaller?: boolean; actorUserId?: string | null } = {}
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
  const approval = await assertDecisionApprovalAllowed({
    projectId: run.data.projectId,
    status: body.status,
    executionId: body.executionId,
    agentCaller: options.agentCaller,
  })
  if (approval !== null) return { data: null, error: approval }
  if (body.status === 'superseded') {
    return {
      data: null,
      error: getError('projects/decision-transition-invalid', {
        params: { from: 'new', to: 'superseded' },
      }),
    }
  }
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
    decisionMarkdown: body.decisionMarkdown,
    rationaleMarkdown: body.rationaleMarkdown ?? '',
    contextMarkdown: body.contextMarkdown ?? '',
    alternatives: body.alternatives ?? [],
    consequencesMarkdown: body.consequencesMarkdown ?? '',
    verificationMarkdown: body.verificationMarkdown ?? '',
    status: body.status ?? 'proposed',
    decidedAt,
    decidedByUserId,
    decidedByExecutionId,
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
  return { data: serializeDecision(row), error: null }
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
  options: {
    agentCaller?: boolean
    actorUserId?: string | null
    systemActor?: boolean
  } = {}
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
  // Plan- and phase-scoped decisions have no Run to resolve or lock.
  let run: Awaited<ReturnType<typeof resolveEnabledRun>> | null = null
  if (existing.runId !== null) {
    run = await resolveEnabledRun(tenantId, existing.runId)
    if (run.error !== null) return run
    // A person may review a Decision after its Run has finished.
    const personReview =
      !body.executionId &&
      Object.keys(body).every((key) => key === 'status' || key === 'reviewNote')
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
  if (finalStatus === 'superseded') {
    const supersededById =
      body.supersededById !== undefined
        ? body.supersededById
        : existing.supersededById
    if (!supersededById) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'Superseding a decision requires supersededById.',
        }),
      }
    }
    const target = await repository.retrieveDecision(tenantId, supersededById)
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
  if (projectId) {
    const approval = await assertDecisionApprovalAllowed({
      projectId,
      status: body.status,
      executionId: body.executionId,
      agentCaller: options.agentCaller,
      systemActor: options.systemActor,
    })
    if (approval !== null) return { data: null, error: approval }
  }
  const noteText = body.reviewNote?.trim()
  const rationale = noteText
    ? `${existing.rationaleMarkdown.trimEnd()}${existing.rationaleMarkdown ? '\n\n' : ''}Review note: ${noteText}`
    : undefined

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
    (body.decisionMarkdown !== undefined &&
      body.decisionMarkdown !== existing.decisionMarkdown) ||
    (body.rationaleMarkdown !== undefined &&
      (body.rationaleMarkdown ?? '') !== existing.rationaleMarkdown) ||
    (body.contextMarkdown !== undefined &&
      body.contextMarkdown !== (existing.contextMarkdown ?? '')) ||
    (body.alternatives !== undefined &&
      JSON.stringify(body.alternatives) !==
        JSON.stringify(existing.alternatives ?? [])) ||
    (body.consequencesMarkdown !== undefined &&
      body.consequencesMarkdown !== (existing.consequencesMarkdown ?? '')) ||
    (body.verificationMarkdown !== undefined &&
      body.verificationMarkdown !== (existing.verificationMarkdown ?? ''))

  const revision = hasTextDiff
    ? {
        note: body.revisionNote ?? null,
        userId: options.actorUserId ?? null,
        executionId: body.executionId ?? null,
      }
    : undefined

  const row = await repository.updateDecision(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(body.decisionMarkdown !== undefined
      ? { decisionMarkdown: body.decisionMarkdown }
      : {}),
    ...(rationale !== undefined
      ? { rationaleMarkdown: rationale }
      : body.rationaleMarkdown !== undefined
        ? { rationaleMarkdown: body.rationaleMarkdown }
        : {}),
    ...(body.contextMarkdown !== undefined
      ? { contextMarkdown: body.contextMarkdown }
      : {}),
    ...(body.alternatives !== undefined
      ? { alternatives: body.alternatives }
      : {}),
    ...(body.consequencesMarkdown !== undefined
      ? { consequencesMarkdown: body.consequencesMarkdown }
      : {}),
    ...(body.verificationMarkdown !== undefined
      ? { verificationMarkdown: body.verificationMarkdown }
      : {}),
    ...(body.stepId !== undefined ? { stepId: body.stepId } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.supersededById !== undefined
      ? { supersededById: body.supersededById }
      : {}),
    ...decidedFields,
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

  return { data: serializeDecision(row), error: null }
}

export async function retrieveDecisionByNumber(
  organizationId: string,
  planId: string,
  numberText: string
): Promise<ServiceResult<SerializedDecision>> {
  const match = /^D?0*(\d+)$/i.exec(numberText.trim())
  if (!match) {
    return {
      data: null,
      error: getError('projects/decision-number-unknown', {
        params: { plan: planId, number: numberText },
      }),
    }
  }
  const decisionNumber = parseInt(match[1], 10)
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
