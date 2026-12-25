import { INITIATIVE_MAX_DEPTH } from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as labels from '../labels/index.js'
import {
  SYSTEM_ACTOR,
  type ProjectActor,
} from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import type { ListViewer } from '../list-views/index.js'
import { resolveInitiativeView } from './initiative-view.js'
import { recordInitiativeEvents } from './initiatives.activity.js'
import * as repository from './initiatives.repository.js'
import type {
  CreateInitiativeBody,
  ListInitiativesQuery,
  UpdateInitiativeBody,
} from './initiatives.schemas.js'
import {
  serializeInitiative,
  type InitiativeRow,
  type SerializedInitiative,
} from './initiatives.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type Page<T> = {
  items: T[]
  hasMore: boolean
  totalCount: number | null
}

const now = () => toDbUnixSeconds(nowUnixSeconds())

export async function tenantFor(
  organizationId: string
): Promise<
  { tenantId: string; error: null } | { tenantId: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenantId: null, error: getError('projects/tenant-not-found') }
  return { tenantId: tenant.id, error: null }
}

/** Resolves an Initiative by id or slug inside the tenant. */
export async function resolveInitiative(
  tenantId: string,
  ref: string
): Promise<InitiativeRow | null> {
  if (ref.startsWith('ini_')) {
    const byId = await repository.findById(prisma, tenantId, ref)
    if (byId) return byId
  }
  return repository.findBySlug(tenantId, ref)
}

function slugBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'initiative'
  )
}

async function validateOwner(
  organizationId: string,
  ownerUserId: string | null | undefined,
  current: string | null
): Promise<ProjectsError | null> {
  if (!ownerUserId || ownerUserId === current) return null
  try {
    const person = (await loadCoreTeamPeople(organizationId)).find(
      (row) =>
        row.userId === ownerUserId &&
        row.status === 'active' &&
        row.projectsAccess
    )
    return person ? null : getError('projects/invalid-initiative-owner')
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return getError('projects/identity-unavailable')
    throw error
  }
}

async function validateLeadTeam(
  tenantId: string,
  teamId: string | null | undefined
): Promise<ProjectsError | null> {
  if (!teamId) return null
  return (await repository.activeTeamExists(prisma, tenantId, teamId))
    ? null
    : getError('projects/team-not-found')
}

/**
 * Hierarchy rules, evaluated inside the caller's transaction after the tenant
 * lock is held: the parent exists, is not the Initiative or one of its
 * descendants, and the resulting depth, counting the moved subtree's own
 * height, stays within the cap.
 */
export async function checkParent(
  tx: repository.Tx,
  tenantId: string,
  movedId: string | null,
  parentId: string
): Promise<ProjectsError | null> {
  const chain = await repository.ancestorChain(tx, tenantId, parentId)
  if (chain.length === 0)
    return getError('projects/initiative-not-found', {
      param: 'parentInitiativeId',
    })
  if (movedId && chain.some((entry) => entry.id === movedId))
    return getError('projects/initiative-parent-cycle')
  const height = movedId
    ? await repository.subtreeHeight(tx, tenantId, movedId)
    : 1
  const depth = Math.max(...chain.map((entry) => entry.depth))
  if (depth + height > INITIATIVE_MAX_DEPTH)
    return getError('projects/initiative-depth-exceeded', {
      details: { maxDepth: INITIATIVE_MAX_DEPTH, depth: depth + height },
    })
  return null
}

