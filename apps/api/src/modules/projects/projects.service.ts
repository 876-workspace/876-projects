import { getError, type ProjectsError } from '../../http/errors.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { isDeepStrictEqual } from 'node:util'
import {
  classifyProjectIdentity,
  projectIdentitySchema,
  projectIdentityObservationSchema,
  projectIdentityBackfillInputSchema,
  storedProjectIdentitySchema,
  type ProjectIdentityBackfillInput,
} from '@876/projects/project-identity'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as customFields from '../custom-fields/index.js'
import * as layouts from '../layouts/index.js'
import * as tenants from '../tenants/index.js'
import { resolveOwnedWorkItemType } from '../work-structure/work-item-type-access.js'
import * as labels from '../labels/index.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'
import { SYSTEM_ACTOR, type ProjectActor } from './project-activity.js'
import {
  projectLogoEditor,
  readProjectLogo,
  stageProjectLogo,
} from './project-logo.service.js'
import { retireProjectLogo } from '../record-attachments/index.js'
import type { ProjectLead } from './project-lead.js'
import * as repository from './projects.repository.js'
import type { ListViewer } from '../list-views/index.js'
import { projectViewWhere, resolveProjectView } from './project-view.js'
import type {
  CreateProjectBody,
  ListProjectsQuery,
  UpdateProjectBody,
} from './projects.schemas.js'
import {
  serializeMember,
  serializeProject,
  type ProjectRow,
  type SerializedProject,
  type SerializedProjectMember,
  type SerializedProjectMemberTombstone,
  type SerializedProjectTombstone,
} from './projects.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedProjects = {
  items: SerializedProject[]
  hasMore: boolean
  totalCount: number | null
}

const KEY_REGEX = /^[A-Z0-9]{2,10}$/

export function isValidProjectKey(key: string): boolean {
  return KEY_REGEX.test(key)
}

export function deriveKeyBase(name: string): string {
  const cleaned = name.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const base = cleaned.slice(0, 6)
  if (base.length >= 2) return base
  return (base + 'PRJ').slice(0, 6)
}

export async function deriveUniqueKey(
  tenantId: string,
  name: string
): Promise<string> {
  const base = deriveKeyBase(name)
  let candidate = base
  let suffix = 2

  while (
    (await repository.retrieveByKey(tenantId, candidate)) ||
    (await repository.teamKeyExists(tenantId, candidate))
  ) {
    const suffixStr = String(suffix)
    const prefixLength = Math.min(base.length, 10 - suffixStr.length)
    candidate = `${base.slice(0, prefixLength)}${suffixStr}`
    suffix++
  }

  return candidate
}

export function deriveSlugBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'project'
  )
}

export async function deriveUniqueSlug(
  tenantId: string,
  name: string
): Promise<string> {
  const base = deriveSlugBase(name)
  let candidate = base
  let suffix = 2

  while (await repository.retrieveBySlug(tenantId, candidate)) {
    candidate = `${base}-${suffix}`
    suffix++
  }

  return candidate
}

async function resolveTenant(organizationId: string): Promise<
  | {
      tenant: NonNullable<Awaited<ReturnType<typeof tenants.resolveTenant>>>
      error: null
    }
  | { tenant: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    return { tenant: null, error: getError('projects/tenant-not-found') }
  }
  return { tenant, error: null }
}

async function validateDefaultWorkItemType(
  tenantId: string,
  id: string | null | undefined
): Promise<ProjectsError | null> {
  if (id === undefined || id === null) return null
  return (await resolveOwnedWorkItemType(tenantId, id))
    ? null
    : getError('projects/work-item-type-not-found')
}

export type ProjectCreator = {
  userId?: string | null
  membershipId?: string | null
}

/**
 * Resolves a legacy User id to the canonical Core Membership lead. Fails
 * closed: a lead must be an active Projects user, and Core being unreachable
 * is an error rather than a silently unmirrored lead.
 */
async function resolveLead(
  organizationId: string,
  userId: string
): Promise<
  { lead: ProjectLead; error: null } | { lead: null; error: ProjectsError }
