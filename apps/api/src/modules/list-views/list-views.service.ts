import {
  SavedViewConflictError,
  type CreateListView,
  type ListView,
  type UpdateListView,
} from '@876/projects/list-views'
import {
  moduleKeyOf,
  RESOURCE_VIEWS,
  validateDefinition,
  type ResourceViewsDefinition,
  type ViewDefinition,
} from '@876/projects/views'

import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveProject } from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import {
  canEditListView,
  canReadProject,
  canSeeListView,
  type ListViewer,
} from './list-views.access.js'
import * as repository from './list-views.repository.js'

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const fail = (error: ProjectsError) => ({ data: null, error })
const notFound = () => fail(getError('projects/list-view-not-found'))

function serialize(
  row: repository.ListViewRow,
  viewer: ListViewer,
  favorites: ReadonlyMap<string, number>
): ListView {
  return {
    object: 'projects.list-view',
    id: row.id,
    resourceKey: row.resourceKey,
    projectId: row.projectId,
    ownerUserId: row.ownerUserId,
    // Names come from Core; the web app already holds the member directory.
    ownerName: null,
    owned: viewer.userId !== null && row.ownerUserId === viewer.userId,
    name: row.name,
    description: row.description,
    definition: row.definition as ViewDefinition,
    visibility: row.visibility as ListView['visibility'],
    canEdit: canEditListView(row, viewer),
    favoriteCount: favorites.get(row.id) ?? 0,
    revision: row.revision,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

async function tenantFor(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { data: tenant.id, error: null }
    : fail(getError('projects/tenant-not-found'))
}

/** The list a view belongs to; a custom module only when they may open it. */
async function resourceViews(
  tenantId: string,
  resourceKey: string,
  { roleKeys }: ListViewer
): Promise<ResourceViewsDefinition | null> {
  if (Object.hasOwn(RESOURCE_VIEWS, resourceKey))
    return RESOURCE_VIEWS[resourceKey]!
  if (moduleKeyOf(resourceKey) === null) return null
  // Read when a request asks for it: the modules reach back into the lists.
  const { openModuleViews } =
    await import('../custom-modules/custom-record-list.js')
  return openModuleViews(tenantId, resourceKey, roleKeys)
}

/** A definition the resource's own registry accepts, or a `views/…` error. */
async function checkDefinition(
  tenantId: string,
  resourceKey: string,
  definition: unknown,
  viewer: ListViewer
): Promise<ProjectsError | null> {
  const resource = await resourceViews(tenantId, resourceKey, viewer)
  if (!resource)
    return getError('views/invalid-filter', {
      param: 'resource',
      description: 'This list has no saved views.',
    })
  const result = validateDefinition(resource, definition)
  if (result.valid) return null
  return getError('views/invalid-filter', {
    param: 'definition',
    description: result.errors[0]?.message,
  })
}

async function findVisible(tenantId: string, id: string, viewer: ListViewer) {
  const row = await repository.findView(tenantId, id)
  return row &&
    canSeeListView(row, viewer) &&
    (await resourceViews(tenantId, row.resourceKey, viewer))
    ? row
    : null
}

export async function list(
  organizationId: string,
  query: { resource: string; projectId?: string },
  viewer: ListViewer
): Promise<Result<ListView[]>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  let projectId: string | undefined
  if (query.projectId) {
    const project = await resolveProject(tenant.data, query.projectId)
    if (!project || !canReadProject(viewer, project.id))
      return fail(getError('projects/project-not-found'))
    projectId = project.id
  }
  // A module they can't open says nothing about its views.
  if (
    moduleKeyOf(query.resource) !== null &&
    !(await resourceViews(tenant.data, query.resource, viewer))
  )
    return { data: [], error: null }
  const [rows, favorites] = await Promise.all([
    repository.listViews(tenant.data, {
      resourceKey: query.resource,
      projectId,
      userId: viewer.userId,
    }),
    repository.favoriteCounts(organizationId),
  ])
  return {
    data: rows
      .filter((row) => canSeeListView(row, viewer))
      .map((row) => serialize(row, viewer, favorites)),
    error: null,
  }
}

export async function retrieve(
  organizationId: string,
  id: string,
  viewer: ListViewer
): Promise<Result<ListView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  const row = await findVisible(tenant.data, id, viewer)
  if (!row) return notFound()
  const favorites = await repository.favoriteCounts(organizationId)
  return { data: serialize(row, viewer, favorites), error: null }
}

