import { INITIATIVE_MAX_DEPTH } from '@876/projects/contracts'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  inIdOrder,
  pageOfIds,
  type IdPageRequest,
} from '../../platform/views/id-page.js'
import type { ProjectsError } from '../../http/errors.js'
import type { ProjectActor } from '../projects/project-activity.js'
import {
  diffInitiativeEvents,
  recordInitiativeEvents,
  type InitiativeEvent,
} from './initiatives.activity.js'
import type { InitiativeRow } from './initiatives.serializers.js'

export type Tx = Prisma.TransactionClient

export function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn)
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

/** Hard stop for recursive walks, so corrupt data can never loop. */
const WALK_LIMIT = INITIATIVE_MAX_DEPTH * 2

/**
 * Serialises every hierarchy write of one tenant. READ COMMITTED would let
 * A->B and B->A commit concurrently, so the lock is taken before the ancestor
 * walk and held until commit.
 */
export async function lockTree(tx: Tx, tenantId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`initiative-tree:${tenantId}`}))`
}

/** The chain from `startId` to its root, `startId` first (depth 1). */
export async function ancestorChain(
  tx: Tx,
  tenantId: string,
  startId: string
): Promise<{ id: string; depth: number }[]> {
  return tx.$queryRaw<{ id: string; depth: number }[]>`
    WITH RECURSIVE chain AS (
      SELECT id, parent_initiative_id, 1 AS depth
      FROM projects_initiatives
      WHERE tenant_id = ${tenantId} AND id = ${startId}
      UNION ALL
      SELECT p.id, p.parent_initiative_id, chain.depth + 1
      FROM projects_initiatives p
      JOIN chain ON p.id = chain.parent_initiative_id
      WHERE p.tenant_id = ${tenantId} AND chain.depth < ${WALK_LIMIT}
    )
    SELECT id, depth FROM chain ORDER BY depth`
}

/** Levels in the subtree under and including `rootId` (a leaf is 1). */
export async function subtreeHeight(
  tx: Tx,
  tenantId: string,
  rootId: string
): Promise<number> {
  const rows = await tx.$queryRaw<{ height: number | null }[]>`
    WITH RECURSIVE sub AS (
      SELECT id, 1 AS depth
      FROM projects_initiatives
      WHERE tenant_id = ${tenantId} AND id = ${rootId}
      UNION ALL
      SELECT c.id, sub.depth + 1
      FROM projects_initiatives c
      JOIN sub ON c.parent_initiative_id = sub.id
      WHERE c.tenant_id = ${tenantId} AND sub.depth < ${WALK_LIMIT}
    )
    SELECT max(depth)::int AS height FROM sub`
  return rows[0]?.height ?? 1
}

export function findById(
  client: Tx | typeof prisma,
  tenantId: string,
  id: string
) {
  return client.initiative.findFirst({ where: { tenantId, id } })
}

export function findBySlug(tenantId: string, slug: string) {
  return prisma.initiative.findUnique({
    where: { tenantId_slug: { tenantId, slug } },
  })
}

export async function activeTeamExists(
  client: Tx | typeof prisma,
  tenantId: string,
  teamId: string
): Promise<boolean> {
  const team = await client.team.findFirst({
    where: { id: teamId, tenantId, status: 'active' },
    select: { id: true },
  })
  return team !== null
}

export type ListFilters = {
  status?: string
  health?: string
  priority?: string
  ownerUserId?: string
  leadTeamId?: string
  parentInitiativeId?: string | null
  idIn?: string[]
  targetDateFrom?: bigint
  targetDateTo?: bigint
  q?: string
  includeArchived?: boolean
}

export async function list(
  tenantId: string,
  filters: ListFilters,
  page: { limit: number; startingAfter?: string }
): Promise<InitiativeRow[]> {
  return prisma.initiative.findMany({
    where: whereFor(tenantId, filters),
    cursor: page.startingAfter ? { id: page.startingAfter } : undefined,
    skip: page.startingAfter ? 1 : 0,
    take: page.limit + 1,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

/** One page of a view's Initiatives, in the view's own order. */
export async function pageOfViewInitiatives(
  tenantId: string,
  filters: ListFilters,
  viewWhere: Prisma.InitiativeWhereInput,
  orderBy: Prisma.InitiativeOrderByWithRelationInput[],
  page: IdPageRequest
): Promise<{ rows: InitiativeRow[]; hasMore: boolean; totalCount: number }> {
  const where = { AND: [whereFor(tenantId, filters), viewWhere] }
  const ids = (
    await prisma.initiative.findMany({ where, orderBy, select: { id: true } })
  ).map((row) => row.id)
  const slice = pageOfIds(ids, page)
  const rows = await prisma.initiative.findMany({
    where: { AND: [where, { id: { in: slice.ids } }] },
  })
  return {
    rows: inIdOrder(rows, slice.ids),
    hasMore: slice.hasMore,
    totalCount: ids.length,
  }
}

export function count(tenantId: string, filters: ListFilters) {
  return prisma.initiative.count({ where: whereFor(tenantId, filters) })
}

function whereFor(
  tenantId: string,
  f: ListFilters
): Prisma.InitiativeWhereInput {
  return {
    tenantId,
    ...(f.status ? { status: f.status } : {}),
    ...(f.health ? { health: f.health } : {}),
    ...(f.priority ? { priority: f.priority } : {}),
    ...(f.ownerUserId ? { ownerUserId: f.ownerUserId } : {}),
    ...(f.leadTeamId ? { leadTeamId: f.leadTeamId } : {}),
    ...(f.parentInitiativeId !== undefined
      ? { parentInitiativeId: f.parentInitiativeId }
      : {}),
    ...(f.idIn ? { id: { in: f.idIn } } : {}),
    ...(f.targetDateFrom !== undefined || f.targetDateTo !== undefined
      ? {
          targetDate: {
            ...(f.targetDateFrom !== undefined
              ? { gte: f.targetDateFrom }
              : {}),
            ...(f.targetDateTo !== undefined ? { lte: f.targetDateTo } : {}),
          },
        }
      : {}),
    ...(f.q ? { name: { contains: f.q, mode: 'insensitive' as const } } : {}),
    ...(f.includeArchived ? {} : { archivedAt: null }),
  }
}

/** Initiative ids carrying a Label, bounded; a filter input, not a listing. */
export async function initiativeIdsWithLabel(
  tenantId: string,
  labelId: string
): Promise<string[]> {
  const rows = await prisma.entityLabel.findMany({
    where: {
      tenantId,
      subjectType: 'initiative',
      // A label group matches any of its children.
      label: { OR: [{ id: labelId }, { parentId: labelId }] },
    },
    select: { subjectId: true },
    take: 5000,
  })
  return rows.map((row) => row.subjectId)
}

export async function initiativeIdsOfProject(
  tenantId: string,
  projectId: string
): Promise<string[]> {
  const rows = await prisma.initiativeProject.findMany({
    where: { tenantId, projectId },
    select: { initiativeId: true },
    take: 5000,
  })
  return rows.map((row) => row.initiativeId)
}

export function insert(tx: Tx, data: Prisma.InitiativeUncheckedCreateInput) {
  return tx.initiative.create({ data })
}

export type UpdateOutcome =
  | { kind: 'updated'; row: InitiativeRow }
  | { kind: 'not-found' }
  | { kind: 'revision-conflict'; currentRevision: number }
  | { kind: 'rejected'; error: ProjectsError }

/** Row-locked update with optimistic revision check and activity events. */
export async function applyUpdate(
  tenantId: string,
  id: string,
  plan: {
    data: Prisma.InitiativeUncheckedUpdateInput
    updatedAt: bigint
    expectedRevision?: number
    archived?: boolean
    actor: ProjectActor
    extraEvents?: InitiativeEvent[]
    /** Take the tenant hierarchy lock before the row lock (fixed order). */
    lockHierarchy?: boolean
    guard?: (tx: Tx, before: InitiativeRow) => Promise<ProjectsError | null>
  }
): Promise<UpdateOutcome> {
  return prisma.$transaction(async (tx) => {
    if (plan.lockHierarchy) await lockTree(tx, tenantId)
    await tx.$queryRaw`SELECT id FROM projects_initiatives WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`
    const before = await findById(tx, tenantId, id)
    if (!before) return { kind: 'not-found' } as const
    if (
      plan.expectedRevision !== undefined &&
      before.revision !== plan.expectedRevision
    )
      return {
        kind: 'revision-conflict',
        currentRevision: before.revision,
      } as const
    const rejected = await plan.guard?.(tx, before)
    if (rejected) return { kind: 'rejected', error: rejected } as const
    const row = await tx.initiative.update({
      where: { id },
      data: {
        ...plan.data,
        ...(plan.archived === undefined
          ? {}
          : { archivedAt: plan.archived ? plan.updatedAt : null }),
        updatedAt: plan.updatedAt,
        revision: { increment: 1 },
      },
    })
    await recordInitiativeEvents(tx, {
      tenantId,
      initiativeId: id,
      actor: plan.actor,
      createdAt: plan.updatedAt,
      events: [
        ...diffInitiativeEvents(before, row),
        ...(plan.extraEvents ?? []),
      ],
    })
    return { kind: 'updated', row } as const
  })
}

/** Writes health inside the caller's transaction; used by published Updates. */
export async function setHealth(
  tx: Tx,
  tenantId: string,
  id: string,
  health: string,
  updatedAt: bigint,
  actor: ProjectActor
): Promise<void> {
  const before = await findById(tx, tenantId, id)
  if (!before || before.health === health) return
  await tx.initiative.update({
    where: { id },
    data: { health, updatedAt, revision: { increment: 1 } },
  })
  await recordInitiativeEvents(tx, {
    tenantId,
    initiativeId: id,
    actor,
    createdAt: updatedAt,
    events: [{ type: 'health_changed', from: before.health, to: health }],
  })
}

export async function hardDelete(tenantId: string, id: string) {
  await prisma.$transaction(async (tx) => {
    await lockTree(tx, tenantId)
    await tx.initiative.updateMany({
      where: { tenantId, parentInitiativeId: id },
      data: { parentInitiativeId: null },
    })
    await tx.initiative.delete({ where: { tenantId_id: { tenantId, id } } })
  })
}

export function listChildren(
  tenantId: string,
  parentId: string,
  page: { limit: number; startingAfter?: string }
) {
  return prisma.initiative.findMany({
    where: { tenantId, parentInitiativeId: parentId, archivedAt: null },
    cursor: page.startingAfter ? { id: page.startingAfter } : undefined,
    skip: page.startingAfter ? 1 : 0,
    take: page.limit + 1,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
}

export function listEvents(
  tenantId: string,
  initiativeId: string,
  page: { limit: number; startingAfter?: string }
) {
  return prisma.activityEvent.findMany({
    where: { tenantId, entityType: 'initiative', entityId: initiativeId },
    cursor: page.startingAfter ? { id: page.startingAfter } : undefined,
    skip: page.startingAfter ? 1 : 0,
    take: page.limit + 1,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}
