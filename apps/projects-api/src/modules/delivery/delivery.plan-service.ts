import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { emitDeliveryEvent, resolveEventActor } from './delivery.event-write.js'
import * as repository from './delivery.repository.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
  validateAgentExecution,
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
  serializeImplementationBrief,
  serializeImplementationDecision,
  serializeImplementationDependency,
  serializeImplementationStep,
  type ImplementationDependencyRow,
  type SerializedImplementationBrief,
  type SerializedImplementationDecision,
  type SerializedImplementationDependency,
  type SerializedImplementationStep,
} from './delivery.serializers.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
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
): Promise<ServiceResult<SerializedImplementationStep[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listStepsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeImplementationStep), error: null }
}

export async function createStep(
  organizationId: string,
  runId: string,
  body: CreateStepBody
): Promise<ServiceResult<SerializedImplementationStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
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
      return { data: serializeImplementationStep(bySourceRef), error: null }
    }
  }
  const row = await repository.createStep({
    id: generateId('implementationStep'),
    tenantId,
    runId: run.data.id,
    key: body.key,
    title: body.title,
    descriptionMarkdown: body.descriptionMarkdown ?? '',
    status: body.status ?? 'planned',
    kind: body.kind ?? null,
    goalMarkdown: body.goalMarkdown ?? null,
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
    ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
  })
  return { data: serializeImplementationStep(row), error: null }
}

export async function retrieveStep(
  organizationId: string,
  stepId: string
): Promise<ServiceResult<SerializedImplementationStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveStep(tenantId, stepId)
  if (!row)
    return {
      data: null,
      error: getError('projects/implementation-step-not-found'),
    }
  return { data: serializeImplementationStep(row), error: null }
}

export async function updateStep(
  organizationId: string,
  stepId: string,
  body: UpdateStepBody
): Promise<ServiceResult<SerializedImplementationStep>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveStep(tenantId, stepId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/implementation-step-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const row = await repository.updateStep(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.descriptionMarkdown !== undefined
      ? { descriptionMarkdown: body.descriptionMarkdown }
      : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(body.goalMarkdown !== undefined
      ? { goalMarkdown: body.goalMarkdown }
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
      ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })
  return { data: serializeImplementationStep(row), error: null }
}

export async function deleteStep(
  organizationId: string,
  stepId: string
): Promise<
  ServiceResult<{
    object: 'projects.implementation-step'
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
      error: getError('projects/implementation-step-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  if ((await repository.deleteStep(existing.id)) === false)
    return { data: null, error: getError('projects/run-immutable') }
  return {
    data: {
      object: 'projects.implementation-step',
      id: stepId,
      deleted: true,
    },
    error: null,
  }
}

export async function listBriefs(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedImplementationBrief[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listBriefsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeImplementationBrief), error: null }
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
      error: getError('projects/implementation-step-not-found'),
    }
  return { data: { id: step.id }, error: null }
}

export async function createBrief(
  organizationId: string,
  runId: string,
  body: CreateBriefBody
): Promise<ServiceResult<SerializedImplementationBrief>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const step = await resolveBriefStep(tenantId, run.data.id, body.stepId)
  if (step.error !== null) return step
  const timestamp = now()
  const existing = await repository.listBriefsByRun(tenantId, run.data.id)
  let predecessor: Awaited<ReturnType<typeof repository.retrieveBrief>> = null
  if (body.predecessorBriefId) {
    predecessor = await repository.retrieveBrief(
      tenantId,
      body.predecessorBriefId
    )
    if (!predecessor || predecessor.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/implementation-brief-not-found'),
      }
    if (!body.lineageKind)
      return {
        data: null,
        error: getError('projects/implementation-brief-lineage-invalid'),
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
          error: getError('projects/implementation-brief-lineage-invalid'),
        }
    }
  } else if (body.lineageKind || body.continuationReason) {
    return {
      data: null,
      error: getError('projects/implementation-brief-lineage-invalid'),
    }
  }
  const row = await repository.createBrief({
    id: generateId('implementationBrief'),
    tenantId,
    runId: run.data.id,
    stepId: step.data?.id ?? null,
    key: body.key,
    title: body.title,
    bodyMarkdown: body.bodyMarkdown,
    goal: body.goal ?? null,
    predecessorBriefId: predecessor?.id ?? null,
    lineageKind: body.lineageKind ?? null,
    continuationReason: body.continuationReason ?? null,
    issuedAt: body.status && body.status !== 'draft' ? timestamp : null,
    authorExecutionId: body.agentExecutionId ?? null,
    status: body.status ?? 'draft',
    scopePaths: body.scopePaths ?? [],
    forbiddenPaths: body.forbiddenPaths ?? [],
    recommendedCapability: body.recommendedCapability ?? null,
    position: body.position ?? existing.length,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  if (predecessor && body.lineageKind === 'replacement')
    await repository.updateBrief(predecessor.id, {
      status: 'superseded',
      closedAt: timestamp,
      updatedAt: timestamp,
    })
  await emitDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: run.data.id,
    subjectType: 'brief',
    subjectId: row.id,
    stepId: row.stepId,
    briefId: row.id,
    eventType: 'brief.created',
    ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
  })
  return { data: serializeImplementationBrief(row), error: null }
}

