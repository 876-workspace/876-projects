import { clearIssueRelease } from '../issues/issues.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  serializeDevelopmentLink,
  type DevelopmentLinkRow,
} from '../development-links/development-links.serializers.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { recordReleaseEvents } from './releases.activity.js'
import type {
  CreateReleaseInput,
  ListReleasesQuery,
  UpdateReleaseInput,
} from './releases.schemas.js'
import type { ReleaseRow } from './releases.serializers.js'

export async function retrieveRelease(
  tenantId: string,
  projectId: string,
  releaseId: string
): Promise<ReleaseRow | null> {
  const row = await prisma.release.findFirst({
    where: { tenantId, projectId, id: releaseId },
  })
  return row as ReleaseRow | null
}

export async function retrieveReleaseById(
  tenantId: string,
  releaseId: string
): Promise<ReleaseRow | null> {
  const row = await prisma.release.findFirst({
    where: { tenantId, id: releaseId },
  })
  return row as ReleaseRow | null
}

export async function retrieveReleaseByName(
  tenantId: string,
  projectId: string,
  name: string
): Promise<ReleaseRow | null> {
  const row = await prisma.release.findFirst({
    where: { tenantId, projectId, name },
  })
  return row as ReleaseRow | null
}

export async function listReleases(
  tenantId: string,
  projectId: string,
  query: ListReleasesQuery
): Promise<{ items: ReleaseRow[]; totalCount: number; hasMore: boolean }> {
  const limit = Math.min(query.limit ?? 50, 100)
  const where: Prisma.ReleaseWhereInput = {
    tenantId,
    projectId,
    ...(query.status ? { status: query.status } : {}),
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

export async function createRelease(
  tenantId: string,
  projectId: string,
  input: CreateReleaseInput,
  now: bigint,
  actor: ProjectActor
): Promise<ReleaseRow> {
  return prisma.$transaction(async (tx) => {
    const id = generateId('release')
    const status = input.status ?? 'planned'
    const releasedAt =
      status === 'released'
        ? input.releasedAt !== undefined
          ? input.releasedAt !== null
            ? toDbUnixSeconds(input.releasedAt)
            : null
          : now
        : input.releasedAt !== undefined && input.releasedAt !== null
          ? toDbUnixSeconds(input.releasedAt)
          : null

    const row = await tx.release.create({
      data: {
        id,
        tenantId,
        projectId,
        name: input.name,
        description: input.description ?? null,
        status,
        startDate:
          input.startDate !== undefined && input.startDate !== null
            ? toDbUnixSeconds(input.startDate)
            : null,
        releaseDate:
          input.releaseDate !== undefined && input.releaseDate !== null
            ? toDbUnixSeconds(input.releaseDate)
            : null,
        releasedAt,
        createdAt: now,
        updatedAt: now,
      },
    })

    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId: id,
      actor,
      createdAt: now,
      events: [{ type: 'created', to: input.name }],
    })

    return row as ReleaseRow
  })
}

export async function updateRelease(
  tenantId: string,
  projectId: string,
  releaseId: string,
  input: UpdateReleaseInput,
  existing: ReleaseRow,
  now: bigint,
  actor: ProjectActor
): Promise<ReleaseRow> {
  return prisma.$transaction(async (tx) => {
    const data: Prisma.ReleaseUpdateInput = {
      updatedAt: now,
    }

    if (input.name !== undefined) data.name = input.name
    if (input.description !== undefined) data.description = input.description
    if (input.startDate !== undefined)
      data.startDate =
        input.startDate !== null ? toDbUnixSeconds(input.startDate) : null
    if (input.releaseDate !== undefined)
      data.releaseDate =
        input.releaseDate !== null ? toDbUnixSeconds(input.releaseDate) : null

    if (input.status !== undefined) {
      data.status = input.status
      if (
        input.status === 'released' &&
        existing.status !== 'released' &&
        input.releasedAt === undefined
      ) {
        data.releasedAt = now
      }
    }
    if (input.releasedAt !== undefined) {
      data.releasedAt =
        input.releasedAt !== null ? toDbUnixSeconds(input.releasedAt) : null
    }

    const row = await tx.release.update({
      where: { id: releaseId },
      data,
    })

    const events: Array<{
      type: 'updated' | 'status_changed'
      from?: string | null
      to?: string | null
    }> = []
    if (input.status !== undefined && input.status !== existing.status) {
      events.push({
        type: 'status_changed',
        from: existing.status,
        to: input.status,
      })
    }
    if (input.name !== undefined && input.name !== existing.name) {
      events.push({
        type: 'updated',
        from: existing.name,
        to: input.name,
      })
    }

    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId,
      actor,
      createdAt: now,
      events,
    })

    return row as ReleaseRow
  })
}

export async function removeRelease(
  tenantId: string,
  projectId: string,
  releaseId: string,
  name: string,
  now: bigint,
  actor: ProjectActor
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await clearIssueRelease(tx, { tenantId, projectId, releaseId, now })

    await tx.release.delete({
      where: { id: releaseId },
    })

    await recordReleaseEvents(tx, {
      tenantId,
      projectId,
      releaseId,
      actor,
      createdAt: now,
      events: [{ type: 'deleted', from: name }],
    })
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

  const issues = await prisma.issue.findMany({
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
  })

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
  const pullRequests = (pullRequestRows as unknown as DevelopmentLinkRow[]).map(
    serializeDevelopmentLink
  )
  const deployments = (deploymentRows as unknown as DevelopmentLinkRow[]).map(
    serializeDevelopmentLink
  )

  return {
    issues: issues.map((issue) => ({
      ...issue,
      updatedAt: fromDbUnixSeconds(issue.updatedAt),
    })),
    pullRequests,
    deployments,
  }
}
