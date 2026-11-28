import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import * as tenants from '../tenants/index.js'
import type { KnowledgeActor, ProjectScope } from './project-access.js'

export {
  actorFromRequest,
  attachOrganizationProjectScope,
  canReadProject,
  canWriteProject,
  canWriteSharedScope,
  evaluateProjectAccess,
  getAccessibleProjectScope,
  getRequestProjectAccessScope,
  hiddenProjectIds,
  isOrganizationAdminRole,
  requireProjectAccess,
  requireProjectAccessByMethod,
  requireProjectAccessVia,
  resolveProjectActor,
  resolveProjectScope,
  type AccessibleProjectScope,
  type KnowledgeActor,
  type ProjectAccessDecision,
  type ProjectAccessRow,
  type ProjectScope,
} from './project-access.js'

export const isPerson = (
  actor: KnowledgeActor
): actor is KnowledgeActor & { userId: string } =>
  actor.kind === 'person' && actor.userId !== null

export function requirePerson(actor: KnowledgeActor): ProjectsError | null {
  return isPerson(actor) ? null : getError('projects/knowledge-person-required')
}

export async function resolveTenantId(
  organizationId: string
): Promise<
  { tenantId: string; error: null } | { tenantId: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { tenantId: tenant.id, error: null }
    : { tenantId: null, error: getError('projects/tenant-not-found') }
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