export async function retrieveBrief(
  organizationId: string,
  briefId: string
): Promise<ServiceResult<SerializedImplementationBrief>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveBrief(tenantId, briefId)
  if (!row)
    return {
      data: null,
      error: getError('projects/implementation-brief-not-found'),
    }
  return { data: serializeImplementationBrief(row), error: null }
}

export async function updateBrief(
  organizationId: string,
  briefId: string,
  body: UpdateBriefBody
): Promise<ServiceResult<SerializedImplementationBrief>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveBrief(tenantId, briefId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/implementation-brief-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const started = await repository.briefHasRunningExecution(
    tenantId,
    existing.id
  )
  const contentChanged =
    (body.bodyMarkdown !== undefined &&
      body.bodyMarkdown !== existing.bodyMarkdown) ||
    (body.goal !== undefined && body.goal !== existing.goal) ||
    (body.scopePaths !== undefined &&
      JSON.stringify(body.scopePaths) !== JSON.stringify(existing.scopePaths))
  if (started && contentChanged)
    return {
      data: null,
      error: getError('projects/implementation-brief-immutable'),
    }
  if (body.stepId !== undefined) {
    const step = await resolveBriefStep(tenantId, run.data.id, body.stepId)
    if (step.error !== null) return step
  }
  const row = await repository.updateBrief(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.bodyMarkdown !== undefined
      ? { bodyMarkdown: body.bodyMarkdown }
      : {}),
    ...(body.goal !== undefined ? { goal: body.goal } : {}),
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
    ...(body.status === 'dispatched' && existing.status !== 'dispatched'
      ? { issuedAt: now() }
      : {}),
    ...(['completed', 'superseded', 'canceled'].includes(body.status ?? '') &&
    !existing.closedAt
      ? { closedAt: now() }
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
      ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
    })
  return { data: serializeImplementationBrief(row), error: null }
}

