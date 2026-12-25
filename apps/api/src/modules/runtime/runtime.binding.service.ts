import {
  decideBindingClaim,
  isUnboundEventEligible,
  type RuntimeSessionBinding,
} from '@876/projects/runtime/binding'
import { getError } from '../../http/errors.js'
import {
  tenantFieldError,
  withErrorField,
  type ServiceResult,
} from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
} from '../delivery/index.js'
import * as repository from './runtime.repository.js'
import {
  observerCoverageInputs,
  seedClaimCoverage,
} from './runtime.projection.service.js'
import {
  serializeRuntimeBinding,
  type SerializedRuntimeBinding,
} from './runtime.serializers.js'
import type { ClaimBindingBody } from './runtime.schemas.js'
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'

function toBindingContract(
  organizationId: string,
  row: repository.RuntimeSessionBindingRow
): RuntimeSessionBinding {
  return {
    id: row.id,
    organizationId,
    projectId: row.projectId,
    externalSessionId: row.externalSessionId,
    harnessSessionId: row.harnessSessionId,
    executionId: row.executionId,
    bindingGeneration: row.bindingGeneration,
    observerInstanceId: row.observerInstanceId,
    machineId: row.machineId ?? null,
    harnessVersion: row.harnessVersion ?? null,
    boundAt: Number(row.boundAt),
    endedAt: row.endedAt === null ? null : Number(row.endedAt),
  }
}

/**
 * Resolve the live binding for ingest, creating generation zero when
 * the observer has never bound this native session. Ingest binds
 * against the native session; the Execution claim comes later.
 */
export async function resolveIngestBinding(
  tenantId: string,
  observer: Pick<
    repository.RuntimeObserverRow,
    'id' | 'harnessKey' | 'harnessVersion' | 'stoppedAt'
  >,
  projectId: string | null,
  externalSessionId: string,
  identity?: {
    machineId?: string | null
    harnessVersion?: string | null
  }
): Promise<repository.RuntimeSessionBindingRow | null> {
  const nowSeconds = nowUnixSeconds()
  if (observer.stoppedAt !== null) return null
  const observerInstanceId = observer.id
  const machineId = identity?.machineId ?? null
  const harnessVersion =
    identity?.harnessVersion ?? observer.harnessVersion ?? null
  const current = await repository.findLatestBinding(
    tenantId,
    externalSessionId,
    observer.harnessKey
  )
  if (
    current &&
    current.endedAt === null &&
    current.observerInstanceId === observerInstanceId
  ) {
    const nextMachineId = machineId ?? current.machineId ?? null
    const nextHarnessVersion = harnessVersion ?? current.harnessVersion ?? null
    if (
      nextMachineId !== (current.machineId ?? null) ||
      nextHarnessVersion !== (current.harnessVersion ?? null)
    ) {
      await repository.updateBindingIdentity(
        tenantId,
        current.id,
        nextMachineId,
        nextHarnessVersion
      )
      return {
        ...current,
        machineId: nextMachineId,
        harnessVersion: nextHarnessVersion,
      }
    }
    return current
  }

  return repository.createBinding({
    id: generateId('runtimeSessionBinding'),
    tenantId,
    projectId,
    externalSessionId,
    harnessSessionId: null,
    executionId: null,
    bindingGeneration: current ? current.bindingGeneration + 1 : 0,
    observerInstanceId,
    machineId,
    harnessVersion,
    boundAt: toDbUnixSeconds(nowSeconds),
    endedAt: null,
  })
}

/**
 * Latest binding generation for one execution, regardless of liveness.
 * Admission gates read through this instead of reaching into the
 * module's repository.
 */
export async function findBindingByExecution(
  tenantId: string,
  executionId: string
): Promise<repository.RuntimeSessionBindingRow | null> {
  return repository.findBindingByExecution(tenantId, executionId)
}

/**
 * One live binding per execution: a re-attach from a new native session
 * (worker respawn) ends the superseded binding. History is preserved
 * via endedAt; nothing is rewritten.
 */
export async function endSupersededExecutionBinding(
  tenantId: string,
  executionId: string,
  nativeSessionId: string
): Promise<void> {
  const live = await repository.findBindingByExecution(tenantId, executionId)
  if (
    live &&
    live.endedAt === null &&
    live.externalSessionId !== nativeSessionId
  ) {
    await repository.endBinding(
      tenantId,
      live.id,
      toDbUnixSeconds(nowUnixSeconds())
    )
  }
}

export type ClaimBindingResult = {
  binding: SerializedRuntimeBinding
  reused: boolean
  associatedEvents: number
  associatedTurns: number
  associatedItems: number
}

/**
 * Claim a native session for a Projects Execution. The execution must
 * exist in-tenant and belong to the binding's project; the claim mints
 * a new immutable generation and associates eligible unbound events
 * without rewriting their source identity.
 */