export async function list(
  organizationId: string,
  query: ListInitiativesQuery,
  /** Who reads saved views; without one, only shared views resolve. */
  viewer: ListViewer = {
    userId: null,
    permissions: [],
    readableProjectIds: null,
  }
): Promise<ServiceResult<Page<SerializedInitiative>>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)

  let idIn: string[] | undefined
  const narrow = (ids: string[]) => {
    idIn = idIn ? idIn.filter((id) => ids.includes(id)) : ids
  }
  if (query.labelId)
    narrow(await repository.initiativeIdsWithLabel(tenantId, query.labelId))
  if (query.projectId)
    narrow(await repository.initiativeIdsOfProject(tenantId, query.projectId))

  const filters: repository.ListFilters = {
    status: query.status,
    health: query.health,
    priority: query.priority,
    ownerUserId: query.ownerUserId,
    leadTeamId: query.leadTeamId,
    idIn,
    q: query.q,
    includeArchived: query.include_archived === 'true',
    ...(query.targetDateFrom !== undefined
      ? { targetDateFrom: toDbUnixSeconds(query.targetDateFrom) }
      : {}),
    ...(query.targetDateTo !== undefined
      ? { targetDateTo: toDbUnixSeconds(query.targetDateTo) }
      : {}),
  }
  if (query.parentInitiativeId) {
    if (query.parentInitiativeId === 'none') filters.parentInitiativeId = null
    else {
      const parent = await resolveInitiative(tenantId, query.parentInitiativeId)
      if (!parent)
        return { data: null, error: getError('projects/initiative-not-found') }
      filters.parentInitiativeId = parent.id
    }
  }

  const view = await resolveInitiativeView(
    organizationId,
    tenantId,
    query,
    viewer
  )
  if (view.error !== null) return { data: null, error: view.error }

  let pagedRows
  let hasMore
  let totalCount
  if (view.data) {
    const page = await repository.pageOfViewInitiatives(
      tenantId,
      filters,
      view.data.where,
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
    const rows = await repository.list(tenantId, filters, {
      limit,
      startingAfter: query.starting_after,
    })
    hasMore = rows.length > limit
    pagedRows = hasMore ? rows.slice(0, limit) : rows
    totalCount = await repository.count(tenantId, filters)
  }
  const cadence = await cadenceStatesFor(tenantId, pagedRows)
  return {
    data: {
      items: pagedRows.map((row) =>
        serializeInitiative(row, cadence.get(row.id))
      ),
      hasMore,
      totalCount,
    },
    error: null,
  }
}

