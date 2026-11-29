import { clearIssueRelease } from '../issues/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { recordReleaseEvents, type ReleaseEvent } from './releases.activity.js'
import type { ListReleasesQuery } from './releases.schemas.js'
import type { ReleaseRow } from './releases.serializers.js'

export type ReleaseWrite = Prisma.ReleaseUncheckedUpdateManyInput

export async function retrieveRelease(
  tenantId: string,
  projectId: string,
  releaseId: string
): Promise<ReleaseRow | null> {
  return (await prisma.release.findFirst({
    where: { tenantId, projectId, id: releaseId },
  })) as ReleaseRow | null
}

export async function retrieveReleaseById(
  tenantId: string,
  releaseId: string
): Promise<ReleaseRow | null> {
  return (await prisma.release.findFirst({
    where: { tenantId, id: releaseId },
  })) as ReleaseRow | null
}

export async function retrieveReleaseByVersion(
  releaseUnitId: string,
  version: string
): Promise<ReleaseRow | null> {
  return (await prisma.release.findFirst({
    where: { releaseUnitId, version },
  })) as ReleaseRow | null
}

/** The newest Release of a unit that is still a draft or candidate. */
export async function retrieveOpenRelease(
  releaseUnitId: string
): Promise<ReleaseRow | null> {
  return (await prisma.release.findFirst({
    where: { releaseUnitId, status: { in: ['draft', 'candidate'] } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })) as ReleaseRow | null
}

/** Every Release of a unit, newest first; the version rules read the whole history. */
export async function listReleasesOfUnit(
  releaseUnitId: string
): Promise<Array<Pick<ReleaseRow, 'id' | 'version' | 'status'>>> {
  return prisma.release.findMany({
    where: { releaseUnitId },
    select: { id: true, version: true, status: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}

export async function listReleases(
  tenantId: string,
  projectId: string,
  query: ListReleasesQuery & { releaseUnitId?: string }
): Promise<{ items: ReleaseRow[]; totalCount: number; hasMore: boolean }> {
  const limit = Math.min(query.limit ?? 50, 100)
  const where: Prisma.ReleaseWhereInput = {
    tenantId,
    projectId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.releaseUnitId ? { releaseUnitId: query.releaseUnitId } : {}),
  }

  const findManyArgs: Prisma.ReleaseFindManyArgs = {
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
  }
  if (query.starting_after) {
    findManyArgs.cursor = { id: query.starting_after }
    findManyArgs.skip = 1
  }

  const [totalCount, rows] = await Promise.all([
    prisma.release.count({ where }),
    prisma.release.findMany(findManyArgs),
  ])

  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : rows
  return { items: items as ReleaseRow[], totalCount, hasMore }
}

export type NewRelease = {
  releaseUnitId: string
  version: string
  channel: string
  name: string
  description?: string | null
  startDate?: bigint | null
  releaseDate?: bigint | null
}

/** Creates a draft; with `entryIds` it also links those unreleased entries in the same transaction. */
export async function createRelease(
  tenantId: string,
  projectId: string,
  input: NewRelease,
  now: bigint,
  actor: ProjectActor,
  event: ReleaseEvent,
  entryIds: readonly string[] = []
): Promise<ReleaseRow> {
  return prisma.$transaction(async (tx) => {
    const id = generateId('release')
    const row = await tx.release.create({
      data: {
        id,
        tenantId,
        projectId,
        releaseUnitId: input.releaseUnitId,
        name: input.name,
        description: input.description ?? null,
        version: input.version,
        channel: input.channel,
        status: 'draft',
        startDate: input.startDate ?? null,
        releaseDate: input.releaseDate ?? null,
        createdAt: now,
        updatedAt: now,
      },
    })
    if (entryIds.length > 0)
      await tx.changeEntry.updateMany({
        where: { tenantId, id: { in: [...entryIds] }, releaseId: null },
        data: { releaseId: id },
      })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId: id,
      actor,
      createdAt: now,
      events: [event],
    })
    return row as ReleaseRow
  })
}

/**
 * Compare-and-set on `revision`: returns null when another write got there
 * first, so the service reports a revision conflict.
 */
export async function updateRelease(
  tenantId: string,
  projectId: string,
  releaseId: string,
  expectedRevision: number,
  data: ReleaseWrite,
  now: bigint,
  actor: ProjectActor,
  events: readonly ReleaseEvent[]
): Promise<ReleaseRow | null> {
  return prisma.$transaction(async (tx) => {
    const result = await tx.release.updateMany({
      where: { id: releaseId, tenantId, projectId, revision: expectedRevision },
      data: { ...data, updatedAt: now, revision: { increment: 1 } },
    })
    if (result.count === 0) return null
    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId,
      actor,
      createdAt: now,
      events,
    })
    return (await tx.release.findFirst({
      where: { id: releaseId, tenantId },
    })) as ReleaseRow | null
  })
}

