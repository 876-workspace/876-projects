import { prisma } from '../../db/index.js'
import {
  inIdOrder,
  pageOfIds,
  type IdPageRequest,
} from '../../platform/views/id-page.js'
import type { ProjectMemberRow, ProjectRow } from './projects.serializers.js'
import {
  storedProjectIdentitySchema,
  type ManualProjectIdentity,
  type ProjectIdentity,
  type ProjectIdentityObservation,
} from '@876/projects/project-identity'
import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { ensureDefaultProjectConfig } from '../docs/index.js'
import {
  diffProjectEvents,
  recordProjectEvents,
  type ProjectActor,
} from './project-activity.js'
import { applyProjectLead, type ProjectLead } from './project-lead.js'
import { rosterPersonWhere, upsertRosterPerson } from './project-roster.js'

export type ListProjectsOptions = {
  status?: string
  visibility?: string
  lead?: string
  memberUserId?: string
  memberMembershipId?: string
  q?: string
  includeArchived?: boolean
  excludeIds?: string[]
  limit: number
  startingAfter?: string
  endingBefore?: string
}

export type CountProjectsOptions = {
  status?: string
  visibility?: string
  lead?: string
  memberUserId?: string
  memberMembershipId?: string
  q?: string
  includeArchived?: boolean
  excludeIds?: string[]
}

export function buildWhereClause(
  tenantId: string,
  options: {
    status?: string
    visibility?: string
    lead?: string
    memberUserId?: string
    memberMembershipId?: string
    q?: string
    includeArchived?: boolean
    excludeIds?: string[]
  }
) {
  const memberKeys = rosterPersonWhere({
    userId: options.memberUserId,
    membershipId: options.memberMembershipId,
  })
  return {
    tenantId,
    ...(options.status ? { status: options.status } : {}),
    ...(options.visibility ? { visibility: options.visibility } : {}),
    ...(options.lead ? { leadUserId: options.lead } : {}),
    ...(memberKeys.length
      ? { members: { some: { tenantId, OR: memberKeys } } }
      : {}),
    ...(options.q
      ? { name: { contains: options.q, mode: 'insensitive' as const } }
      : {}),
    ...(options.includeArchived ? {} : { archivedAt: null }),
    ...(options.excludeIds?.length
      ? { id: { notIn: options.excludeIds } }
      : {}),
  }
}

export async function list(
  tenantId: string,
  options: ListProjectsOptions
): Promise<ProjectRow[]> {
  const where = buildWhereClause(tenantId, options)
  const cursorId = options.startingAfter ?? options.endingBefore

  const rows = await prisma.project.findMany({
    where,
    cursor: cursorId ? { id: cursorId } : undefined,
    skip: cursorId ? 1 : 0,
    take: options.endingBefore ? -(options.limit + 1) : options.limit + 1,
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { members: true },
      },
    },
  })

  return rows as ProjectRow[]
}

/** One page of a view's Projects, in the view's own order. */
export async function pageOfViewProjects(
  where: Prisma.ProjectWhereInput,
  orderBy: Prisma.ProjectOrderByWithRelationInput[],
  page: IdPageRequest
): Promise<{ rows: ProjectRow[]; hasMore: boolean; totalCount: number }> {
  const ids = (
    await prisma.project.findMany({ where, orderBy, select: { id: true } })
  ).map((row) => row.id)
  const slice = pageOfIds(ids, page)
  const rows = await prisma.project.findMany({
    where: { AND: [where, { id: { in: slice.ids } }] },
    include: { _count: { select: { members: true } } },
  })
  return {
    rows: inIdOrder(rows, slice.ids) as ProjectRow[],
    hasMore: slice.hasMore,
    totalCount: ids.length,
  }
}

export async function count(
  tenantId: string,
  options: CountProjectsOptions
): Promise<number> {
  const where = buildWhereClause(tenantId, options)
  return prisma.project.count({ where })
}

