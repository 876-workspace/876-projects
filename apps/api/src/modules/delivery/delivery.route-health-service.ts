import {
  agentRouteHealthSchema,
  buildRouteHealthScopeKey,
  sanitizeRouteHealthDetail,
  type AgentRouteHealth,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { DelegationCallerPrincipal } from './delivery.managed-delegation-service.js'
import * as repository from './delivery.repository.js'
import type {
  ListRouteHealthQueryParams,
  UpsertRouteHealthBody,
} from './delivery.schemas.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import { produceRouteHealthNotices } from './delivery.notice-service.js'

export function serializeRouteHealth(
  row: repository.AgentRouteHealthRow
): AgentRouteHealth {
  return agentRouteHealthSchema.parse({
    id: row.id,
    tenantId: row.tenantId,
    scopeKey: row.scopeKey,
    harnessKey: row.harnessKey,
    accountRef: row.accountRef,
    model: row.model,
    bucket: row.bucket,
    status: row.status,
    reason: row.reason,
    resetAt: nullableFromDbUnixSeconds(row.resetAt),
    detail: row.detail,
    observedAt: fromDbUnixSeconds(row.observedAt),
    observedByExecutionId: row.observedByExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

function resolveScope(body: UpsertRouteHealthBody) {
  const accountRef =
    body.accountRef?.trim() && body.accountRef.trim() !== '*'
      ? body.accountRef.trim()
      : null
  const model =
    body.model?.trim() && body.model.trim() !== '*' ? body.model.trim() : null
  const bucket =
    body.bucket?.trim() && body.bucket.trim() !== '*' ? body.bucket.trim() : null
  if (
    accountRef?.includes('|') ||
    model?.includes('|') ||
    bucket?.includes('|')
  )
    return null
  const harnessKey = body.harnessKey
  return {
    scopeKey: buildRouteHealthScopeKey({
      harnessKey,
      accountRef,
      model,
      bucket,
    }),
    harnessKey,
    accountRef,
    model,
    bucket,
  }
}

export async function upsertRouteHealth(
  organizationId: string,
  body: UpsertRouteHealthBody,
  callerPrincipal?: DelegationCallerPrincipal | null,
  currentUnixSeconds: number = nowUnixSeconds()
): Promise<ServiceResult<AgentRouteHealth>> {
  if (
    callerPrincipal &&
    body.observedByExecutionId &&
    body.observedByExecutionId !== callerPrincipal.executionId
  ) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const scope = resolveScope(body)
  if (!scope) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'accountRef',
        description: 'accountRef and model must not contain "|".',
      }),
    }
  }

  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const observedByExecutionId =
    body.observedByExecutionId !== undefined
      ? body.observedByExecutionId
      : (callerPrincipal?.executionId ?? null)

  if (observedByExecutionId) {
    const execution = await repository.retrieveExecution(
      tenantId,
      observedByExecutionId
    )
    if (!execution) {
      return { data: null, error: getError('projects/execution-not-found') }
    }
  }

  const timestamp = toDbUnixSeconds(currentUnixSeconds)
  const observedAt =
    body.observedAt !== undefined ? toDbUnixSeconds(body.observedAt) : timestamp
  const resetAt =
    body.status === 'healthy' || body.reason === 'auth'
      ? null
      : body.resetAt !== undefined && body.resetAt !== null
        ? toDbUnixSeconds(body.resetAt)
        : null
  const detail =
    body.detail !== undefined ? sanitizeRouteHealthDetail(body.detail) : null

  const existing = await repository.findRouteHealthByScopeKey(
    tenantId,
    scope.scopeKey
  )

  const row = await repository.upsertRouteHealth({
    id: generateId('agentRouteHealth'),
    tenantId,
    scopeKey: scope.scopeKey,
    harnessKey: scope.harnessKey,
    accountRef: scope.accountRef,
    model: scope.model,
    bucket: scope.bucket,
    status: body.status,
    reason: body.reason ?? null,
    resetAt,
    detail,
    observedAt,
    observedByExecutionId,
    createdAt: timestamp,
    updatedAt: timestamp,
    preserveReason: body.status === 'healthy' && body.reason === undefined,
    preserveDetail: body.status === 'healthy' && body.detail === undefined,
  })

  if (body.status === 'healthy' && scope.bucket && !scope.model) {
    await repository.clearBucketRouteSuspensions({
      tenantId,
      harnessKey: scope.harnessKey,
      accountRef: scope.accountRef,
      bucket: scope.bucket,
      now: timestamp,
      excludeScopeKey: scope.scopeKey,
    })
  }

  if ((!existing || existing.status !== body.status) &&
    !(observedByExecutionId && body.status === 'suspended' && (body.reason === 'quota' || body.reason === 'auth'))) {
    await produceRouteHealthNotices({
      tenantId,
      scopeKey: scope.scopeKey,
      harnessKey: scope.harnessKey,
      accountRef: scope.accountRef,
      model: scope.model,
      status: body.status,
      reason: row.reason,
      resetAt: row.resetAt,
      timestamp,
    })
  }

  return { data: serializeRouteHealth(row), error: null }
}

export async function listRouteHealth(
  organizationId: string,
  query: ListRouteHealthQueryParams = {},
  currentUnixSeconds: number = nowUnixSeconds()
): Promise<ServiceResult<AgentRouteHealth[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const active = query.active ?? true
  const harnessKey = query.harness
  const rows = await repository.listRouteHealth(tenantId, {
    active,
    ...(harnessKey ? { harnessKey } : {}),
    nowSeconds: toDbUnixSeconds(currentUnixSeconds),
  })

  return {
    data: rows.map(serializeRouteHealth),
    error: null,
  }
}