export async function deleteBrief(
  organizationId: string,
  briefId: string
): Promise<
  ServiceResult<{
    object: 'projects.implementation-brief'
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
      error: getError('projects/implementation-brief-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  await repository.deleteBrief(existing.id)
  return {
    data: {
      object: 'projects.implementation-brief',
      id: briefId,
      deleted: true,
    },
    error: null,
  }
}

export async function listDependencies(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedImplementationDependency[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listDependenciesByRun(tenantId, run.data.id)
  return { data: rows.map(serializeImplementationDependency), error: null }
}

export async function createDependency(
  organizationId: string,
  runId: string,
  body: CreateDependencyBody
): Promise<ServiceResult<SerializedImplementationDependency>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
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
  const edges: ImplementationDependencyRow[] =
    await repository.listDependenciesByRun(tenantId, run.data.id)
  if (
    wouldCreateCycle(edges, body.fromType, body.fromId, body.toType, body.toId)
  )
    return { data: null, error: getError('projects/dependency-cycle') }
  const row = await repository.createDependency({
    id: generateId('implementationDependency'),
    tenantId,
    runId: run.data.id,
    fromType: body.fromType,
    fromId: body.fromId,
    toType: body.toType,
    toId: body.toId,
    createdAt: now(),
  })
  return { data: serializeImplementationDependency(row), error: null }
}

export async function deleteDependency(
  organizationId: string,
  dependencyId: string
): Promise<
  ServiceResult<{
    object: 'projects.implementation-dependency'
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
      error: getError('projects/implementation-dependency-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  await repository.deleteDependency(existing.id)
  return {
    data: {
      object: 'projects.implementation-dependency',
      id: dependencyId,
      deleted: true,
    },
    error: null,
  }
}

export async function listDecisions(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedImplementationDecision[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listDecisionsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeImplementationDecision), error: null }
}

export async function createDecision(
  organizationId: string,
  runId: string,
  body: CreateDecisionBody
): Promise<ServiceResult<SerializedImplementationDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveEnabledRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  if (body.stepId !== null && body.stepId !== undefined) {
    const step = await repository.retrieveStep(tenantId, body.stepId)
    if (!step || step.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/implementation-step-not-found'),
      }
  }
  const timestamp = now()
  const row = await repository.createDecision({
    id: generateId('implementationDecision'),
    tenantId,
    runId: run.data.id,
    stepId: body.stepId ?? null,
    title: body.title,
    kind: body.kind,
    createdByExecutionId: body.agentExecutionId ?? null,
    decisionMarkdown: body.decisionMarkdown,
    rationaleMarkdown: body.rationaleMarkdown ?? '',
    status: body.status ?? 'proposed',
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
    ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
  })
  return { data: serializeImplementationDecision(row), error: null }
}

export async function retrieveDecision(
  organizationId: string,
  decisionId: string
): Promise<ServiceResult<SerializedImplementationDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveDecision(tenantId, decisionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/implementation-decision-not-found'),
    }
  return { data: serializeImplementationDecision(row), error: null }
}

export async function updateDecision(
  organizationId: string,
  decisionId: string,
  body: UpdateDecisionBody
): Promise<ServiceResult<SerializedImplementationDecision>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveDecision(tenantId, decisionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/implementation-decision-not-found'),
    }
  const run = await resolveEnabledRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const attribution = await validateAgentExecution(
    tenantId,
    run.data.id,
    body.agentExecutionId
  )
  if (attribution !== null) return { data: null, error: attribution }
  if (body.stepId !== undefined && body.stepId !== null) {
    const step = await repository.retrieveStep(tenantId, body.stepId)
    if (!step || step.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/implementation-step-not-found'),
      }
  }
  if (
    (body.status === 'superseded' ||
      (body.status === undefined && existing.status === 'superseded')) &&
    body.supersededById !== undefined &&
    body.supersededById !== null
  ) {
    const target = await repository.retrieveDecision(
      tenantId,
      body.supersededById
    )
    if (!target || target.runId !== run.data.id || target.id === existing.id)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'A decision can only be superseded by another decision in the same run.',
        }),
      }
  }
  if (
    body.status === 'superseded' &&
    body.supersededById === undefined &&
    existing.supersededById === null
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Superseding a decision requires supersededById.',
      }),
    }
  const row = await repository.updateDecision(existing.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(body.decisionMarkdown !== undefined
      ? { decisionMarkdown: body.decisionMarkdown }
      : {}),
    ...(body.rationaleMarkdown !== undefined
      ? { rationaleMarkdown: body.rationaleMarkdown }
      : {}),
    ...(body.stepId !== undefined ? { stepId: body.stepId } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.supersededById !== undefined
      ? { supersededById: body.supersededById }
      : {}),
    updatedAt: now(),
  })
  const decisionEvent =
    body.status === 'accepted' ||
    body.status === 'rejected' ||
    body.status === 'superseded'
      ? (`decision.${body.status}` as const)
      : null
  if (decisionEvent && body.status !== existing.status)
    await emitDeliveryEvent(tenantId, {
      projectId: run.data.projectId,
      issueId: run.data.issueId,
      runId: run.data.id,
      subjectType: 'decision',
      subjectId: row.id,
      stepId: row.stepId,
      eventType: decisionEvent,
      ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })
  return { data: serializeImplementationDecision(row), error: null }
}