export async function retrieve(
  tenantId: string,
  id: string
): Promise<ProjectRow | null> {
  const row = await prisma.project.findFirst({
    where: { tenantId, id },
    include: {
      _count: {
        select: { members: true },
      },
    },
  })

  return row as ProjectRow | null
}

/** Team and Project keys share one Issue identifier namespace per Tenant. */
export async function teamKeyExists(
  tenantId: string,
  key: string
): Promise<boolean> {
  const team = await prisma.team.findUnique({
    where: { tenantId_key: { tenantId, key } },
    select: { id: true },
  })
  return team !== null
}

export async function retrieveByKey(
  tenantId: string,
  key: string
): Promise<ProjectRow | null> {
  const row = await prisma.project.findUnique({
    where: {
      tenantId_key: { tenantId, key },
    },
    include: {
      _count: {
        select: { members: true },
      },
    },
  })

  return row as ProjectRow | null
}

export async function retrieveBySlug(
  tenantId: string,
  slug: string
): Promise<ProjectRow | null> {
  const row = await prisma.project.findUnique({
    where: {
      tenantId_slug: { tenantId, slug },
    },
    include: {
      _count: {
        select: { members: true },
      },
    },
  })

  return row as ProjectRow | null
}

export type AfterProjectCreated = (
  tx: Prisma.TransactionClient,
  projectId: string
) => Promise<void>

export async function create(params: {
  manualIdentity?: ManualProjectIdentity
  id: string
  tenantId: string
  name: string
  key: string
  slug: string
  description?: string | null
  leadUserId?: string | null
  visibility?: string
  status: string
  health: string
  priority?: string
  dependencyConflictMode?: string
  defaultDependencySatisfiedWhen?: string
  updateCadence?: string
  startDate?: bigint | null
  targetDate?: bigint | null
  startDatePrecision?: string
  targetDatePrecision?: string
  nextIssueNumber: number
  customerId?: string | null
  defaultWorkItemTypeId?: string | null
  position: number
  createdAt: bigint
  updatedAt: bigint
  leadTeamId?: string
  lead?: ProjectLead
}, afterCreate?: AfterProjectCreated): Promise<ProjectRow | null> {
  const { leadTeamId, lead, ...projectData } = params
  return prisma.$transaction(async (tx) => {
    if (leadTeamId) {
      const team = await tx.team.findFirst({
        where: {
          id: leadTeamId,
          tenantId: params.tenantId,
          status: 'active',
          accessMode: 'open',
        },
        select: { id: true },
      })
      if (!team) return null
    }

    const row = await tx.project.create({
      data: projectData,
      include: {
        _count: {
          select: { members: true },
        },
      },
    })
    await ensureDefaultProjectConfig(tx, {
      tenantId: params.tenantId,
      projectId: params.id,
      now: params.createdAt,
    })
    if (leadTeamId) {
      await tx.projectTeam.create({
        data: {
          id: generateId('projectTeam'),
          tenantId: params.tenantId,
          projectId: params.id,
          teamId: leadTeamId,
          role: 'lead',
          createdAt: params.createdAt,
        },
      })
    }
    if (lead)
      await applyProjectLead(tx, {
        tenantId: params.tenantId,
        projectId: params.id,
        lead,
        createdAt: params.createdAt,
      })
    await afterCreate?.(tx, row.id)
    return (
      lead
        ? await tx.project.findUniqueOrThrow({
            where: { id: params.id },
            include: includeMemberCount,
          })
        : row
    ) as ProjectRow
  })
}