> {
  try {
    const person = (await loadCoreTeamPeople(organizationId)).find(
      (row) =>
        row.userId === userId && row.status === 'active' && row.projectsAccess
    )
    if (!person)
      return { lead: null, error: getError('projects/invalid-project-lead') }
    return {
      lead: { userId: person.userId, membershipId: person.membershipId },
      error: null,
    }
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return { lead: null, error: getError('projects/identity-unavailable') }
    throw error
  }
}

/**
 * Resolves the acting creator to a default ProjectLead when no lead was
 * explicitly given. Fails closed if Core identity is unavailable; returns
 * `undefined` when the attested actor is not an active Projects person in this
 * organization (for example, a cross-organization platform operator).
 */
async function resolveCreatorLead(
  organizationId: string,
  creator: ProjectCreator
): Promise<
  | { lead: ProjectLead | undefined; error: null }
  | { lead: null; error: ProjectsError }
> {
  const userId = creator.userId?.trim() || undefined
  const membershipId = creator.membershipId?.trim() || undefined
  if (!userId && !membershipId) return { lead: undefined, error: null }
  try {
    const people = await loadCoreTeamPeople(organizationId)
    const person =
      (userId
        ? people.find(
            (row) =>
              row.userId === userId &&
              row.status === 'active' &&
              row.projectsAccess
          )
        : undefined) ??
      (membershipId
        ? people.find(
            (row) =>
              row.membershipId === membershipId &&
              row.status === 'active' &&
              row.projectsAccess
          )
        : undefined)
    if (!person) return { lead: undefined, error: null }
    return {
      lead: { userId: person.userId, membershipId: person.membershipId },
      error: null,
    }
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return { lead: null, error: getError('projects/identity-unavailable') }
    throw error
  }
}

function projectLayoutIncoming(body: CreateProjectBody | UpdateProjectBody) {
  const incoming: layouts.LayoutFieldInput = {}
  if (body.name !== undefined) incoming.title = body.name
  if (body.description !== undefined) incoming.description = body.description
  if (body.status !== undefined) incoming.state = body.status
  if (body.startDate !== undefined) incoming.startDate = body.startDate
  if (body.targetDate !== undefined) incoming.dueDate = body.targetDate
  return incoming
}

function projectLayoutExisting(project: {
  name: string
  description: string | null
  status: string
  startDate: bigint | number | null
  targetDate: bigint | number | null
}) {
  return {
    title: project.name,
    description: project.description,
    state: project.status,
    startDate:
      project.startDate === null || project.startDate === undefined
        ? null
        : Number(project.startDate),
    dueDate:
      project.targetDate === null || project.targetDate === undefined
        ? null
        : Number(project.targetDate),
  } satisfies layouts.LayoutFieldInput
}

async function projectLayoutExistingValues(
  tenantId: string,
  projectId: string
): Promise<layouts.LayoutFieldInput> {
  const values = await customFields.listCustomFieldValuesForTenant(
    tenantId,
    projectId
  )
  const existing: layouts.LayoutFieldInput = {}
  for (const value of values) existing[`cf:${value.fieldKey}`] = value.value
  return existing
}

async function attachCustomFields(
  tenantId: string,
  rows: ProjectRow[]
): Promise<Map<string, customFields.SerializedProjectCustomFieldValue[]>> {
  if (rows.length === 0) return new Map()
  return customFields.listCustomFieldValuesForProjects(
    tenantId,
    rows.map((row) => row.id)
  )
}

/**
 * Resolves a project row for another module by id or key.
 *
 * Sibling modules scope work to a project and need the row rather than the
 * serialized resource. This is the projects module's public way to hand it
 * over: a module owns its own tables, so nothing outside this directory may
 * reach for `projects.repository`.
 */
export async function resolveProject(
  tenantId: string,
  projectIdOrKey: string
): Promise<ProjectRow | null> {
  if (projectIdOrKey.startsWith('prj_')) {
    const project = await repository.retrieve(tenantId, projectIdOrKey)
    if (project) return project
  }

  return repository.retrieveByKey(tenantId, projectIdOrKey.toUpperCase())
}

export async function setHealth(
  client: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  health: string
): Promise<void> {
  await repository.setHealth(
    client,
    tenantId,
    projectId,
    health,
    toDbUnixSeconds(nowUnixSeconds())
  )
}

