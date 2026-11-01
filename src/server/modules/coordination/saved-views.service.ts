import {
  savedViewFilterSchemaFor,
  type SavedViewSubjectType,
} from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  CreateSavedViewBody,
  ListSavedViewsQuery,
  UpdateSavedViewBody,
} from './coordination.schemas.js'
import * as repository from './coordination.repository.js'
import type { ServiceResult } from './coordination.service.js'
import {
  serializeSavedView,
  type SerializedSavedView,
} from './coordination.serializers.js'
import { resolveSubject } from './coordination.subject.js'
import { tenantFor } from './coordination.tenant.js'
import {
  canEditProjects,
  type CoordinationViewer,
} from './coordination.viewer.js'
import type { Tombstone } from './status-updates.service.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function forbidden(description: string): ProjectsError {
  return getError('projects/forbidden', { description })
}

function validateFilters(
  subjectType: SavedViewSubjectType,
  filters: unknown
): { filters: unknown; error: null } | { filters: null; error: ProjectsError } {
  const parsed = savedViewFilterSchemaFor(subjectType).safeParse(filters)
  if (parsed.success) return { filters: parsed.data, error: null }
  return {
    filters: null,
    error: getError('projects/invalid-request', {
      param: 'filters',
      description: `Invalid ${subjectType} filters: ${parsed.error.issues[0]?.message ?? 'unknown'}.`,
    }),
  }
}

/** Scope handling, one switch like `resolveSubject`. */
async function resolveScope(
  tenantId: string,
  scopeType: CreateSavedViewBody['scopeType'],
  scopeId: string | null | undefined
): Promise<
  | { scopeId: string | null; error: null }
  | { scopeId: null; error: ProjectsError }
> {
  switch (scopeType) {
    case 'tenant':
      if (scopeId)
        return {
          scopeId: null,
          error: getError('projects/invalid-request', {
            param: 'scopeId',
            description: 'A tenant-wide view has no scopeId.',
          }),
        }
      return { scopeId: null, error: null }
    case 'project': {
      if (!scopeId)
        return {
          scopeId: null,
          error: getError('projects/invalid-request', {
            param: 'scopeId',
            description: 'A project-scoped view needs a scopeId.',
          }),
        }
      const resolved = await resolveSubject(tenantId, 'project', scopeId)
      if (resolved.error) return { scopeId: null, error: resolved.error }
      return { scopeId: resolved.subject.id, error: null }
    }
    case 'team':
      // Team existence needs a Core principal; the id stays tenant-scoped.
      if (!scopeId)
        return {
          scopeId: null,
          error: getError('projects/invalid-request', {
            param: 'scopeId',
            description: 'A team-scoped view needs a scopeId.',
          }),
        }
      return { scopeId, error: null }
    case 'initiative': {
      if (!scopeId)
        return {
          scopeId: null,
          error: getError('projects/invalid-request', {
            param: 'scopeId',
            description: 'An initiative-scoped view needs a scopeId.',
          }),
        }
      const resolved = await resolveSubject(tenantId, 'initiative', scopeId)
      if (resolved.error) return { scopeId: null, error: resolved.error }
      return { scopeId: resolved.subject.id, error: null }
    }
  }
}

function canSee(
  row: { visibility: string; ownerUserId: string },
  viewer: CoordinationViewer
) {
  return (
    row.visibility === 'shared' ||
    (viewer.userId !== null && row.ownerUserId === viewer.userId)
  )
}

/** Owner or `projects.edit` may change a shared view; only the owner a personal one. */
function canChange(
  row: { visibility: string; ownerUserId: string },
  viewer: CoordinationViewer
) {
  const owner = viewer.userId !== null && row.ownerUserId === viewer.userId
  return owner || (row.visibility === 'shared' && canEditProjects(viewer))
}

export async function listViews(
  organizationId: string,
  query: ListSavedViewsQuery,
  viewer: CoordinationViewer
): Promise<ServiceResult<SerializedSavedView[]>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const rows = await repository.listSavedViews(
    tenant.tenantId,
    viewer.userId,
    query
  )
  return { data: rows.map(serializeSavedView), error: null }
}