export async function create(
  organizationId: string,
  body: CreateInitiativeBody,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedInitiative>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId

  const ownerError = await validateOwner(organizationId, body.ownerUserId, null)
  if (ownerError) return { data: null, error: ownerError }
  const teamError = await validateLeadTeam(tenantId, body.leadTeamId)
  if (teamError) return { data: null, error: teamError }

  let parentId: string | null = null
  if (body.parentInitiativeId) {
    const parent = await resolveInitiative(tenantId, body.parentInitiativeId)
    if (!parent)
      return {
        data: null,
        error: getError('projects/initiative-not-found', {
          param: 'parentInitiativeId',
        }),
      }
    parentId = parent.id
  }

  const base = slugBase(body.name)
  const timestamp = now()
  for (let attempt = 0; attempt < 8; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
    try {
      const outcome = await repository.transaction(async (tx) => {
        if (parentId) {
          await repository.lockTree(tx, tenantId)
          const rejected = await checkParent(tx, tenantId, null, parentId)
          if (rejected) return { rejected }
        }
        const row = await repository.insert(tx, {
          id: generateId('initiative'),
          tenantId,
          name: body.name,
          slug,
          summary: body.summary ?? null,
          description: body.description ?? null,
          status: body.status ?? 'proposed',
          priority: body.priority ?? 'none',
          updateCadence: body.updateCadence ?? 'off',
          ownerUserId: body.ownerUserId ?? null,
          leadTeamId: body.leadTeamId ?? null,
          startDate: nullableToDbUnixSeconds(body.startDate),
          targetDate: nullableToDbUnixSeconds(body.targetDate),
          startDatePrecision: body.startDatePrecision ?? 'day',
          targetDatePrecision: body.targetDatePrecision ?? 'day',
          parentInitiativeId: parentId,
          position: body.position ?? 0,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        await recordInitiativeEvents(tx, {
          tenantId,
          initiativeId: row.id,
          actor,
          createdAt: timestamp,
          events: [{ type: 'created', to: row.status }],
        })
        return { row }
      })
      if ('rejected' in outcome && outcome.rejected)
        return { data: null, error: outcome.rejected }
      return { data: serializeInitiative(outcome.row!), error: null }
    } catch (error) {
      if (!repository.isUniqueViolation(error)) throw error
    }
  }
  throw new Error('Could not allocate a unique Initiative slug.')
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
  return coordination.getSubjectCadenceStatesMany(tenantId, 'initiative', rows)
}

export async function retrieve(
  organizationId: string,
  ref: string
): Promise<ServiceResult<SerializedInitiative>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await resolveInitiative(tenant.tenantId, ref)
  if (!row)
    return { data: null, error: getError('projects/initiative-not-found') }
  const cadence = await cadenceStatesFor(tenant.tenantId, [row])
  return { data: serializeInitiative(row, cadence.get(row.id)), error: null }
}

function revisionConflict(
  expected: number | undefined,
  current: number
): ProjectsError {
  return getError('projects/initiative-revision-conflict', {
    param: 'expectedRevision',
    description: `Expected revision ${expected} but the current revision is ${current}.`,
    details: { expectedRevision: expected ?? null, currentRevision: current },
  })
}

export async function update(
  organizationId: string,
  ref: string,
  body: UpdateInitiativeBody,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedInitiative>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const existing = await resolveInitiative(tenantId, ref)
  if (!existing)
    return { data: null, error: getError('projects/initiative-not-found') }

  const ownerError = await validateOwner(
    organizationId,
    body.ownerUserId,
    existing.ownerUserId
  )
  if (ownerError) return { data: null, error: ownerError }
  if (body.leadTeamId !== existing.leadTeamId) {
    const teamError = await validateLeadTeam(tenantId, body.leadTeamId)
    if (teamError) return { data: null, error: teamError }
  }

  const data: Parameters<typeof repository.applyUpdate>[2]['data'] = {}
  if (body.name !== undefined) data.name = body.name
  if (body.summary !== undefined) data.summary = body.summary
  if (body.description !== undefined) data.description = body.description
  if (body.status !== undefined) data.status = body.status
  if (body.priority !== undefined) data.priority = body.priority
  if (body.updateCadence !== undefined) data.updateCadence = body.updateCadence
  if (body.ownerUserId !== undefined) data.ownerUserId = body.ownerUserId
  if (body.leadTeamId !== undefined) data.leadTeamId = body.leadTeamId
  if (body.startDate !== undefined)
    data.startDate = nullableToDbUnixSeconds(body.startDate)
  if (body.targetDate !== undefined)
    data.targetDate = nullableToDbUnixSeconds(body.targetDate)
  if (body.startDatePrecision !== undefined)
    data.startDatePrecision = body.startDatePrecision
  if (body.targetDatePrecision !== undefined)
    data.targetDatePrecision = body.targetDatePrecision
  if (body.position !== undefined) data.position = body.position

  const outcome = await repository.applyUpdate(tenantId, existing.id, {
    data,
    updatedAt: now(),
    expectedRevision: body.expectedRevision,
    archived: body.archived,
    actor,
  })
  return finish(outcome, body.expectedRevision)
}

function finish(
  outcome: repository.UpdateOutcome,
  expectedRevision: number | undefined
): ServiceResult<SerializedInitiative> {
  switch (outcome.kind) {
    case 'not-found':
      return { data: null, error: getError('projects/initiative-not-found') }
    case 'revision-conflict':
      return {
        data: null,
        error: revisionConflict(expectedRevision, outcome.currentRevision),
      }
    case 'rejected':
      return { data: null, error: outcome.error }
    case 'updated':
      return { data: serializeInitiative(outcome.row), error: null }
  }
}

/** Moves an Initiative under a new parent, or to the root with `null`. */
export async function reparent(
  organizationId: string,
  ref: string,
  parentRef: string | null,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedInitiative>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const existing = await resolveInitiative(tenantId, ref)
  if (!existing)
    return { data: null, error: getError('projects/initiative-not-found') }
  let parentId: string | null = null
  if (parentRef) {
    const parent = await resolveInitiative(tenantId, parentRef)
    if (!parent)
      return {
        data: null,
        error: getError('projects/initiative-not-found', {
          param: 'parentInitiativeId',
        }),
      }
    parentId = parent.id
  }
  const outcome = await repository.applyUpdate(tenantId, existing.id, {
    data: { parentInitiativeId: parentId },
    updatedAt: now(),
    actor,
    lockHierarchy: true,
    guard: async (tx, before) =>
      parentId && parentId !== before.parentInitiativeId
        ? checkParent(tx, tenantId, before.id, parentId)
        : null,
  })
  return finish(outcome, undefined)
}

export async function listChildren(
  organizationId: string,
  ref: string,
  query: { limit?: number; starting_after?: string }
): Promise<ServiceResult<Page<SerializedInitiative>>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const parent = await resolveInitiative(tenant.tenantId, ref)
  if (!parent)
    return { data: null, error: getError('projects/initiative-not-found') }
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 100)
  const rows = await repository.listChildren(tenant.tenantId, parent.id, {
    limit,
    startingAfter: query.starting_after,
  })
  const hasMore = rows.length > limit
  return {
    data: {
      items: (hasMore ? rows.slice(0, limit) : rows).map((row) =>
        serializeInitiative(row)
      ),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}

/**
 * Soft archive by default; hard delete only under DELETION_MODE=hard. Children
 * keep existing: archiving never touches them and a hard delete lifts them to
 * the root.
 */
export async function remove(
  organizationId: string,
  ref: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<
  ServiceResult<{ object: 'projects.initiative'; id: string; deleted: true }>
> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const existing = await resolveInitiative(tenantId, ref)
  if (!existing)
    return { data: null, error: getError('projects/initiative-not-found') }

  if (process.env.DELETION_MODE === 'hard') {
    await repository.hardDelete(tenantId, existing.id)
    await labels.deleteEntityLabels(tenantId, 'initiative', existing.id)
    // Dynamic import: coordination depends on this module.
    const coordination = await import('../coordination/index.js')
    await coordination.removeSubjectRows(tenantId, 'initiative', existing.id)
  } else if (existing.archivedAt === null) {
    await repository.applyUpdate(tenantId, existing.id, {
      data: {},
      updatedAt: now(),
      archived: true,
      actor,
    })
  }
  return {
    data: { object: 'projects.initiative', id: existing.id, deleted: true },
    error: null,
  }
}

export async function listLabels(organizationId: string, ref: string) {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await resolveInitiative(tenant.tenantId, ref)
  if (!row)
    return { data: null, error: getError('projects/initiative-not-found') }
  return {
    data: await labels.listEntityLabels(tenant.tenantId, 'initiative', row.id),
    error: null,
  }
}

export async function setLabels(
  organizationId: string,
  ref: string,
  labelIds: string[]
) {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await resolveInitiative(tenant.tenantId, ref)
  if (!row)
    return { data: null, error: getError('projects/initiative-not-found') }
  return labels.setEntityLabels(tenant.tenantId, 'initiative', row.id, labelIds)
}

/** Called by coordination when an Update is published. */
export async function setHealth(
  tx: repository.Tx,
  tenantId: string,
  initiativeId: string,
  health: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<void> {
  await repository.setHealth(tx, tenantId, initiativeId, health, now(), actor)
}

export async function recordUpdatePublished(
  tx: repository.Tx,
  tenantId: string,
  initiativeId: string,
  updateId: string,
  health: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<void> {
  await recordInitiativeEvents(tx, {
    tenantId,
    initiativeId,
    actor,
    createdAt: now(),
    events: [{ type: 'update_published', to: health, metadata: { updateId } }],
  })
}

export type SerializedInitiativeEvent = {
  object: 'projects.initiative-event'
  id: string
  type: string
  actorType: string
  actorId: string | null
  from: string | null
  to: string | null
  createdAt: number
}

/** The Initiative's own activity, newest first. */
export async function listActivity(
  organizationId: string,
  ref: string,
  query: { limit?: number; starting_after?: string }
): Promise<ServiceResult<Page<SerializedInitiativeEvent>>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const initiative = await resolveInitiative(tenant.tenantId, ref)
  if (!initiative)
    return { data: null, error: getError('projects/initiative-not-found') }
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 100)
  const rows = await repository.listEvents(tenant.tenantId, initiative.id, {
    limit,
    startingAfter: query.starting_after,
  })
  const hasMore = rows.length > limit
  return {
    data: {
      items: (hasMore ? rows.slice(0, limit) : rows).map((row) => {
        const metadata = (row.metadata ?? {}) as Record<string, unknown>
        const text = (value: unknown) =>
          typeof value === 'string' ? value : null
        return {
          object: 'projects.initiative-event' as const,
          id: row.id,
          type: row.eventType.replace(/^initiative\./, ''),
          actorType: row.actorType,
          actorId: row.actorId,
          from: text(metadata.from),
          to: text(metadata.to),
          createdAt: Number(row.createdAt),
        }
      }),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}