/** Existence check inside a tenant for sibling routes that scope to a Project. */
export async function projectExists(
  tenantId: string,
  projectId: string
): Promise<boolean> {
  return (await repository.retrieve(tenantId, projectId)) !== null
}

async function cadenceStatesFor(
  tenantId: string,
  rows: readonly {
    id: string
    updateCadence?: string | null
    createdAt: bigint | number
  }[]
) {
  // Dynamic import: coordination depends on this module.
  const coordination = await import('../coordination/index.js')
  return coordination.getSubjectCadenceStatesMany(tenantId, 'project', rows)
}

export async function list(
  organizationId: string,
  query: ListProjectsQuery,
  actor?: KnowledgeActor,
  /** Who reads saved views; without one, only shared views resolve. */
  viewer: ListViewer = {
    userId: null,
    permissions: [],
    readableProjectIds: null,
  }
): Promise<ServiceResult<PaginatedProjects>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const includeArchived = query.include_archived === 'true'
  const excludeIds = actor
    ? await (
        await import('../software/project-access.js')
      ).hiddenProjectIds(tenant.id, actor)
    : undefined

  const actorUserId = actor?.userId ?? actor?.attestedUserId ?? undefined
  const memberMembershipId =
    query.memberUserId &&
    actor?.membershipId &&
    actorUserId === query.memberUserId
      ? actor.membershipId
      : undefined

  const filterOptions: repository.CountProjectsOptions = {
    status: query.status,
    visibility: query.visibility,
    lead: query.lead,
    ...(query.memberUserId ? { memberUserId: query.memberUserId } : {}),
    ...(memberMembershipId ? { memberMembershipId } : {}),
    q: query.q,
    includeArchived,
    ...(excludeIds?.length ? { excludeIds } : {}),
  }

  const options: repository.ListProjectsOptions = {
    ...filterOptions,
    limit,
    startingAfter: query.starting_after,
    endingBefore: query.ending_before,
  }

  const view = await resolveProjectView(
    organizationId,
    tenant.id,
    query,
    viewer
  )
  if (view.error !== null) return { data: null, error: view.error }

  let pagedRows
  let hasMore
  let totalCount
  if (view.data) {
    const page = await repository.pageOfViewProjects(
      projectViewWhere(
        tenant.id,
        {
          q: query.q,
          includeArchived,
          ...(excludeIds ? { excludeIds } : {}),
        },
        view.data.where
      ),
      view.data.orderBy,
      {
        startingAfter: query.starting_after,
        endingBefore: query.ending_before,
        limit,
      }
    )
    pagedRows = page.rows
    hasMore = page.hasMore
    totalCount = page.totalCount
  } else {
    const rows = await repository.list(tenant.id, options)
    hasMore = rows.length > limit
    pagedRows = hasMore ? rows.slice(0, limit) : rows
    totalCount = await repository.count(tenant.id, filterOptions)
  }

  const valuesByProject = await attachCustomFields(tenant.id, pagedRows)
  const cadence = await cadenceStatesFor(tenant.id, pagedRows)
  return {
    data: {
      items: pagedRows.map((row) =>
        serializeProject(
          row,
          undefined,
          valuesByProject.get(row.id) ?? [],
          cadence.get(row.id)
        )
      ),
      hasMore,
      totalCount,
    },
    error: null,
  }
}

