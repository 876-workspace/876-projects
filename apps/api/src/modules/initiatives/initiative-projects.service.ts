import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  SYSTEM_ACTOR,
  type ProjectActor,
} from '../projects/project-activity.js'
import * as projects from '../projects/index.js'
import { recordInitiativeEvents } from './initiatives.activity.js'
import * as repository from './initiatives.repository.js'
import * as linkRepository from './initiative-projects.repository.js'
import type {
  AttachProjectBody,
  CreateInitiativeProjectBody,
} from './initiatives.schemas.js'
import {
  serializeInitiativeProject,
  serializeInitiativeSummary,
} from './initiatives.serializers.js'
import {
  resolveInitiative,
  tenantFor,
  type Page,
  type ServiceResult,
} from './initiatives.service.js'

type SerializedLink = ReturnType<typeof serializeInitiativeProject>

const now = () => toDbUnixSeconds(nowUnixSeconds())

async function context(organizationId: string, ref: string) {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { error: tenant.error }
  const initiative = await resolveInitiative(tenant.tenantId, ref)
  if (!initiative) return { error: getError('projects/initiative-not-found') }
  return { tenantId: tenant.tenantId, initiative }
}

export async function listProjects(
  organizationId: string,
  ref: string,
  query: { limit?: number; starting_after?: string },
  readableProjectIds?: readonly string[]
): Promise<ServiceResult<Page<SerializedLink>>> {
  const ctx = await context(organizationId, ref)
  if (ctx.error) return { data: null, error: ctx.error }
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 100)
  const [rows, totalCount] = await Promise.all([
    linkRepository.listLinks(
      ctx.tenantId,
      ctx.initiative.id,
      { limit, startingAfter: query.starting_after },
      readableProjectIds
    ),
    linkRepository.countLinks(
      ctx.tenantId,
      ctx.initiative.id,
      readableProjectIds
    ),
  ])
  const hasMore = rows.length > limit
  return {
    data: {
      items: (hasMore ? rows.slice(0, limit) : rows).map(
        serializeInitiativeProject
      ),
      hasMore,
      totalCount,
    },
    error: null,
  }
}

/**
 * Attaches a Project. The unique pair makes a concurrent duplicate lose with a
 * typed 409 rather than a 500; the tenant composite FKs make a cross-tenant
 * pair impossible even if the lookups were skipped.
 */
