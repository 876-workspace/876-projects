import {
  findDeliveryHarness,
  findDeliveryModel,
  findDeliveryRoute,
  isDeliveryRouteForHarness,
} from '@876/projects/delivery-catalog'
import type { AcceptAgentExecutionInput } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as repository from './delivery.repository.js'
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
  SubmitReportBody,
  UpdateCheckBody,
  UpdateExecutionBody,
} from './delivery.schemas.js'
import { executionStatusSchema } from './delivery.schemas.js'
import {
  canTransitionExecution,
  executionLifecycleTimestamps,
} from './delivery.lifecycle.js'
import {
  serializeAgentExecution,
  type AgentExecutionRow,
  serializeVerificationCheck,
  type SerializedAgentExecution,
  type SerializedVerificationCheck,
} from './delivery.serializers.js'
import { reconcileExecutionArtifacts } from '../agent-capture/agent-capture.reconciliation-service.js'
import {
  attributeExecutionRuntime,
  isKnownHarnessRoute,
} from '../ai-catalog/index.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

const log = getLogger('delivery-executions')

const EXECUTION_STATUS_EVENTS = {
  running: 'execution.started',
  completed: 'execution.completed',
  failed: 'execution.failed',
  canceled: 'execution.canceled',
  'quota-exhausted': 'execution.quota-exhausted',
  killed: 'execution.killed',
} as const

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
  const visited = new Set([executionId])
  let ancestorId = parentExecutionId
  while (ancestorId) {
    if (visited.has(ancestorId))
      return getError('projects/execution-parent-cycle')
    visited.add(ancestorId)
    const ancestor = await repository.retrieveExecution(tenantId, ancestorId)
    if (!ancestor) return getError('projects/agent-execution-not-found')
    if (ancestor.runId !== runId)
      return getError('projects/execution-parent-run-mismatch')
    ancestorId = ancestor.parentExecutionId
  }
  return null
}

async function resolveScopedStep(
  tenantId: string,
  runId: string,
  stepId: string | null | undefined
) {
  if (stepId === null || stepId === undefined) return null
  const step = await repository.retrieveStep(tenantId, stepId)
  if (!step || step.runId !== runId)
    return getError('projects/implementation-step-not-found')
  return null
}

async function invalidExecutionRoute(
  harnessKey: string | null,
  routeKey: string | null
) {
  if (!harnessKey || !routeKey) return null
  if (!findDeliveryHarness(harnessKey) || !findDeliveryRoute(routeKey))
    return null
  if (isDeliveryRouteForHarness(harnessKey, routeKey)) return null
  // The registry may know mappings the frozen compiled catalogue lacks
  // (e.g. opencode + openrouter). Unknown identities always pass.
  if (await isKnownHarnessRoute(harnessKey, routeKey)) return null
  return getError('projects/invalid-execution-route')
}

async function resolveScopedBrief(
  tenantId: string,
  runId: string,
  briefId: string | null | undefined
) {
  if (briefId === null || briefId === undefined) return null
  const brief = await repository.retrieveBrief(tenantId, briefId)
  if (!brief || brief.runId !== runId)
    return getError('projects/implementation-brief-not-found')
  return null
}

