import type { Request, Response } from 'express'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { generateId } from '../../platform/ids.js'
import { isAgentCaller } from '../delivery/delivery.decision-approval.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'

/**
 * Who is writing. Only a signed-in person can mark something agreed, rejected,
 * confirmed or reviewed (D02); an agent proposes and observes.
 */
export type KnowledgeActor = {
  kind: 'person' | 'agent' | 'service'
  userId: string | null
  executionId: string | null
  /** The project a delegated worker credential is limited to. */
  delegatedProjectId: string | null
  /** Team-enforced readable project IDs for organization-level reads, when active. */
  readableProjectIds?: ReadonlySet<string> | null
  /** Team-enforced editable project IDs for organization-level writes, when active. */
  editableProjectIds?: ReadonlySet<string> | null
  /**
   * The user a service key attested with a verified membership. It applies
   * project membership (private projects, viewer roles); it never makes the
   * actor a person, so it cannot agree, reject or review anything.
   */
  attestedUserId?: string | null
}

const WRITABLE_PROJECT_ROLES = new Set(['lead', 'editor', 'member'])

export function actorFromRequest(
  req: Request,
  res: Response,
  readableProjectIds: ReadonlySet<string> | null = null,
  editableProjectIds: ReadonlySet<string> | null = null,
  attestedUserId: string | null = null
): KnowledgeActor {
  const scopeSets = {
    ...(readableProjectIds ? { readableProjectIds } : {}),
    ...(editableProjectIds ? { editableProjectIds } : {}),
  }
  const delegation = res.locals.projectsDelegation as
    | { executionId?: string; claims?: { projectId?: string | null } }
    | undefined
  if (delegation) {
    return {
      kind: 'agent',
      userId: null,
      executionId: delegation.executionId ?? null,
      delegatedProjectId: delegation.claims?.projectId ?? null,
      ...scopeSets,
    }
  }
  const session = getSessionPrincipal(res)
  if (session && session.organizationId === req.params.organizationId) {
    return {
      kind: 'person',
      userId: session.userId,
      executionId: null,
      delegatedProjectId: null,
      ...scopeSets,
    }
  }
  // Service-tier credentials never attest a person via caller headers or body
  // fields: agreed, rejected, reviewed and confirmed require a server-verified
  // user session.
  const agent = isAgentCaller((name) => req.header(name), res.locals)
  const executionId = agent
    ? (req.header('x-issue-actor-id')?.trim() ||
        req.header('x-876-agent-session')?.trim() ||
        null)
    : null
  return {
    kind: agent ? 'agent' : 'service',
    userId: null,
    executionId,
    delegatedProjectId: null,
    ...scopeSets,
    ...(attestedUserId ? { attestedUserId } : {}),
  }
}

export const isPerson = (actor: KnowledgeActor): actor is KnowledgeActor & {
  userId: string
} => actor.kind === 'person' && actor.userId !== null

export function requirePerson(actor: KnowledgeActor): ProjectsError | null {
  return isPerson(actor) ? null : getError('projects/knowledge-person-required')
}

export type ProjectScope = {
  tenantId: string
  projectId: string
  projectKey: string
}

/**
 * A private project is read only by its members, a worker credential issued
 * for it, and a service credential with no person behind it (a service key
 * reads the whole organization today; the access function that replaces this
 * arrives with the people-and-projects phase). A hidden project is "not
 * found", never "locked".
 */
export async function canReadProject(
  project: { id: string; tenantId: string; visibility: string },
  actor: KnowledgeActor
): Promise<boolean> {
  if (actor.delegatedProjectId) return actor.delegatedProjectId === project.id
  if (actor.readableProjectIds && !actor.readableProjectIds.has(project.id))
    return false
  if (project.visibility !== 'private') return true
  const memberUserId = actor.userId ?? actor.attestedUserId ?? null
  if (memberUserId === null) return actor.kind === 'service'
  const member = await prisma.projectMember.findFirst({
    where: {
      tenantId: project.tenantId,
      projectId: project.id,
      userId: memberUserId,
    },
    select: { id: true },
  })
  return member !== null
}

/**
 * Writes require project read access (hidden private projects still appear as
 * not found) and, for people, a project role above viewer.
 */
export async function canWriteProject(
  project: { id: string; tenantId: string; visibility: string },
  actor: KnowledgeActor
): Promise<{ ok: true } | { ok: false; error: ProjectsError }> {
  if (actor.delegatedProjectId)
    return actor.delegatedProjectId === project.id
      ? { ok: true }
      : { ok: false, error: getError('projects/project-not-found') }
  if (actor.readableProjectIds && !actor.readableProjectIds.has(project.id))
    return { ok: false, error: getError('projects/project-not-found') }
  if (actor.editableProjectIds && !actor.editableProjectIds.has(project.id))
    return { ok: false, error: getError('projects/forbidden') }
  const memberUserId = actor.userId ?? actor.attestedUserId ?? null
  if (actor.kind === 'service' && memberUserId === null) return { ok: true }
  if (memberUserId === null)
    return project.visibility === 'private'
      ? { ok: false, error: getError('projects/project-not-found') }
      : { ok: true }
  const member = await prisma.projectMember.findFirst({
    where: {
      tenantId: project.tenantId,
      projectId: project.id,
      userId: memberUserId,
    },
    select: { id: true, role: true },
  })
  if (project.visibility === 'private' && !member)
    return { ok: false, error: getError('projects/project-not-found') }
  if (member && !WRITABLE_PROJECT_ROLES.has(member.role))
    return { ok: false, error: getError('projects/forbidden') }
  return { ok: true }
}