export async function retrieveView(
  organizationId: string,
  viewId: string,
  viewer: CoordinationViewer
): Promise<ServiceResult<SerializedSavedView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await repository.retrieveSavedView(tenant.tenantId, viewId)
  // A personal view of someone else is indistinguishable from a missing one.
  if (!row || !canSee(row, viewer))
    return { data: null, error: getError('projects/saved-view-not-found') }
  return { data: serializeSavedView(row), error: null }
}

export async function createView(
  organizationId: string,
  body: CreateSavedViewBody,
  viewer: CoordinationViewer
): Promise<ServiceResult<SerializedSavedView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  if (!viewer.userId)
    return { data: null, error: forbidden('A view needs an owner.') }
  const visibility = body.visibility ?? 'personal'
  if (visibility === 'shared' && !canEditProjects(viewer))
    return {
      data: null,
      error: forbidden('Sharing a view requires projects.edit.'),
    }
  const filters = validateFilters(body.subjectType, body.filters)
  if (filters.error) return { data: null, error: filters.error }
  const scope = await resolveScope(
    tenant.tenantId,
    body.scopeType,
    body.scopeId
  )
  if (scope.error) return { data: null, error: scope.error }

  const row = await repository.createSavedView({
    id: generateId('savedView'),
    tenantId: tenant.tenantId,
    subjectType: body.subjectType,
    scopeType: body.scopeType,
    scopeId: scope.scopeId,
    name: body.name,
    description: body.description ?? null,
    filters: filters.filters,
    display: body.display ?? {},
    position:
      body.position ??
      (await repository.nextSavedViewPosition({
        tenantId: tenant.tenantId,
        subjectType: body.subjectType,
        scopeType: body.scopeType,
        scopeId: scope.scopeId,
      })),
    visibility,
    ownerUserId: viewer.userId,
    createdAt: now(),
  })
  return { data: serializeSavedView(row), error: null }
}

export async function updateView(
  organizationId: string,
  viewId: string,
  body: UpdateSavedViewBody,
  viewer: CoordinationViewer
): Promise<ServiceResult<SerializedSavedView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const existing = await repository.retrieveSavedView(tenant.tenantId, viewId)
  if (!existing || !canSee(existing, viewer))
    return { data: null, error: getError('projects/saved-view-not-found') }
  if (!canChange(existing, viewer))
    return {
      data: null,
      error: forbidden('Only the owner or projects.edit can change this view.'),
    }
  if (body.visibility === 'shared' && !canEditProjects(viewer))
    return {
      data: null,
      error: forbidden('Sharing a view requires projects.edit.'),
    }
  if (
    body.visibility === 'personal' &&
    existing.visibility === 'shared' &&
    existing.ownerUserId !== viewer.userId
  )
    return {
      data: null,
      error: forbidden('Only the owner can make a shared view personal.'),
    }
  let filters: unknown
  if (body.filters !== undefined) {
    const checked = validateFilters(
      existing.subjectType as SavedViewSubjectType,
      body.filters
    )
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
  }
  if (body.position !== undefined)
    await repository.moveSavedView(
      existing,
      viewer.userId,
      body.position,
      now()
    )
  const row = await repository.updateSavedView(existing.id, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.description !== undefined
      ? { description: body.description }
      : {}),
    ...(filters !== undefined ? { filters } : {}),
    ...(body.display !== undefined ? { display: body.display } : {}),
    ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
    updatedAt: now(),
  })
  return { data: serializeSavedView(row), error: null }
}

export async function removeView(
  organizationId: string,
  viewId: string,
  viewer: CoordinationViewer
): Promise<ServiceResult<Tombstone>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const existing = await repository.retrieveSavedView(tenant.tenantId, viewId)
  if (!existing || !canSee(existing, viewer))
    return { data: null, error: getError('projects/saved-view-not-found') }
  if (!canChange(existing, viewer))
    return {
      data: null,
      error: forbidden('Only the owner or projects.edit can delete this view.'),
    }
  await repository.deleteSavedView(existing.id)
  return {
    data: { object: 'projects.saved-view', id: viewId, deleted: true },
    error: null,
  }
}