export async function listExecutions(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedAgentExecution[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listExecutionsByRun(tenantId, run.data.id)
  return { data: rows.map(serializeAgentExecution), error: null }
}

export async function createExecution(
  organizationId: string,
  runId: string,
  body: CreateExecutionBody
): Promise<ServiceResult<SerializedAgentExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const stepError = await resolveScopedStep(tenantId, run.data.id, body.stepId)
  if (stepError !== null) return { data: null, error: stepError }
  const briefError = await resolveScopedBrief(
    tenantId,
    run.data.id,
    body.briefId
  )
  if (briefError !== null) return { data: null, error: briefError }
  const executionId = generateId('agentExecution')
  const parentError = await validateExecutionParent(
    tenantId,
    run.data.id,
    executionId,
    body.parentExecutionId
  )
  if (parentError) return { data: null, error: parentError }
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
    body.harnessKey ?? null,
    body.routeKey ?? null
  )
  if (routeError !== null) return { data: null, error: routeError }
  if (body.sourceRef) {
    const existing = await repository.retrieveExecutionBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (existing) {
      if (!sameExecutionIntent(existing, run.data.id, body))
        return {
          data: null,
          error: getError('projects/execution-source-conflict'),
        }
      await reconcileExecutionArtifacts(tenantId, existing)
      return { data: serializeAgentExecution(existing), error: null }
    }
  }
  const timestamp = now()
  const creationEvent = {
    id: generateId('deliveryEvent'),
    eventType: 'execution.created',
    actorType: 'system',
    metadata: { role: body.role },
    occurredAt: timestamp,
  }
  let row: Awaited<ReturnType<typeof repository.createExecution>>
  const modelProviderKey = body.modelKey
    ? (findDeliveryModel(body.modelKey)?.providerKey ?? null)
    : null
  const gatewayProviderKey = body.routeKey
    ? (findDeliveryRoute(body.routeKey)?.gatewayProviderKey ?? null)
    : null
  // Catalogue attribution never blocks creation: unknown models, harnesses,
  // and options resolve to null + observations, never errors.
  const attribution = await attributeExecutionRuntime(tenantId, {
    harnessKey: body.harnessKey ?? null,
    harnessVersion: body.harnessVersion ?? null,
    controllerHarnessKey: body.controllerHarnessKey ?? null,
    routeKey: body.routeKey ?? null,
    rawProfile: body.rawProfile ?? null,
    modelKey: body.modelKey ?? null,
    rawModelIdentifier: body.rawModelIdentifier ?? null,
    reasoningEffort: body.reasoningEffort ?? null,
    rawReasoningEffort: body.rawReasoningEffort ?? null,
    modelProviderKey,
    gatewayProviderKey,
    runtime: body.runtime ?? null,
  })
  try {
    row = await repository.createExecution({
      id: executionId,
      tenantId,
      runId: run.data.id,
      stepId: body.stepId ?? null,
      briefId: body.briefId ?? null,
      parentExecutionId: body.parentExecutionId ?? null,
      harnessSessionId: body.harnessSessionId ?? null,
      sourceRef: body.sourceRef ?? null,
      event: creationEvent,
      role: body.role,
      harnessKey: attribution.harnessKey,
      harnessVersion: attribution.harnessVersion,
      controllerHarnessKey: attribution.controllerHarnessKey,
      routeKey: attribution.routeKey,
      rawProfile: attribution.rawProfile,
      modelKey: attribution.modelKey,
      modelProviderKey,
      gatewayProviderKey,
      rawModelIdentifier: attribution.rawModelIdentifier,
      reasoningEffort: attribution.reasoningEffort,
      rawReasoningEffort: attribution.rawReasoningEffort,
      reasoningCanonical: attribution.reasoningCanonical,
      canonicalModelKey: attribution.canonicalModelKey,
      modelFamily: attribution.modelFamily,
      modelDeveloperOrgKey: attribution.modelDeveloperOrgKey,
      harnessOrgKey: attribution.harnessOrgKey,
      runtimeConfiguration: attribution.runtimeConfiguration,
      status: 'queued',
      startedAt: nullableToDbUnixSeconds(body.startedAt),
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  } catch (error) {
    if (!body.sourceRef || (error as { code?: unknown }).code !== 'P2002')
      throw error
    const raced = await repository.retrieveExecutionBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (!raced || !sameExecutionIntent(raced, run.data.id, body))
      return {
        data: null,
        error: getError('projects/execution-source-conflict'),
      }
    await reconcileExecutionArtifacts(tenantId, raced)
    return { data: serializeAgentExecution(raced), error: null }
  }
  if (!row) return { data: null, error: getError('projects/run-immutable') }
  if (body.usage) {
    try {
      await repository.upsertExecutionUsage({
        id: generateId('agentExecutionUsage'),
        tenantId,
        executionId: row.id,
        inputTokens: body.usage.inputTokens ?? null,
        cachedInputTokens: body.usage.cachedInputTokens ?? null,
        outputTokens: body.usage.outputTokens ?? null,
        reasoningTokens: body.usage.reasoningTokens ?? null,
        durationMs: body.usage.durationMs ?? null,
        reportedCost: body.usage.reportedCost ?? null,
        reportedCurrency: body.usage.reportedCurrency ?? null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    } catch (error) {
      log.warn(
        { err: error, executionId: row.id },
        'execution usage write failed'
      )
    }
  }
  await reconcileExecutionArtifacts(tenantId, row)
  return { data: serializeAgentExecution(row), error: null }
}

function sameExecutionIntent(
  execution: AgentExecutionRow,
  runId: string,
  body: CreateExecutionBody
) {
  const fields = [
    'stepId',
    'briefId',
    'parentExecutionId',
    'harnessSessionId',
    'harnessKey',
    'harnessVersion',
    'controllerHarnessKey',
    'routeKey',
    'rawProfile',
    'modelKey',
    'rawModelIdentifier',
    'reasoningEffort',
    'rawReasoningEffort',
  ] as const
  return (
    execution.runId === runId &&
    execution.role === body.role &&
    fields.every(
      (field) => (execution[field] ?? null) === (body[field] ?? null)
    )
  )
}

export async function retrieveExecution(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<SerializedAgentExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveExecution(tenantId, executionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  return { data: serializeAgentExecution(row), error: null }
}

export async function updateExecution(
  organizationId: string,
  executionId: string,
  body: UpdateExecutionBody
): Promise<ServiceResult<SerializedAgentExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const status = body.status ?? executionStatusSchema.parse(existing.status)
  if (
    !canTransitionExecution(
      executionStatusSchema.parse(existing.status),
      status
    )
  )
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
  const effectiveRouteKey =
    body.routeKey !== undefined ? body.routeKey : existing.routeKey
  const routeError = await invalidExecutionRoute(
    existing.harnessKey,
    effectiveRouteKey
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
  if (
    body.controllerHarnessKey !== undefined ||
    body.rawModelIdentifier !== undefined ||
    body.rawReasoningEffort !== undefined ||
    body.runtime !== undefined
  ) {
    reattribution = await attributeExecutionRuntime(tenantId, {
      harnessKey: existing.harnessKey,
      harnessVersion:
        body.harnessVersion !== undefined
          ? body.harnessVersion
          : existing.harnessVersion,
      controllerHarnessKey:
        body.controllerHarnessKey !== undefined
          ? body.controllerHarnessKey
          : ((existing as { controllerHarnessKey?: string | null })
              .controllerHarnessKey ?? null),
      routeKey: effectiveRouteKey,
      rawProfile:
        body.rawProfile !== undefined ? body.rawProfile : existing.rawProfile,
      modelKey: existing.modelKey,
      rawModelIdentifier:
        body.rawModelIdentifier !== undefined
          ? body.rawModelIdentifier
          : existing.rawModelIdentifier,
      reasoningEffort: existing.reasoningEffort,
      rawReasoningEffort:
        body.rawReasoningEffort !== undefined
          ? body.rawReasoningEffort
          : existing.rawReasoningEffort,
      modelProviderKey: existing.modelProviderKey,
      gatewayProviderKey: existing.gatewayProviderKey,
      runtime: body.runtime ?? null,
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
      ...(body.harnessVersion !== undefined
        ? { harnessVersion: body.harnessVersion }
        : {}),
      ...(body.controllerHarnessKey !== undefined
        ? { controllerHarnessKey: body.controllerHarnessKey }
        : {}),
      ...(body.routeKey !== undefined ? { routeKey: body.routeKey } : {}),
      ...(body.rawProfile !== undefined ? { rawProfile: body.rawProfile } : {}),
      ...(body.rawModelIdentifier !== undefined
        ? { rawModelIdentifier: body.rawModelIdentifier }
        : {}),
      ...(body.rawReasoningEffort !== undefined
        ? { rawReasoningEffort: body.rawReasoningEffort }
        : {}),
      ...(reattribution
        ? {
            reasoningCanonical: reattribution.reasoningCanonical,
            canonicalModelKey: reattribution.canonicalModelKey,
            modelFamily: reattribution.modelFamily,
            modelDeveloperOrgKey: reattribution.modelDeveloperOrgKey,
            harnessOrgKey: reattribution.harnessOrgKey,
            runtimeConfiguration: reattribution.runtimeConfiguration,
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
        ? { terminationReason: body.terminationReason }
        : {}),
      updatedAt: timestamp,
    },
    body.status !== undefined
      ? executionTransitionEvent(existing.status, status, timestamp)
      : null
  )
  if (!row)
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  if (body.usage) {
    try {
      await repository.upsertExecutionUsage({
        id: generateId('agentExecutionUsage'),
        tenantId,
        executionId: row.id,
        inputTokens: body.usage.inputTokens ?? null,
        cachedInputTokens: body.usage.cachedInputTokens ?? null,
        outputTokens: body.usage.outputTokens ?? null,
        reasoningTokens: body.usage.reasoningTokens ?? null,
        durationMs: body.usage.durationMs ?? null,
        reportedCost: body.usage.reportedCost ?? null,
        reportedCurrency: body.usage.reportedCurrency ?? null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    } catch (error) {
      log.warn(
        { err: error, executionId: row.id },
        'execution usage write failed'
      )
    }
  }
  return { data: serializeAgentExecution(row), error: null }
}

export async function submitExecutionReport(
  organizationId: string,
  executionId: string,
  body: SubmitReportBody
): Promise<ServiceResult<SerializedAgentExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  const status =
    body.status ??
    (body.reportOutcome === 'completed'
      ? 'completed'
      : body.reportOutcome === 'failed'
        ? 'failed'
        : body.reportOutcome === 'partial'
          ? 'running'
          : existing.status)
  const before = executionStatusSchema.parse(existing.status)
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
        ? { reportMarkdown: body.reportMarkdown }
        : {}),
      ...(body.reportSummary !== undefined
        ? { reportSummary: body.reportSummary }
        : {}),
      ...(body.reportOutcome !== undefined
        ? { reportOutcome: body.reportOutcome }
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
  return { data: serializeAgentExecution(row), error: null }
}

export async function acceptExecution(
  organizationId: string,
  executionId: string,
  actor: AcceptAgentExecutionInput = {}
): Promise<ServiceResult<SerializedAgentExecution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveExecution(tenantId, executionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  if (actor.acceptedByUserId && actor.acceptedByExecutionId)
    return { data: null, error: getError('projects/invalid-request') }
  const result = await repository.withExecutionAcceptanceWrite(
    tenantId,
    run.data.id,
    executionId,
    async (store) => {
      if (store.execution.accepted)
        return { data: serializeAgentExecution(store.execution), error: null }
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
      return { data: serializeAgentExecution(row), error: null }
    }
  )
  return (
    result ?? {
      data: null,
      error: getError('projects/agent-execution-not-found'),
    }
  )
}

export async function listChecks(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedVerificationCheck[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const rows = await repository.listChecksByRun(tenantId, run.data.id)
  return { data: rows.map(serializeVerificationCheck), error: null }
}

export async function createCheck(
  organizationId: string,
  runId: string,
  body: CreateCheckBody
): Promise<ServiceResult<SerializedVerificationCheck>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  if (body.agentExecutionId !== null && body.agentExecutionId !== undefined) {
    const execution = await repository.retrieveExecution(
      tenantId,
      body.agentExecutionId
    )
    if (!execution || execution.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/agent-execution-not-found'),
      }
  }
  const stepError = await resolveScopedStep(tenantId, run.data.id, body.stepId)
  if (stepError !== null) return { data: null, error: stepError }
  const briefError = await resolveScopedBrief(
    tenantId,
    run.data.id,
    body.briefId
  )
  if (briefError !== null) return { data: null, error: briefError }
  if (body.executionId !== null && body.executionId !== undefined) {
    const execution = await repository.retrieveExecution(
      tenantId,
      body.executionId
    )
    if (!execution || execution.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/agent-execution-not-found'),
      }
  }
  const timestamp = now()
  const row = await repository.createCheck({
    id: generateId('verificationCheck'),
    tenantId,
    runId: run.data.id,
    stepId: body.stepId ?? null,
    briefId: body.briefId ?? null,
    executionId: body.executionId ?? null,
    name: body.name,
    kind: body.kind,
    level: body.level ?? 'worker',
    command: body.command ?? '',
    status: body.status ?? 'pending',
    summary: body.summary ?? '',
    testCount: body.testCount ?? null,
    failureCount: body.failureCount ?? null,
    durationMs: body.durationMs ?? null,
    externalUrl: body.externalUrl ?? null,
    verifiedAt: nullableToDbUnixSeconds(body.verifiedAt),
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
    ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
    metadata: { kind: row.kind, level: row.level },
  })
  return { data: serializeVerificationCheck(row), error: null }
}

export async function retrieveCheck(
  organizationId: string,
  checkId: string
): Promise<ServiceResult<SerializedVerificationCheck>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveCheck(tenantId, checkId)
  if (!row)
    return {
      data: null,
      error: getError('projects/verification-check-not-found'),
    }
  return { data: serializeVerificationCheck(row), error: null }
}

export async function updateCheck(
  organizationId: string,
  checkId: string,
  body: UpdateCheckBody
): Promise<ServiceResult<SerializedVerificationCheck>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveCheck(tenantId, checkId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/verification-check-not-found'),
    }
  const run = await resolveRun(tenantId, existing.runId)
  if (run.error !== null) return run
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return { data: null, error: immutable }
  if (body.agentExecutionId !== null && body.agentExecutionId !== undefined) {
    const execution = await repository.retrieveExecution(
      tenantId,
      body.agentExecutionId
    )
    if (!execution || execution.runId !== run.data.id)
      return {
        data: null,
        error: getError('projects/agent-execution-not-found'),
      }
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
      ...resolveEventActor({ agentExecutionId: body.agentExecutionId }),
      metadata: { fromStatus: existing.status, toStatus: row.status },
    })
  return { data: serializeVerificationCheck(row), error: null }
}
