import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as repository from './reports.repository.js'
import type {
  CreateCapacityBody,
  ListCapacitiesQuery,
  UpdateCapacityBody,
} from './reports.schemas.js'
import {
  isDeletedRow,
  rangesOverlap,
  serializeCapacity,
  type SerializedCapacity,
  type SerializedCapacityTombstone,
} from './reports.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

type TenantResolution =
  | { tenant: { id: string }; error: null }
  | { tenant: null; error: ProjectsError }

async function resolveTenant(
  organizationId: string
): Promise<TenantResolution> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

export async function listCapacities(
  organizationId: string,
  query: ListCapacitiesQuery
): Promise<ServiceResult<SerializedCapacity[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const rows = await repository.listCapacities(resolved.tenant.id, {
    userId: query.userId,
  })
  return {
    data: rows.filter((row) => !isDeletedRow(row)).map(serializeCapacity),
    error: null,
  }
}

export async function createCapacity(
  organizationId: string,
  body: CreateCapacityBody
): Promise<ServiceResult<SerializedCapacity>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const existing = await repository.listCapacities(resolved.tenant.id, {
    userId: body.userId,
  })
  const candidate = {
    effectiveFrom: body.effectiveFrom,
    effectiveTo: body.effectiveTo ?? null,
  }
  for (const row of existing) {
    if (isDeletedRow(row)) continue
    if (
      rangesOverlap(candidate, {
        effectiveFrom: Number(row.effectiveFrom),
        effectiveTo:
          row.effectiveTo === null || row.effectiveTo === undefined
            ? null
            : Number(row.effectiveTo),
      })
    )
      return { data: null, error: getError('projects/capacity-overlap') }
  }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createCapacity({
    id: generateId('memberCapacity'),
    tenantId: resolved.tenant.id,
    userId: body.userId,
    minutesPerWeek: body.minutesPerWeek,
    effectiveFrom: toDbUnixSeconds(body.effectiveFrom),
    effectiveTo: nullableToDbUnixSeconds(body.effectiveTo),
    createdAt: now,
    updatedAt: now,
  })
  return { data: serializeCapacity(row), error: null }
}

export async function updateCapacity(
  organizationId: string,
  capacityId: string,
  body: UpdateCapacityBody
): Promise<ServiceResult<SerializedCapacity>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const current = await repository.retrieveCapacity(
    resolved.tenant.id,
    capacityId
  )
  if (!current)
    return { data: null, error: getError('projects/capacity-not-found') }

  const merged = {
    minutesPerWeek: body.minutesPerWeek ?? current.minutesPerWeek,
    effectiveFrom: body.effectiveFrom ?? Number(current.effectiveFrom),
    effectiveTo:
      body.effectiveTo !== undefined
        ? body.effectiveTo
        : current.effectiveTo === null || current.effectiveTo === undefined
          ? null
          : Number(current.effectiveTo),
  }
  if (merged.effectiveTo !== null && merged.effectiveTo <= merged.effectiveFrom)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'effectiveTo',
        description: 'effectiveTo must be after effectiveFrom.',
      }),
    }

  const siblings = await repository.listCapacities(resolved.tenant.id, {
    userId: current.userId,
  })
  for (const row of siblings) {
    if (row.id === current.id || isDeletedRow(row)) continue
    if (
      rangesOverlap(merged, {
        effectiveFrom: Number(row.effectiveFrom),
        effectiveTo:
          row.effectiveTo === null || row.effectiveTo === undefined
            ? null
            : Number(row.effectiveTo),
      })
    )
      return { data: null, error: getError('projects/capacity-overlap') }
  }

  const row = await repository.updateCapacity(current.id, {
    minutesPerWeek: merged.minutesPerWeek,
    effectiveFrom: toDbUnixSeconds(merged.effectiveFrom),
    effectiveTo: nullableToDbUnixSeconds(merged.effectiveTo),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeCapacity(row), error: null }
}

export async function removeCapacity(
  organizationId: string,
  capacityId: string
): Promise<ServiceResult<SerializedCapacityTombstone>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const current = await repository.retrieveCapacity(
    resolved.tenant.id,
    capacityId
  )
  if (!current)
    return { data: null, error: getError('projects/capacity-not-found') }
  const now = toDbUnixSeconds(nowUnixSeconds())
  await repository.softDeleteCapacity(current.id, {
    deletedAt: now,
    deletedBy: null,
    deletionReason: null,
    updatedAt: now,
  })
  return {
    data: {
      object: 'projects.member-capacity',
      id: current.id,
      deleted: true,
    },
    error: null,
  }
}
