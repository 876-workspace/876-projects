import {
  readDashboardDisplay,
  savedDashboardDisplaySchema,
  savedDashboardFiltersSchema,
  savedViewDisplaySchema,
  savedViewFilterSchemaFor,
  type SavedViewSubjectType,
} from '@876/projects/contracts'
import {
  checkSavedReportPinSpec,
  checkSavedReportSpec,
  projectsReportRegistry,
  readSavedReportSpec,
  savedReportDisplaySchema,
  type ReportDefinition,
  type SavedReportDisplay,
} from '@876/projects/reports'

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

/** Their lists read list views, so a view kept here would never be shown. */
const LIST_VIEW_SUBJECTS = new Set<SavedViewSubjectType>([
  'issue',
  'project',
  'initiative',
])

function validateFilters(
  subjectType: SavedViewSubjectType,
  filters: unknown
): { filters: unknown; error: null } | { filters: null; error: ProjectsError } {
  if (LIST_VIEW_SUBJECTS.has(subjectType))
    return {
      filters: null,
      error: getError('projects/invalid-request', {
        param: 'subjectType',
        description: 'Views of this list are saved as list views.',
      }),
    }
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

type Checked =
  | { filters: unknown; display: unknown; error: null }
  | { filters: null; display: null; error: ProjectsError }

function invalidView(param: string, description: string): Checked {
  return {
    filters: null,
    display: null,
    error: getError('projects/invalid-request', { param, description }),
  }
}

function pinOfDisplay(display: unknown): SavedReportDisplay['pinOf'] {
  const parsed = savedReportDisplaySchema.safeParse(display)
  return parsed.success ? parsed.data.pinOf : undefined
}

function definitionOf(filters: unknown): ReportDefinition | undefined {
  const key = (filters as { key?: unknown } | null)?.key
  return typeof key === 'string' ? projectsReportRegistry.get(key) : undefined
}

/** Whether the viewer holds the modules and permission the report runs with. */
async function canRun(
  definition: ReportDefinition,
  viewer: CoordinationViewer
): Promise<boolean> {
  if (viewer.permissions && !viewer.permissions.includes(definition.permission))
    return false
  const modules = await viewer.modules?.()
  return (
    !!modules &&
    ['reports', ...definition.requires.modules].every((module) =>
      modules.includes(module)
    )
  )
}

/**
 * Checks a report view against its definition. Pin rows name only the report;
 * saved reports hold a whole query. Filters left out keep what is stored.
 */
async function checkReportView(
  input: { filters?: unknown; display?: unknown },
  stored: { filters: unknown; display: unknown } | null,
  visibility: string,
  scopeType: string,
  viewer: CoordinationViewer
): Promise<Checked> {
  if (scopeType !== 'tenant')
    return invalidView(
      'scopeType',
      'A report view is tenant-wide; its scope belongs to its query.'
    )
  const display = savedReportDisplaySchema.safeParse(
    input.display ?? stored?.display ?? { view: 'table', pinned: false }
  )
  if (!display.success)
    return invalidView('display', 'A report view needs `view` and `pinned`.')
  const isPin = display.data.pinOf !== undefined
  if (stored && isPin !== (pinOfDisplay(stored.display) !== undefined))
    return invalidView('display', 'A saved report and a pin cannot be swapped.')
  if (isPin && visibility !== 'personal')
    return invalidView('visibility', 'A pin is always personal.')

  let filters: unknown
  if (input.filters !== undefined || !stored) {
    const checked = isPin
      ? checkSavedReportPinSpec(input.filters)
      : checkSavedReportSpec(input.filters)
    if (checked.error !== null)
      return invalidView('filters', `Invalid report: ${checked.error}`)
    if (!(await canRun(checked.definition, viewer)))
      return {
        filters: null,
        display: null,
        error: forbidden('You cannot run this report.'),
      }
    filters = checked.data
  }
  return { filters, display: display.data, error: null }
}

/**
 * A dashboard is a person's own: tenant-wide, never shared, and every tile must
 * be one the insight catalog allows. Parts left out keep what is stored.
 */
function checkDashboardView(
  input: { filters?: unknown; display?: unknown },
  stored: boolean,
  visibility: string,
  scopeType: string
): Checked {
  if (scopeType !== 'tenant')
    return invalidView(
      'scopeType',
      'A dashboard is tenant-wide; each tile has its own scope.'
    )
  if (visibility !== 'personal')
    return invalidView('visibility', 'A dashboard is always personal.')

  let filters: unknown
  if (input.filters !== undefined || !stored) {
    const parsed = savedDashboardFiltersSchema.safeParse(input.filters)
    if (!parsed.success)
      return invalidView('filters', 'A dashboard has no filters.')
    filters = parsed.data
  }
  let display: unknown
  if (input.display !== undefined || !stored) {
    const parsed = savedDashboardDisplaySchema.safeParse(
      input.display ?? { tiles: [], home: false }
    )
    if (!parsed.success)
      return invalidView(
        'display',
        `Invalid dashboard: ${parsed.error.issues[0]?.message ?? 'unknown'}`
      )
    display = parsed.data
  }
  return { filters, display, error: null }
}

/** One dashboard is Home: choosing one clears the owner's other choice. */
async function clearOtherHomes(
  tenantId: string,
  ownerUserId: string,
  keepId: string
) {
  const rows = await repository.listSavedViews(tenantId, ownerUserId, {
    subjectType: 'dashboard',
  })
  for (const row of rows) {
    if (row.id === keepId || row.ownerUserId !== ownerUserId) continue
    const { display } = readDashboardDisplay(row.display)
    if (!display.home) continue
    await repository.updateSavedView(row.id, {
      display: { ...display, home: false },
      updatedAt: now(),
    })
  }
}

const isHome = (display: unknown) =>
  (display as { home?: unknown } | null)?.home === true

/**
 * A stored report view is validated again on the way out: parts the definition
 * no longer allows are dropped and named.
 */
function present(
  row: Parameters<typeof serializeSavedView>[0]
): SerializedSavedView & { invalidParts?: string[] } {
  const view = serializeSavedView(row)
  if (row.subjectType === 'dashboard') {
    const read = readDashboardDisplay(row.display)
    if (read.dropped.length === 0) return view
    return {
      ...view,
      display: { ...read.display },
      invalidParts: read.dropped,
    }
  }
  if (row.subjectType !== 'report' || pinOfDisplay(row.display)) return view
  const read = readSavedReportSpec(row.filters)
  if (!read) return { ...view, invalidParts: ['report'] }
  if (read.dropped.length === 0) return view
  return {
    ...view,
    filters: read.spec ?? { key: read.definition.key },
    invalidParts: read.dropped,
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

type ViewAccessRow = {
  subjectType: string
  visibility: string
  ownerUserId: string
  scopeType: string
  scopeId: string | null
  filters: unknown
}

/** A shared report view is for identified people who can run its report. */
async function canSee(row: ViewAccessRow, viewer: CoordinationViewer) {
  if (row.subjectType === 'plan') {
    return viewer.userId !== null &&
      viewer.userId === row.ownerUserId &&
      row.visibility === 'personal' &&
      row.scopeType === 'project' &&
      row.scopeId !== null &&
      (await viewer.readablePlanProject?.(row.scopeId)) === row.scopeId
  }
  if (viewer.userId !== null && row.ownerUserId === viewer.userId) return true
  if (row.visibility !== 'shared' || row.subjectType === 'dashboard')
    return false
  if (row.subjectType !== 'report') return true
  const definition = definitionOf(row.filters)
  return (
    viewer.userId !== null && !!definition && (await canRun(definition, viewer))
  )
}

/**
 * Owner or `projects.edit` may change a shared view; only the owner a personal
 * one, and only the owner a report view or a dashboard.
 */
function canChange(row: ViewAccessRow, viewer: CoordinationViewer) {
  const owner = viewer.userId !== null && row.ownerUserId === viewer.userId
  if (row.subjectType === 'report' || row.subjectType === 'dashboard')
    return owner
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
  const visible = await Promise.all(rows.map((row) => canSee(row, viewer)))
  return {
    data: rows.filter((_row, index) => visible[index]).map(present),
    error: null,
  }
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
  if (!row || !(await canSee(row, viewer)))
    return { data: null, error: getError('projects/saved-view-not-found') }
  return { data: present(row), error: null }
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
  let planProject: string | undefined
  if (body.subjectType === 'plan') {
    if (body.scopeType !== 'project' || !body.scopeId)
      return { data: null, error: getError('projects/invalid-request', {
        param: 'scopeType', description: 'A Plans view must belong to one Project.',
      }) }
    if (visibility !== 'personal')
      return { data: null, error: forbidden('A Plans view is personal.') }
    planProject = (await viewer.readablePlanProject?.(body.scopeId)) ?? undefined
    if (!planProject) return { data: null, error: getError('projects/saved-view-not-found') }
  }
  if (visibility === 'shared' && !canEditProjects(viewer))
    return {
      data: null,
      error: forbidden('Sharing a view requires projects.edit.'),
    }
  let filters: unknown
  let display: unknown
  if (body.subjectType === 'report') {
    const checked = await checkReportView(
      { filters: body.filters, display: body.display },
      null,
      visibility,
      body.scopeType,
      viewer
    )
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
    display = checked.display
  } else if (body.subjectType === 'dashboard') {
    const checked = checkDashboardView(
      { filters: body.filters, display: body.display },
      false,
      visibility,
      body.scopeType
    )
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
    display = checked.display
  } else {
    const checked = validateFilters(body.subjectType, body.filters)
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
    const listDisplay = savedViewDisplaySchema.safeParse(body.display ?? {})
    if (!listDisplay.success)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'display',
          description: 'Invalid display for this view.',
        }),
      }
    display = listDisplay.data
  }
  const scope = planProject ? { scopeId: planProject, error: null } : await resolveScope(
    tenant.tenantId, body.scopeType, body.scopeId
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
    filters,
    display,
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
  if (row.subjectType === 'dashboard' && isHome(display))
    await clearOtherHomes(tenant.tenantId, viewer.userId, row.id)
  return { data: present(row), error: null }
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
  if (!existing || !(await canSee(existing, viewer)))
    return { data: null, error: getError('projects/saved-view-not-found') }
  if (!canChange(existing, viewer))
    return {
      data: null,
      error: forbidden(
        existing.subjectType === 'report'
          ? 'Only the owner can change a saved report.'
          : existing.subjectType === 'dashboard'
            ? 'Only the owner can change a dashboard.'
            : 'Only the owner or projects.edit can change this view.'
      ),
    }
  if (existing.subjectType === 'plan' && body.visibility === 'shared')
    return { data: null, error: forbidden('A Plans view is personal.') }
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
  let display: unknown = body.display
  if (existing.subjectType === 'report') {
    const checked = await checkReportView(
      { filters: body.filters, display: body.display },
      existing,
      body.visibility ?? existing.visibility,
      existing.scopeType,
      viewer
    )
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
    if (body.display !== undefined) display = checked.display
  } else if (existing.subjectType === 'dashboard') {
    const checked = checkDashboardView(
      { filters: body.filters, display: body.display },
      true,
      body.visibility ?? existing.visibility,
      existing.scopeType
    )
    if (checked.error) return { data: null, error: checked.error }
    filters = checked.filters
    display = checked.display
  } else {
    if (body.filters !== undefined) {
      const checked = validateFilters(
        existing.subjectType as SavedViewSubjectType,
        body.filters
      )
      if (checked.error) return { data: null, error: checked.error }
      filters = checked.filters
    }
    if (
      body.display !== undefined &&
      !savedViewDisplaySchema.safeParse(body.display).success
    )
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'display',
          description: 'Invalid display for this view.',
        }),
      }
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
    ...(display !== undefined ? { display } : {}),
    ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
    updatedAt: now(),
  })
  if (existing.subjectType === 'dashboard' && isHome(display))
    await clearOtherHomes(tenant.tenantId, existing.ownerUserId, existing.id)
  return { data: present(row), error: null }
}

export async function removeView(
  organizationId: string,
  viewId: string,
  viewer: CoordinationViewer
): Promise<ServiceResult<Tombstone>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const existing = await repository.retrieveSavedView(tenant.tenantId, viewId)
  if (!existing || !(await canSee(existing, viewer)))
    return { data: null, error: getError('projects/saved-view-not-found') }
  if (!canChange(existing, viewer))
    return {
      data: null,
      error: forbidden(
        existing.subjectType === 'report'
          ? 'Only the owner can delete a saved report.'
          : existing.subjectType === 'dashboard'
            ? 'Only the owner can delete a dashboard.'
            : 'Only the owner or projects.edit can delete this view.'
      ),
    }
  await repository.deleteSavedView(existing.id)
  return {
    data: { object: 'projects.saved-view', id: viewId, deleted: true },
    error: null,
  }
}