export async function update(
  tenantId: string,
  id: string,
  params: {
    name?: string
    key?: string
    slug?: string
    description?: string | null
    manualIdentity?: ManualProjectIdentity | null
    detectedIdentity?: ProjectIdentity
    identityObservation?: ProjectIdentityObservation
    leadUserId?: string | null
    visibility?: string
    status?: string
    health?: string
    priority?: string
    dependencyConflictMode?: string
    defaultDependencySatisfiedWhen?: string
    updateCadence?: string
    startDate?: bigint | null
    targetDate?: bigint | null
    startDatePrecision?: string
    targetDatePrecision?: string
    customerId?: string | null
    defaultWorkItemTypeId?: string | null
    position?: number
    updatedAt: bigint
  }
): Promise<ProjectRow> {
  const row = await prisma.project.update({
    where: { id },
    data: {
      ...params,
      manualIdentity:
        params.manualIdentity === null ? Prisma.DbNull : params.manualIdentity,
    },
    include: {
      _count: {
        select: { members: true },
      },
    },
  })

  return row as ProjectRow
}

/** Writes health with the caller's client so it can share a transaction. */
export async function setHealth(
  client: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  health: string,
  updatedAt: bigint
): Promise<void> {
  await client.project.updateMany({
    where: { id, tenantId },
    data: { health, updatedAt },
  })
}

export type ProjectUpdateData = Omit<
  Parameters<typeof update>[2],
  'leadUserId' | 'updatedAt'
>

export type ApplyUpdateOutcome =
  | { kind: 'updated'; row: ProjectRow; retiredLogoFileId?: string }
  | { kind: 'not-found' }
  | { kind: 'revision-conflict'; currentRevision: number }

const includeMemberCount = { _count: { select: { members: true } } } as const

/**
 * Applies one Project change atomically: row lock, optimistic revision check,
 * lead mirror sync, revision bump and the ActivityEvents the change implies.
 * `lead: undefined` leaves the lead untouched; `null` clears it.
 */