export async function attachProject(
  organizationId: string,
  ref: string,
  body: AttachProjectBody,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<ServiceResult<SerializedLink>> {
  const ctx = await context(organizationId, ref)
  if (ctx.error) return { data: null, error: ctx.error }
  const project = await projects.resolveProject(ctx.tenantId, body.projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return attachResolved(
    ctx.tenantId,
    ctx.initiative.id,
    project.id,
    body.position,
    actor
  )
}

async function attachResolved(
  tenantId: string,
  initiativeId: string,
  projectId: string,
  position: number | undefined,
  actor: ProjectActor
): Promise<ServiceResult<SerializedLink>> {
  const timestamp = now()
  const created = await repository.transaction(async (tx) => {
    const link = await linkRepository.insertLink(tx, {
      id: generateId('initiativeProject'),
      tenantId,
      initiativeId,
      projectId,
      position:
        position ??
        (await linkRepository.nextPosition(tx, tenantId, initiativeId)),
      createdAt: timestamp,
    })
    if (!link) return null
    await recordInitiativeEvents(tx, {
      tenantId,
      initiativeId,
      actor,
      createdAt: timestamp,
      events: [
        { type: 'project_attached', to: projectId, metadata: { projectId } },
      ],
    })
    return link
  })
  if (!created)
    return {
      data: null,
      error: getError('projects/initiative-project-already-attached'),
    }
  const row = await linkRepository.findLink(tenantId, initiativeId, projectId)
  return { data: serializeInitiativeProject(row!), error: null }
}

export async function detachProject(
  organizationId: string,
  ref: string,
  projectRef: string,
  actor: ProjectActor = SYSTEM_ACTOR
): Promise<
  ServiceResult<{
    object: 'projects.initiative-project'
    id: string
    deleted: true
  }>
> {
  const ctx = await context(organizationId, ref)
  if (ctx.error) return { data: null, error: ctx.error }
  const project = await projects.resolveProject(ctx.tenantId, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const timestamp = now()
  const removed = await repository.transaction(async (tx) => {
    const result = await linkRepository.deleteLink(
      tx,
      ctx.tenantId,
      ctx.initiative.id,
      project.id
    )
    if (result.count === 0) return false
    await recordInitiativeEvents(tx, {
      tenantId: ctx.tenantId,
      initiativeId: ctx.initiative.id,
      actor,
      createdAt: timestamp,
      events: [
        {
          type: 'project_detached',
          from: project.id,
          metadata: { projectId: project.id },
        },
      ],
    })
    return true
  })
  if (!removed)
    return {
      data: null,
      error: getError('projects/initiative-project-not-attached'),
    }
  return {
    data: {
      object: 'projects.initiative-project',
      id: `${ctx.initiative.id}:${project.id}`,
      deleted: true,
    },
    error: null,
  }
}

/** Sets the order of all attached Projects; the list must name each exactly once. */
export async function reorderProjects(
  organizationId: string,
  ref: string,
  projectIds: string[],
  readableProjectIds?: readonly string[]
): Promise<ServiceResult<Page<SerializedLink>>> {
  const ctx = await context(organizationId, ref)
  if (ctx.error) return { data: null, error: ctx.error }
  const ok = await repository.transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_initiatives WHERE tenant_id = ${ctx.tenantId} AND id = ${ctx.initiative.id} FOR UPDATE`
    const links = await linkRepository.listLinkIds(
      tx,
      ctx.tenantId,
      ctx.initiative.id
    )
    const byProject = new Map(links.map((link) => [link.projectId, link.id]))
    const unique = new Set(projectIds)
    if (
      unique.size !== projectIds.length ||
      unique.size !== byProject.size ||
      projectIds.some((id) => !byProject.has(id))
    )
      return false
    await linkRepository.setPositions(
      tx,
      projectIds.map((projectId, position) => ({
        id: byProject.get(projectId)!,
        position,
      }))
    )
    return true
  })
  if (!ok)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'projectIds',
        description:
          'projectIds must list every attached Project exactly once, by id.',
      }),
    }
  return listProjects(organizationId, ref, { limit: 100 }, readableProjectIds)
}

/**
 * Creates a Project through the Project service and attaches it. If the
 * attach cannot complete, the new Project is discarded so no orphan remains.
 */
export async function createProject(
  organizationId: string,
  ref: string,
  body: CreateInitiativeProjectBody,
  actor: ProjectActor = SYSTEM_ACTOR,
  creator?: { userId?: string | null; membershipId?: string | null }
): Promise<ServiceResult<{ project: unknown; link: SerializedLink }>> {
  const ctx = await context(organizationId, ref)
  if (ctx.error) return { data: null, error: ctx.error }
  const resolvedCreator =
    creator ??
    (actor.type === 'user' && actor.id ? { userId: actor.id } : undefined)
  const created = await projects.create(organizationId, body, resolvedCreator)
  if (created.error) return { data: null, error: created.error }
  try {
    const attached = await attachResolved(
      ctx.tenantId,
      ctx.initiative.id,
      created.data.id,
      undefined,
      actor
    )
    if (attached.error) {
      await projects.discardNewProject(ctx.tenantId, created.data.id)
      return { data: null, error: attached.error }
    }
    return { data: { project: created.data, link: attached.data }, error: null }
  } catch (error) {
    await projects.discardNewProject(ctx.tenantId, created.data.id)
    throw error
  }
}

/** Reverse lookup: the active Initiatives a Project belongs to, bounded. */
export async function initiativesOfProject(
  tenantId: string,
  projectId: string,
  limit = 10
) {
  const [rows, total] = await Promise.all([
    linkRepository.initiativesOfProject(tenantId, projectId, limit),
    linkRepository.countInitiativesOfProject(tenantId, projectId),
  ])
  return {
    items: rows.map((row) => serializeInitiativeSummary(row.initiative)),
    total,
  }
}

export async function listInitiativesOfProject(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<Page<ReturnType<typeof serializeInitiativeSummary>>>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const project = await projects.resolveProject(tenant.tenantId, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const { items, total } = await initiativesOfProject(
    tenant.tenantId,
    project.id,
    100
  )
  return {
    data: { items, hasMore: total > items.length, totalCount: total },
    error: null,
  }
}

/** True when the Project is directly attached to the Initiative. */
export async function isProjectAttached(
  tenantId: string,
  initiativeId: string,
  projectId: string
): Promise<boolean> {
  return (
    (await linkRepository.findLink(tenantId, initiativeId, projectId)) !== null
  )
}