export async function removeRelease(
  tenantId: string,
  projectId: string,
  releaseId: string,
  expectedRevision: number,
  name: string,
  now: bigint,
  actor: ProjectActor
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const result = await tx.release.deleteMany({
      where: { id: releaseId, tenantId, projectId, revision: expectedRevision },
    })
    if (result.count === 0) return false
    await clearIssueRelease(tx, { tenantId, projectId, releaseId, now })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId,
      actor,
      createdAt: now,
      events: [{ type: 'deleted', from: name }],
    })
    return true
  })
}

/** Bounded queries for Release page: Issues, linked PRs and deployments. */
export async function getReleasePageData(
  tenantId: string,
  projectId: string,
  releaseId: string,
  limits: { issues?: number; links?: number } = {}
) {
  const issueLimit = Math.min(limits.issues ?? 100, 100)
  const linkLimit = Math.min(limits.links ?? 100, 100)

  const [issues, regressions] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, releaseId, deletedAt: null },
      take: issueLimit,
      orderBy: [{ number: 'asc' }],
      select: {
        id: true,
        identifier: true,
        title: true,
        status: true,
        priority: true,
        assigneeUserId: true,
        updatedAt: true,
      },
    }),
    prisma.issue.findMany({
      where: { tenantId, introducedInReleaseId: releaseId, deletedAt: null },
      take: issueLimit,
      orderBy: [{ number: 'asc' }],
      select: {
        id: true,
        projectId: true,
        identifier: true,
        title: true,
        typeKey: true,
        status: true,
        priority: true,
        assigneeUserId: true,
        updatedAt: true,
      },
    }),
  ])

  const issueIds = issues.map((i) => i.id)

  // One bounded query per kind, so a flood of deployments cannot crowd out PRs.
  const linksOfKinds = (kinds: string[]) =>
    issueIds.length > 0
      ? prisma.workItemDevelopmentLink.findMany({
          where: {
            tenantId,
            workItemId: { in: issueIds },
            kind: { in: kinds },
          },
          take: linkLimit,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        })
      : Promise.resolve([])
  const [pullRequestRows, deploymentRows] = await Promise.all([
    linksOfKinds(['pull-request']),
    linksOfKinds(['deployment', 'deploy']),
  ])
  return {
    issues: issues.map((issue) => ({
      ...issue,
      updatedAt: fromDbUnixSeconds(issue.updatedAt),
    })),
    regressions: regressions.map((issue) => ({
      ...issue,
      updatedAt: fromDbUnixSeconds(issue.updatedAt),
    })),
    pullRequestRows,
    deploymentRows,
  }
}

/**
 * Open regression Issues attributed to Releases of a ReleaseUnit.
 * Exposed for release-notes context and delivery reporting.
 */
export async function listOpenRegressionsForUnit(
  tenantId: string,
  releaseUnitId: string,
  limit = 100
) {
  return prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      archivedAt: null,
      status: { notIn: ['done', 'canceled'] },
      introducedInRelease: { releaseUnitId },
    },
    take: Math.min(limit, 100),
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      projectId: true,
      identifier: true,
      title: true,
      typeKey: true,
      status: true,
      priority: true,
      introducedInReleaseId: true,
      introducedInRelease: { select: { id: true, name: true, version: true } },
    },
  })
}

export type WhatsNewReleaseRow = {
  id: string
  name: string
  version: string
  releaseDate: bigint | null
  releasedAt: bigint | null
  createdAt: bigint
  notes: unknown
  deployments: Array<{ startedAt: bigint }>
}

/**
 * Released Releases of one unit that have at least one succeeded production
 * Deployment, newest first. Only selects fields safe for public changelogs.
 */
export async function listWhatsNewReleases(
  tenantId: string,
  releaseUnitId: string
): Promise<WhatsNewReleaseRow[]> {
  return prisma.release.findMany({
    where: {
      tenantId,
      releaseUnitId,
      status: 'released',
      deployments: {
        some: {
          environment: 'production',
          status: 'succeeded',
        },
      },
    },
    orderBy: [{ releasedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    take: 200,
    select: {
      id: true,
      name: true,
      version: true,
      releaseDate: true,
      releasedAt: true,
      createdAt: true,
      notes: true,
      deployments: {
        where: { environment: 'production', status: 'succeeded' },
        orderBy: { startedAt: 'desc' },
        take: 1,
        select: { startedAt: true },
      },
    },
  })
}