export async function applyUpdate(
  tenantId: string,
  id: string,
  plan: {
    data: ProjectUpdateData
    updatedAt: bigint
    expectedRevision?: number
    logoFileId?: string | null
    lead?: ProjectLead | null
    archived?: boolean
    /** False for machine-derived writes such as identity detection. */
    bumpRevision?: boolean
    actor: ProjectActor
  }
): Promise<ApplyUpdateOutcome> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_projects WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`
    const before = await tx.project.findFirst({ where: { tenantId, id } })
    if (!before) return { kind: 'not-found' } as const
    if (
      plan.expectedRevision !== undefined &&
      before.revision !== plan.expectedRevision
    )
      return {
        kind: 'revision-conflict',
        currentRevision: before.revision,
      } as const
    if (plan.lead !== undefined)
      await applyProjectLead(tx, {
        tenantId,
        projectId: id,
        lead: plan.lead,
        createdAt: plan.updatedAt,
      })
    const { manualIdentity, ...data } = plan.data
    const changesIdentity =
      manualIdentity !== undefined || plan.logoFileId !== undefined
    const previous =
      changesIdentity && before.manualIdentity != null
        ? storedProjectIdentitySchema.parse(before.manualIdentity)
        : null
    const previousLogo = previous?.imageFileId
    const nextLogo =
      plan.logoFileId === undefined ? previousLogo : plan.logoFileId
    const appearance = manualIdentity === undefined ? previous : manualIdentity
    const nextIdentity = {
      ...(appearance && 'projectType' in appearance
        ? { projectType: appearance.projectType, iconKey: appearance.iconKey }
        : {}),
      ...(nextLogo ? { imageFileId: nextLogo } : {}),
    }
    const row = await tx.project.update({
      where: { id },
      data: {
        ...data,
        ...(changesIdentity
          ? {
              manualIdentity:
                Object.keys(nextIdentity).length === 0
                  ? Prisma.DbNull
                  : nextIdentity,
            }
          : {}),
        ...(plan.archived === undefined
          ? {}
          : { archivedAt: plan.archived ? plan.updatedAt : null }),
        updatedAt: plan.updatedAt,
        ...(plan.bumpRevision === false ? {} : { revision: { increment: 1 } }),
      },
      include: includeMemberCount,
    })
    await recordProjectEvents(tx, {
      tenantId,
      projectId: id,
      actor: plan.actor,
      createdAt: plan.updatedAt,
      events: diffProjectEvents(before, row),
    })
    return {
      kind: 'updated',
      row: row as ProjectRow,
      ...(previousLogo && previousLogo !== nextLogo
        ? { retiredLogoFileId: previousLogo }
        : {}),
    } as const
  })
}

export async function archive(
  tenantId: string,
  id: string,
  archivedAt: bigint,
  actor: ProjectActor
): Promise<ApplyUpdateOutcome> {
  return applyUpdate(tenantId, id, {
    data: {},
    updatedAt: archivedAt,
    archived: true,
    actor,
  })
}

export async function hardDelete(tenantId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Discussions (and their posts) cascade from the Project.
    const posts = await tx.discussionPost.findMany({
      where: { tenantId, discussion: { projectId: id } },
      select: { id: true },
    })
    await tx.reaction.deleteMany({
      where: {
        tenantId,
        subjectType: 'discussion_post',
        subjectId: { in: posts.map((post) => post.id) },
      },
    })
    await tx.project.delete({
      where: { id },
    })
  })
}

export async function listMembers(
  projectId: string
): Promise<ProjectMemberRow[]> {
  const rows = await prisma.projectMember.findMany({
    where: { projectId, userId: { not: null } },
    orderBy: { createdAt: 'asc' },
  })

  return rows as ProjectMemberRow[]
}

export async function retrieveMember(
  projectId: string,
  userId: string
): Promise<ProjectMemberRow | null> {
  const row = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: { projectId, userId },
    },
  })

  return row as ProjectMemberRow | null
}

/** Adds a roster member and its event; a lead member goes through the lead writer. */
export async function addMember(params: {
  tenantId: string
  actor: ProjectActor
  lead?: ProjectLead
  member: {
    id: string
    projectId: string
    userId: string
    role: string
    createdAt: bigint
  }
}): Promise<ProjectMemberRow> {
  const { tenantId, actor, lead, member } = params
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_projects WHERE tenant_id = ${tenantId} AND id = ${member.projectId} FOR UPDATE`
    if (lead) {
      const before = await tx.project.findFirstOrThrow({
        where: { tenantId, id: member.projectId },
      })
      await applyProjectLead(tx, {
        tenantId,
        projectId: member.projectId,
        lead,
        createdAt: member.createdAt,
      })
      const after = await tx.project.update({
        where: { id: member.projectId },
        data: { revision: { increment: 1 }, updatedAt: member.createdAt },
      })
      await recordProjectEvents(tx, {
        tenantId,
        projectId: member.projectId,
        actor,
        createdAt: member.createdAt,
        events: diffProjectEvents(before, after),
      })
    } else {
      await upsertRosterPerson(tx, {
        tenantId,
        projectId: member.projectId,
        person: { userId: member.userId },
        role: member.role,
        createdAt: member.createdAt,
      })
    }
    await recordProjectEvents(tx, {
      tenantId,
      projectId: member.projectId,
      actor,
      createdAt: member.createdAt,
      events: [
        {
          type: 'member_added',
          to: member.userId,
          metadata: { role: member.role },
        },
      ],
    })
    return (await tx.projectMember.findUniqueOrThrow({
      where: {
        projectId_userId: {
          projectId: member.projectId,
          userId: member.userId,
        },
      },
    })) as ProjectMemberRow
  })
}

export async function removeMember(
  tenantId: string,
  projectId: string,
  userId: string,
  actor: ProjectActor
) {
  const createdAt = toDbUnixSeconds(nowUnixSeconds())
  return prisma.$transaction(async (tx) => {
    const removed = await tx.projectMember.delete({
      where: { projectId_userId: { projectId, userId } },
    })
    await recordProjectEvents(tx, {
      tenantId,
      projectId,
      actor,
      createdAt,
      events: [
        {
          type: 'member_removed',
          from: userId,
          metadata: { role: removed.role },
        },
      ],
    })
    return removed
  })
}