async function insert(
  organizationId: string,
  tenantId: string,
  input: {
    resourceKey: string
    projectId: string | null
    ownerUserId: string
    name: string
    description: string
    definition: ViewDefinition
    visibility: string
  },
  viewer: ListViewer
): Promise<Result<ListView>> {
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createView({
    ...input,
    id: generateId('listView'),
    tenantId,
    definition: input.definition as object,
    createdAt: now,
    updatedAt: now,
  })
  const favorites = await repository.favoriteCounts(organizationId)
  return { data: serialize(row, viewer, favorites), error: null }
}

export async function create(
  organizationId: string,
  body: CreateListView & {
    definition: ViewDefinition
    description: string
    visibility: string
  },
  viewer: ListViewer
): Promise<Result<ListView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  if (!viewer.userId) return fail(getError('projects/forbidden'))
  const invalid = await checkDefinition(
    tenant.data,
    body.resource,
    body.definition,
    viewer
  )
  if (invalid) return fail(invalid)
  let projectId: string | null = null
  if (body.projectId) {
    const project = await resolveProject(tenant.data, body.projectId)
    if (!project || !canReadProject(viewer, project.id))
      return fail(getError('projects/project-not-found'))
    projectId = project.id
  }
  return insert(
    organizationId,
    tenant.data,
    {
      resourceKey: body.resource,
      projectId,
      ownerUserId: viewer.userId,
      name: body.name,
      description: body.description,
      definition: body.definition,
      visibility: body.visibility,
    },
    viewer
  )
}

export async function update(
  organizationId: string,
  id: string,
  body: UpdateListView,
  viewer: ListViewer
): Promise<Result<ListView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  const row = await findVisible(tenant.data, id, viewer)
  if (!row) return notFound()
  if (!canEditListView(row, viewer)) return fail(getError('projects/forbidden'))
  if (body.definition !== undefined) {
    const invalid = await checkDefinition(
      tenant.data,
      row.resourceKey,
      body.definition,
      viewer
    )
    if (invalid) return fail(invalid)
  }
  const { expectedRevision, definition, ...changes } = body
  const written = await repository.updateView(
    tenant.data,
    id,
    expectedRevision,
    {
      ...changes,
      ...(definition ? { definition: definition as object } : {}),
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    }
  )
  const current = await repository.findView(tenant.data, id)
  if (!current) return notFound()
  const favorites = await repository.favoriteCounts(organizationId)
  const view = serialize(current, viewer, favorites)
  if (written) return { data: view, error: null }
  // The owner may have made it private since; a conflict must not show it.
  if (!canSeeListView(current, viewer)) return notFound()
  const conflict = new SavedViewConflictError(view)
  return fail(
    getError('projects/list-view-conflict', {
      details: { current: conflict.current },
    })
  )
}

export async function duplicate(
  organizationId: string,
  id: string,
  body: { name?: string },
  viewer: ListViewer
): Promise<Result<ListView>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  if (!viewer.userId) return fail(getError('projects/forbidden'))
  const row = await findVisible(tenant.data, id, viewer)
  if (!row) return notFound()
  return insert(
    organizationId,
    tenant.data,
    {
      resourceKey: row.resourceKey,
      projectId: row.projectId,
      ownerUserId: viewer.userId,
      name: body.name ?? `${row.name} (copy)`.slice(0, 80),
      description: row.description,
      definition: row.definition as ViewDefinition,
      visibility: 'private',
    },
    viewer
  )
}

export async function remove(
  organizationId: string,
  id: string,
  viewer: ListViewer
): Promise<
  Result<{ object: 'projects.list-view'; id: string; deleted: true }>
> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error !== null) return tenant
  const row = await findVisible(tenant.data, id, viewer)
  if (!row) return notFound()
  if (!canEditListView(row, viewer)) return fail(getError('projects/forbidden'))
  await repository.deleteView(tenant.data, id)
  return {
    data: { object: 'projects.list-view', id, deleted: true },
    error: null,
  }
}