export async function backfillIdentities(
  organizationId: string,
  input: ProjectIdentityBackfillInput
) {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const body = projectIdentityBackfillInputSchema.parse(input)
  const rows = await repository.list(resolved.tenant.id, {
    limit: body.limit,
    startingAfter: body.startingAfter,
  })
  const page = rows.slice(0, body.limit)
  const automatic = page.filter((row) => {
    const stored = storedProjectIdentitySchema.safeParse(row.manualIdentity)
    return (
      row.manualIdentity == null ||
      (stored.success && !('projectType' in stored.data))
    )
  })
  // Software also consumes Projects; load its public boundary after initialization.
  const software = await import('../software/index.js')
  const kinds = await software.projectIdentityKinds(
    resolved.tenant.id,
    automatic.map((row) => row.id)
  )
  let updated = 0
  let wouldUpdate = 0
  let unchanged = 0
  for (const row of automatic) {
    const previous =
      row.detectedIdentity == null
        ? null
        : projectIdentitySchema.parse(row.detectedIdentity)
    const stored =
      row.identityObservation == null
        ? {
            rootPath: '',
            observedRevision: null,
            manifests: [],
            entityKinds: [],
          }
        : projectIdentityObservationSchema.parse(row.identityObservation)
    const observation = {
      ...stored,
      entityKinds: [
        ...new Set([...stored.entityKinds, ...(kinds.get(row.id) ?? [])]),
      ].sort(),
    }
    const detected = classifyProjectIdentity(
      observation,
      previous?.detectedAt ?? nowUnixSeconds()
    )
    if (isDeepStrictEqual(previous, detected)) {
      unchanged++
      continue
    }
    wouldUpdate++
    if (body.apply) {
      await repository.update(resolved.tenant.id, row.id, {
        detectedIdentity: { ...detected, detectedAt: nowUnixSeconds() },
        updatedAt: toDbUnixSeconds(nowUnixSeconds()),
      })
      updated++
    }
  }
  return {
    data: {
      object: 'project-identity-backfill' as const,
      updated,
      wouldUpdate,
      unchanged,
      skipped: page.length - automatic.length,
      nextCursor: rows.length > body.limit ? page.at(-1)!.id : null,
    },
    error: null,
  }
}

export async function create(
  organizationId: string,
  body: CreateProjectBody,
  creator?: ProjectCreator,
  afterCreate?: repository.AfterProjectCreated
): Promise<ServiceResult<SerializedProject>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const defaultTypeError = await validateDefaultWorkItemType(
    tenant.id,
    body.defaultWorkItemTypeId
  )
  if (defaultTypeError) return { data: null, error: defaultTypeError }

  const layoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'project',
    existing: {},
    incoming: projectLayoutIncoming(body),
  })
  if (layoutCheck.error) return { data: null, error: layoutCheck.error }

  let key: string
  if (body.key !== undefined) {
    if (!KEY_REGEX.test(body.key))
      return { data: null, error: getError('projects/invalid-project-key') }
    const existingKey = await repository.retrieveByKey(tenant.id, body.key)
    if (existingKey || (await repository.teamKeyExists(tenant.id, body.key)))
      return { data: null, error: getError('projects/project-key-taken') }
    key = body.key
  } else {
    key = await deriveUniqueKey(tenant.id, body.name)
  }

  let lead: ProjectLead | undefined
  if (body.leadUserId) {
    const resolvedLead = await resolveLead(organizationId, body.leadUserId)
    if (resolvedLead.error) return { data: null, error: resolvedLead.error }
    lead = resolvedLead.lead
  } else if (body.leadUserId === undefined && creator) {
    const resolvedLead = await resolveCreatorLead(organizationId, creator)
    if (resolvedLead.error) return { data: null, error: resolvedLead.error }
    lead = resolvedLead.lead
  }

  const slug = await deriveUniqueSlug(tenant.id, body.name)
  const now = toDbUnixSeconds(nowUnixSeconds())

  const params: Parameters<typeof repository.create>[0] = {
    ...(body.identity ? { manualIdentity: body.identity } : {}),
    id: generateId('project'),
    tenantId: tenant.id,
    name: body.name,
    key,
    slug,
    description: body.description ?? null,
    ...(lead ? { lead } : {}),
    ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
    status: body.status ?? 'planned',
    health: body.health ?? 'no-signal',
    priority: body.priority ?? 'none',
    dependencyConflictMode: body.dependencyConflictMode ?? 'off',
    defaultDependencySatisfiedWhen:
      body.defaultDependencySatisfiedWhen ?? 'completed',
    updateCadence: body.updateCadence ?? 'off',
    startDate: nullableToDbUnixSeconds(body.startDate),
    targetDate: nullableToDbUnixSeconds(body.targetDate),
    startDatePrecision: body.startDatePrecision ?? 'day',
    targetDatePrecision: body.targetDatePrecision ?? 'day',
    nextIssueNumber: 1,
    customerId: body.customerId ?? null,
    defaultWorkItemTypeId: body.defaultWorkItemTypeId ?? null,
    position: body.position ?? 0,
    createdAt: now,
    updatedAt: now,
    ...(body.leadTeamId ? { leadTeamId: body.leadTeamId } : {}),
  }
  const created = afterCreate
    ? await repository.create(params, afterCreate)
    : await repository.create(params)

  if (!created)
    return { data: null, error: getError('projects/team-not-found') }

  return { data: serializeProject(created, undefined, []), error: null }
}