/**
 * Shared (organization-wide) records belong to no project, so writing one needs
 * write access to every project in the organization. A worker credential is
 * limited to one project and never writes shared records through knowledge
 * sync or rebind.
 */
export async function canWriteSharedScope(
  tenantId: string,
  actor: KnowledgeActor
): Promise<{ ok: true } | { ok: false; error: ProjectsError }> {
  if (actor.delegatedProjectId)
    return { ok: false, error: getError('projects/forbidden') }
  const all = await prisma.project.findMany({
    where: { tenantId },
    select: { id: true, tenantId: true, visibility: true },
  })
  for (const project of all) {
    const access = await canWriteProject(project, actor)
    if (!access.ok) return { ok: false, error: getError('projects/forbidden') }
  }
  return { ok: true }
}

export async function resolveTenantId(
  organizationId: string
): Promise<{ tenantId: string; error: null } | { tenantId: null; error: ProjectsError }> {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { tenantId: tenant.id, error: null }
    : { tenantId: null, error: getError('projects/tenant-not-found') }
}

export async function resolveProjectScope(
  organizationId: string,
  projectRef: string,
  actor: KnowledgeActor,
  access: 'read' | 'write' = 'read'
): Promise<
  { scope: ProjectScope; error: null } | { scope: null; error: ProjectsError }
> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { scope: null, error: tenant.error }
  const project = await projects.resolveProject(tenant.tenantId, projectRef)
  const visibility = project
    ? await prisma.project.findFirst({
        where: { id: project.id, tenantId: tenant.tenantId },
        select: { id: true, tenantId: true, visibility: true },
      })
    : null
  if (!project || !visibility)
    return { scope: null, error: getError('projects/project-not-found') }
  if (access === 'write') {
    const writeAccess = await canWriteProject(visibility, actor)
    if (!writeAccess.ok) return { scope: null, error: writeAccess.error }
  } else if (!(await canReadProject(visibility, actor))) {
    return { scope: null, error: getError('projects/project-not-found') }
  }
  return {
    scope: {
      tenantId: tenant.tenantId,
      projectId: project.id,
      projectKey: project.key,
    },
    error: null,
  }
}

/** Projects the actor may not read, to leave out of organization-wide lists. */
export async function hiddenProjectIds(
  tenantId: string,
  actor: KnowledgeActor
): Promise<string[]> {
  if (
    actor.kind === 'service' &&
    !actor.readableProjectIds &&
    !actor.attestedUserId
  )
    return []
  if (actor.delegatedProjectId) {
    const otherProjects = await prisma.project.findMany({
      where: { tenantId, id: { not: actor.delegatedProjectId } },
      select: { id: true },
    })
    return otherProjects.map((project) => project.id)
  }
  const candidates = await prisma.project.findMany({
    where: actor.readableProjectIds
      ? { tenantId }
      : { tenantId, visibility: 'private' },
    select: { id: true, tenantId: true, visibility: true },
  })
  const hidden: string[] = []
  for (const project of candidates)
    if (!(await canReadProject(project, actor))) hidden.push(project.id)
  return hidden
}

export function resolveEntity(
  tx: Prisma.TransactionClient | typeof prisma,
  scope: ProjectScope,
  entityRef: string
) {
  return tx.softwareEntity.findFirst({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      ...(entityRef.startsWith('swent_')
        ? { id: entityRef }
        : { OR: [{ key: entityRef }, { slug: entityRef }] }),
    },
    select: { id: true, key: true, name: true, kind: true },
  })
}

/** An audit event on the shared activity log, written in the caller's transaction. */
export async function recordKnowledgeEvent(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    projectId: string | null
    actor: KnowledgeActor
    entityType: string
    entityId: string
    eventType: string
    at: bigint
    metadata?: Record<string, string | number | boolean | null>
  }
): Promise<void> {
  await tx.activityEvent.create({
    data: {
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType:
        params.actor.kind === 'person'
          ? 'user'
          : params.actor.kind === 'agent'
            ? 'agent'
            : 'system',
      actorId: params.actor.userId ?? params.actor.executionId,
      entityType: params.entityType,
      entityId: params.entityId,
      eventType: params.eventType,
      metadata: { projectId: params.projectId, ...params.metadata },
      createdAt: params.at,
    },
  })
}

/** A unique-constraint failure from Prisma. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

export function pageOf<T extends { id: string }>(
  rows: T[],
  limit: number,
  url: string
) {
  const hasMore = rows.length > limit
  return {
    object: 'list' as const,
    data: hasMore ? rows.slice(0, limit) : rows,
    has_more: hasMore,
    total_count: null,
    url,
  }
}

export const DEFAULT_PAGE = 25
export const MAX_PAGE = 50