export async function claimBindingForExecution(
  organizationId: string,
  externalSessionId: string,
  body: ClaimBindingBody,
  fallbackHarnessKey?: string
): Promise<ServiceResult<ClaimBindingResult>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return {
      data: null,
      error: tenantFieldError(tenantResolution.error, organizationId),
    }
  const tenantId = tenantResolution.data.id

  const execution = await retrieveExecution(organizationId, body.executionId)
  if (execution.error !== null)
    return {
      data: null,
      error: withErrorField(
        execution.error,
        'executionId',
        `executionId "${body.executionId}" was not found.`
      ),
    }
  const run = await retrieveRun(organizationId, execution.data.runId)
  if (run.error !== null)
    return {
      data: null,
      error: withErrorField(
        run.error,
        'executionId',
        `Run "${execution.data.runId}" for executionId "${body.executionId}" was not found.`
      ),
    }
  const harnessKey = execution.data.harnessKey ?? fallbackHarnessKey ?? null
  if (harnessKey == null)
    return {
      data: null,
      error: getError('projects/runtime-binding-invalid', {
        param: 'executionId',
        message: `executionId "${body.executionId}" has no harnessKey and cannot claim a runtime binding.`,
        description: 'Execution is missing harnessKey.',
      }),
    }

  const current = await repository.findLatestBinding(
    tenantId,
    externalSessionId,
    harnessCatalogKey(harnessKey)
  )
  if (current?.projectId != null && current.projectId !== run.data.projectId)
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied', {
        param: 'executionId',
        message: `executionId "${body.executionId}" belongs to project "${run.data.projectId}", which differs from session binding project "${current.projectId}".`,
        description:
          'Execution project does not match the native session binding project.',
      }),
    }
  const nowSeconds = nowUnixSeconds()
  const decision = decideBindingClaim({
    now: nowSeconds,
    externalSessionId,
    harnessSessionId: body.harnessSessionId ?? null,
    executionId: body.executionId,
    current: current ? toBindingContract(organizationId, current) : null,
  })
  if (decision.action === 'reject') {
    const param =
      decision.reason === 'binding-session-mismatch'
        ? 'externalSessionId'
        : 'executionId'
    const message =
      param === 'externalSessionId'
        ? `externalSessionId "${externalSessionId}" does not match the current runtime binding.`
        : `executionId "${body.executionId}" conflicts with existing live execution "${current?.executionId}" on externalSessionId "${externalSessionId}".`
    return {
      data: null,
      error: getError('projects/runtime-binding-invalid', {
        param,
        message,
        description: message,
      }),
    }
  }
  if (decision.action === 'reuse') {
    const nextMachineId = body.machineId ?? current!.machineId ?? null
    const nextHarnessVersion =
      body.harnessVersion ?? current!.harnessVersion ?? null
    let bindingRow = current!
    if (
      nextMachineId !== (current!.machineId ?? null) ||
      nextHarnessVersion !== (current!.harnessVersion ?? null)
    ) {
      await repository.updateBindingIdentity(
        tenantId,
        current!.id,
        nextMachineId,
        nextHarnessVersion
      )
      bindingRow = {
        ...current!,
        machineId: nextMachineId,
        harnessVersion: nextHarnessVersion,
      }
    }
    return {
      data: {
        binding: serializeRuntimeBinding(bindingRow),
        reused: true,
        associatedEvents: 0,
        associatedTurns: 0,
        associatedItems: 0,
      },
      error: null,
    }
  }

  const observerInstanceId = current?.observerInstanceId
  if (!observerInstanceId)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found', {
        param: 'externalSessionId',
        message: `No live observer found for externalSessionId "${externalSessionId}".`,
        description: `No live observer instance exists for externalSessionId ${externalSessionId}.`,
      }),
    }
  const observer = await repository.retrieveObserver(
    tenantId,
    observerInstanceId
  )
  const timestamp = toDbUnixSeconds(nowSeconds)
  const created = await repository.createBinding({
    id: generateId('runtimeSessionBinding'),
    tenantId,
    projectId: run.data.projectId,
    externalSessionId,
    harnessSessionId:
      body.harnessSessionId ?? current?.harnessSessionId ?? null,
    executionId: body.executionId,
    bindingGeneration: decision.bindingGeneration,
    observerInstanceId,
    machineId: body.machineId ?? current?.machineId ?? null,
    harnessVersion:
      body.harnessVersion ??
      observer?.harnessVersion ??
      current?.harnessVersion ??
      null,
    boundAt: timestamp,
    endedAt: null,
  })
  if (!created)
    return {
      data: null,
      error: getError('projects/runtime-binding-invalid', {
        param: 'executionId',
        message: `executionId "${body.executionId}" could not create a runtime session binding.`,
        description: 'Runtime session binding insert returned null.',
      }),
    }

  const createdContract = toBindingContract(organizationId, created)
  const unbound = current
    ? await repository.listUnboundEvents(
        tenantId,
        externalSessionId,
        current.bindingGeneration
      )
    : []
  const eligible = unbound.filter((event) =>
    isUnboundEventEligible(
      {
        externalSessionId: event.externalSessionId,
        bindingGeneration: event.bindingGeneration,
        occurredAt: Number(event.occurredAt),
      },
      { ...createdContract, bindingGeneration: current!.bindingGeneration },
      nowSeconds
    )
  )
  const associatedEvents =
    eligible.length > 0
      ? await repository.attachEventsToExecution(
          tenantId,
          externalSessionId,
          current!.bindingGeneration,
          body.executionId,
          eligible.map((event) => event.id)
        )
      : 0
  const associatedTurns = current
    ? await repository.attachTurnsToExecution(
        tenantId,
        externalSessionId,
        current.bindingGeneration,
        body.executionId
      )
    : 0
  const associatedItems = current
    ? await repository.attachItemsToExecution(
        tenantId,
        externalSessionId,
        current.bindingGeneration,
        body.executionId
      )
    : 0

  if (observer) {
    const coverage = observerCoverageInputs(observer)
    await seedClaimCoverage(
      tenantId,
      body.executionId,
      coverage.expectedClasses,
      coverage.observedClasses,
      observer.health === 'starting'
    )
  }

  return {
    data: {
      binding: serializeRuntimeBinding(created),
      reused: false,
      associatedEvents,
      associatedTurns,
      associatedItems,
    },
    error: null,
  }
}