export async function resolveProjectRow(
  tenantId: string,
  projectIdOrKey: string
): Promise<ProjectRow | null> {
  return (
    (await resolveProject(tenantId, projectIdOrKey)) ??
    (!projectIdOrKey.startsWith('prj_')
      ? await repository.retrieve(tenantId, projectIdOrKey)
      : null)
  )
}

export async function retrieve(
  organizationId: string,
  projectId: string,
  actor?: KnowledgeActor
): Promise<ServiceResult<SerializedProject>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await resolveProjectRow(resolved.tenant.id, projectId)
  if (!row) return { data: null, error: getError('projects/project-not-found') }
  if (actor) {
    const { canReadProject } = await import('../software/project-access.js')
    if (
      !(await canReadProject(
        { id: row.id, tenantId: row.tenantId, visibility: row.visibility },
        actor
      ))
    )
      return { data: null, error: getError('projects/project-not-found') }
  }
  const values = await customFields.listCustomFieldValuesForTenant(
    resolved.tenant.id,
    row.id
  )
  const cadence = await cadenceStatesFor(resolved.tenant.id, [row])
  return {
    data: serializeProject(row, undefined, values, cadence.get(row.id)),
    error: null,
  }
}

export async function retrieveLogo(
  organizationId: string,
  projectId: string,
  fileId: string,
  actor: KnowledgeActor
): Promise<ServiceResult<{ bytes: Buffer; contentType: string }>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const project = await resolveProjectRow(resolved.tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return readProjectLogo(
    {
      organizationId,
      projectId: project.id,
      actorUserId: logoActorUserId(actor),
    },
    project,
    fileId
  )
}

function logoActorUserId(actor?: KnowledgeActor) {
  return (
    actor?.userId ?? actor?.attestedUserId ?? actor?.launcher?.userId ?? null
  )
}

export async function update(
  organizationId: string,
  projectId: string,
  body: UpdateProjectBody,
  actor: ProjectActor = SYSTEM_ACTOR,
  accessActor?: KnowledgeActor
): Promise<ServiceResult<SerializedProject>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const existing = await repository.retrieve(tenant.id, projectId)
  if (!existing)
    return { data: null, error: getError('projects/project-not-found') }
  if (body.logo !== undefined && !projectLogoEditor(accessActor, existing))
    return { data: null, error: getError('projects/forbidden') }

  const defaultTypeError = await validateDefaultWorkItemType(
    tenant.id,
    body.defaultWorkItemTypeId
  )
  if (defaultTypeError) return { data: null, error: defaultTypeError }

  if (body.key !== undefined) {
    if (!KEY_REGEX.test(body.key))
      return { data: null, error: getError('projects/invalid-project-key') }
    const colliding = await repository.retrieveByKey(tenant.id, body.key)
    if (
      (colliding && colliding.id !== projectId) ||
      (await repository.teamKeyExists(tenant.id, body.key))
    )
      return { data: null, error: getError('projects/project-key-taken') }
  }

  const layoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'project',
    existing: {
      ...projectLayoutExisting(existing),
      ...(await projectLayoutExistingValues(tenant.id, projectId)),
    },
    incoming: projectLayoutIncoming(body),
  })
  if (layoutCheck.error) return { data: null, error: layoutCheck.error }

  const updatedParams: Parameters<typeof repository.update>[2] = {
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  }
  if (body.name !== undefined) updatedParams.name = body.name
  if (body.identity !== undefined) updatedParams.manualIdentity = body.identity
  if (body.identityObservation || body.refreshIdentity) {
    const previous =
      existing.detectedIdentity == null
        ? null
        : projectIdentitySchema.parse(existing.detectedIdentity)
    const storedObservation =
      body.identityObservation ??
      (existing.identityObservation == null
        ? {
            rootPath: '',
            observedRevision: null,
            manifests: [],
            entityKinds: [],
          }
        : projectIdentityObservationSchema.parse(existing.identityObservation))
    const software = await import('../software/index.js')
    const kinds = await software.projectIdentityKinds(tenant.id, [projectId])
    const observation = {
      ...storedObservation,
      entityKinds: [
        ...new Set([
          ...storedObservation.entityKinds,
          ...(kinds.get(projectId) ?? []),
        ]),
      ].sort(),
    }
    const detected = classifyProjectIdentity(
      observation,
      previous?.detectedAt ?? nowUnixSeconds()
    )
    if (
      body.identityObservation &&
      !isDeepStrictEqual(existing.identityObservation, observation)
    )
      updatedParams.identityObservation = observation
    if (!isDeepStrictEqual(previous, detected))
      updatedParams.detectedIdentity = {
        ...detected,
        detectedAt: nowUnixSeconds(),
      }
    else if (
      Object.keys(updatedParams).length === 1 &&
      Object.keys(body).length === 1
    )
      return {
        data: serializeProject(
          existing,
          undefined,
          await customFields.listCustomFieldValuesForTenant(
            tenant.id,
            projectId
          )
        ),
        error: null,
      }
  }
  if (body.key !== undefined) updatedParams.key = body.key
  if (body.description !== undefined)
    updatedParams.description = body.description
  if (body.visibility !== undefined) updatedParams.visibility = body.visibility
  if (body.status !== undefined) updatedParams.status = body.status
  if (body.health !== undefined) updatedParams.health = body.health
  if (body.priority !== undefined) updatedParams.priority = body.priority
  if (body.dependencyConflictMode !== undefined)
    updatedParams.dependencyConflictMode = body.dependencyConflictMode
  if (body.defaultDependencySatisfiedWhen !== undefined)
    updatedParams.defaultDependencySatisfiedWhen =
      body.defaultDependencySatisfiedWhen
  if (body.updateCadence !== undefined)
    updatedParams.updateCadence = body.updateCadence
  if (body.startDate !== undefined)
    updatedParams.startDate = nullableToDbUnixSeconds(body.startDate)
  if (body.targetDate !== undefined)
    updatedParams.targetDate = nullableToDbUnixSeconds(body.targetDate)
  if (body.startDatePrecision !== undefined)
    updatedParams.startDatePrecision = body.startDatePrecision
  if (body.targetDatePrecision !== undefined)
    updatedParams.targetDatePrecision = body.targetDatePrecision
  if (body.customerId !== undefined) updatedParams.customerId = body.customerId
  if (body.defaultWorkItemTypeId !== undefined)
    updatedParams.defaultWorkItemTypeId = body.defaultWorkItemTypeId
  if (body.position !== undefined) updatedParams.position = body.position

  let lead: ProjectLead | null | undefined
  if (body.leadUserId === null) lead = null
  else if (
    body.leadUserId !== undefined &&
    (body.leadUserId !== existing.leadUserId || !existing.leadMembershipId)
  ) {
    const resolvedLead = await resolveLead(organizationId, body.leadUserId)
    if (resolvedLead.error) return { data: null, error: resolvedLead.error }
    lead = resolvedLead.lead
  }

  const logoOwner = {
    organizationId,
    projectId,
    actorUserId: logoActorUserId(accessActor),
  }
  let logoFileId: string | null | undefined =
    body.logo === null ? null : undefined
  if (body.logo) {
    const staged = await stageProjectLogo(logoOwner, body.logo)
    if (staged.error) return staged
    logoFileId = staged.data
  }
  const expectedRevision =
    body.expectedRevision ??
    (logoFileId !== undefined ? existing.revision : undefined)
  const { updatedAt, ...data } = updatedParams
  const outcome = await repository.applyUpdate(tenant.id, projectId, {
    data,
    updatedAt,
    expectedRevision,
    ...(logoFileId !== undefined ? { logoFileId } : {}),
    lead,
    archived: body.archived,
    bumpRevision: Object.keys(body).some(
      (key) =>
        key !== 'identityObservation' &&
        key !== 'refreshIdentity' &&
        key !== 'expectedRevision'
    ),
    actor,
  })
  if (outcome.kind !== 'updated' && logoFileId)
    await retireProjectLogo(logoOwner, logoFileId)
  if (outcome.kind === 'not-found')
    return { data: null, error: getError('projects/project-not-found') }
  if (outcome.kind === 'revision-conflict')
    return {
      data: null,
      error: getError('projects/project-revision-conflict', {
        param: 'expectedRevision',
        description: `Expected revision ${expectedRevision} but the current revision is ${outcome.currentRevision}.`,
        details: {
          expectedRevision,
          currentRevision: outcome.currentRevision,
        },
      }),
    }
  if (outcome.retiredLogoFileId)
    await retireProjectLogo(logoOwner, outcome.retiredLogoFileId)
  const values = await customFields.listCustomFieldValuesForTenant(
    tenant.id,
    outcome.row.id
  )
  const cadence = await cadenceStatesFor(tenant.id, [outcome.row])
  return {
    data: serializeProject(
      outcome.row,
      undefined,
      values,
      cadence.get(outcome.row.id)
    ),
    error: null,
  }
}

/**
 * Removes a Project that was created moments ago by a flow that then failed
 * (for example Create-Project-from-Initiative). Not a user-facing delete: it
 * ignores DELETION_MODE because the Project holds no data yet.
 */
export async function discardNewProject(
  tenantId: string,
  projectId: string
): Promise<void> {
  await labels.deleteEntityLabels(tenantId, 'project', projectId)
  await repository.hardDelete(tenantId, projectId)
}

export async function remove(
  organizationId: string,
  projectId: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedProjectTombstone>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const existing = await repository.retrieve(tenant.id, projectId)
  if (!existing)
    return { data: null, error: getError('projects/project-not-found') }

  if (process.env.DELETION_MODE === 'hard') {
    await labels.deleteEntityLabels(tenant.id, 'project', projectId)
    await repository.hardDelete(tenant.id, projectId)
    // Dynamic import: coordination depends on this module.
    const coordination = await import('../coordination/index.js')
    await coordination.removeSubjectRows(tenant.id, 'project', projectId)
  } else {
    await repository.archive(
      tenant.id,
      projectId,
      toDbUnixSeconds(nowUnixSeconds()),
      actor
    )
  }

  return {
    data: { object: 'projects.project', id: projectId, deleted: true },
    error: null,
  }
}

export async function listMembers(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<SerializedProjectMember[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const project = await repository.retrieve(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  return {
    data: (await repository.listMembers(projectId)).map(serializeMember),
    error: null,
  }
}

export async function addMember(
  organizationId: string,
  projectId: string,
  input: { userId: string; role?: string },
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedProjectMember>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const project = await repository.retrieve(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const existingMember = await repository.retrieveMember(
    projectId,
    input.userId
  )
  if (existingMember)
    return { data: null, error: getError('projects/member-exists') }

  // A lead member is the legacy mirror of the canonical lead, so it can only
  // be created by changing the lead through the single lead writer.
  let lead: ProjectLead | undefined
  if (input.role === 'lead') {
    const resolvedLead = await resolveLead(organizationId, input.userId)
    if (resolvedLead.error) return { data: null, error: resolvedLead.error }
    lead = resolvedLead.lead
  }

  const member = await repository.addMember({
    tenantId: tenant.id,
    actor,
    lead,
    member: {
      id: generateId('projectMember'),
      projectId,
      userId: input.userId,
      role: input.role ?? 'member',
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
    },
  })

  return { data: serializeMember(member), error: null }
}

export async function removeMember(
  organizationId: string,
  projectId: string,
  userId: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedProjectMemberTombstone>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const tenant = resolved.tenant

  const project = await repository.retrieve(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const existingMember = await repository.retrieveMember(projectId, userId)
  if (!existingMember)
    return { data: null, error: getError('projects/member-not-found') }
  if (project.leadUserId === userId)
    return {
      data: null,
      error: getError('projects/project-lead-collaborator-required'),
    }

  await repository.removeMember(tenant.id, projectId, userId, actor)
  return {
    data: {
      object: 'projects.project-member',
      id: existingMember.id,
      deleted: true,
    },
    error: null,
  }
}
