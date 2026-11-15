import { prisma } from '../../db/index.js'
import type { ReleaseUnitRow } from './releases.serializers.js'

const LIMIT = 2000
const CONSUMER_RELATION_TYPES = ['uses', 'consumes']

/** Issues among `issueIds` that are neither completed nor canceled. */
export async function listOpenIssues(tenantId: string, issueIds: string[]) {
  if (issueIds.length === 0) return []
  return prisma.issue.findMany({
    where: {
      tenantId,
      id: { in: issueIds },
      deletedAt: null,
      completedAt: null,
      canceledAt: null,
    },
    select: { id: true, identifier: true },
    take: LIMIT,
  })
}

/** Verifications whose toolchain names the commit, plus those the Release's Deployments cite. */
export async function listVerificationsForCommit(
  tenantId: string,
  commitSha: string | null,
  verificationIds: string[]
) {
  const or = [
    ...(commitSha
      ? [{ toolchain: { path: ['commitSha'], equals: commitSha } }]
      : []),
    ...(verificationIds.length > 0 ? [{ id: { in: verificationIds } }] : []),
  ]
  if (or.length === 0) return []
  return prisma.verification.findMany({
    where: { tenantId, OR: or },
    select: { id: true, status: true },
    take: LIMIT,
  })
}

/** Open review findings that belong to work on the Issues. */
export async function countOpenFindingsForIssues(
  tenantId: string,
  issueIds: string[]
): Promise<number> {
  if (issueIds.length === 0) return 0
  const executions = await prisma.execution.findMany({
    where: { tenantId, assignedIssueId: { in: issueIds } },
    select: { id: true },
    take: LIMIT,
  })
  return prisma.reviewFinding.count({
    where: {
      tenantId,
      status: 'open',
      OR: [
        { linkedIssueId: { in: issueIds } },
        ...(executions.length > 0
          ? [{ executionId: { in: executions.map((row) => row.id) } }]
          : []),
      ],
    },
  })
}

/** Direct consumers: relations `uses`/`consumes` that point at the given entities. */
export async function listConsumerRelations(
  tenantId: string,
  toEntityIds: string[]
) {
  if (toEntityIds.length === 0) return []
  return prisma.softwareEntityRelation.findMany({
    where: {
      tenantId,
      toEntityId: { in: toEntityIds },
      type: { in: CONSUMER_RELATION_TYPES },
    },
    select: { fromEntityId: true, toEntityId: true },
    take: LIMIT,
  })
}

export async function listUnitsBySoftwareEntity(
  tenantId: string,
  softwareEntityIds: string[]
): Promise<Array<ReleaseUnitRow & { project: { name: string } }>> {
  if (softwareEntityIds.length === 0) return []
  return (await prisma.releaseUnit.findMany({
    where: { tenantId, softwareEntityId: { in: softwareEntityIds } },
    include: { project: { select: { name: true } } },
    take: LIMIT,
  })) as never
}

export async function retrieveUnitName(tenantId: string, entityId: string) {
  const entity = await prisma.softwareEntity.findFirst({
    where: { id: entityId, tenantId },
    select: { name: true },
  })
  return entity?.name ?? null
}

/** Releases of the Issues' change entries, with Deployments, for shipped state. */
export async function listEntriesForIssues(
  tenantId: string,
  issueIds: string[]
) {
  if (issueIds.length === 0) return []
  return prisma.changeEntry.findMany({
    where: { tenantId, issueId: { in: issueIds } },
    select: {
      issueId: true,
      releaseUnitId: true,
      release: {
        select: {
          id: true,
          version: true,
          status: true,
          releaseUnit: { select: { tagPrefix: true } },
          deployments: {
            where: { status: 'succeeded' },
            select: { environment: true, startedAt: true, finishedAt: true },
          },
        },
      },
    },
    take: LIMIT * 5,
  })
}

/** Releases (any status) whose Deployments include a succeeded production one. */
export async function listProductionDeployments(
  tenantId: string,
  filter: { projectIds?: string[]; edition?: string }
) {
  return prisma.deployment.findMany({
    where: {
      tenantId,
      environment: 'production',
      status: 'succeeded',
      ...(filter.edition ? { edition: filter.edition } : {}),
      ...(filter.projectIds ? { release: { projectId: { in: filter.projectIds } } } : {}),
    },
    select: {
      id: true,
      releaseId: true,
      edition: true,
      startedAt: true,
      finishedAt: true,
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    take: 20000,
  })
}

export async function listReleasesWithUnits(
  tenantId: string,
  releaseIds: string[]
) {
  if (releaseIds.length === 0) return []
  return prisma.release.findMany({
    where: { tenantId, id: { in: releaseIds } },
    include: {
      releaseUnit: { select: { id: true, tagPrefix: true, packageName: true } },
      project: { select: { id: true, name: true } },
      changeEntries: {
        where: { userVisible: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, category: true, summary: true, breaking: true },
      },
    },
  })
}

/** Entries of a unit released after `fromVersion` up to and including `toVersion`. */
export async function listReleasedEntries(
  tenantId: string,
  releaseUnitId: string
) {
  return prisma.release.findMany({
    where: { tenantId, releaseUnitId, status: 'released' },
    select: {
      id: true,
      version: true,
      artifact: true,
      billOfMaterials: true,
      changeEntries: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          category: true,
          summary: true,
          breaking: true,
          migration: true,
          userVisible: true,
        },
      },
    },
    take: 1000,
  })
}

/** Open Issues carrying an adoption key. The key lives on a development link. */
export async function findAdoptionIssue(tenantId: string, key: string) {
  const link = await prisma.workItemDevelopmentLink.findFirst({
    where: {
      tenantId,
      kind: 'adoption',
      externalId: key,
      workItem: { deletedAt: null, completedAt: null, canceledAt: null },
    },
    select: {
      id: true,
      workItem: {
        select: {
          id: true,
          identifier: true,
          title: true,
          description: true,
          projectId: true,
        },
      },
    },
  })
  return link?.workItem ?? null
}

export async function listAdoptionIssues(tenantId: string, keyPrefix: string) {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId,
      kind: 'adoption',
      externalId: { startsWith: keyPrefix },
      workItem: { deletedAt: null, completedAt: null, canceledAt: null },
    },
    select: {
      externalId: true,
      metadata: true,
      workItem: { select: { id: true, identifier: true } },
    },
    take: LIMIT,
  })
  return links.map((link) => ({
    key: link.externalId,
    id: link.workItem.id,
    identifier: link.workItem.identifier,
    targetVersion:
      (link.metadata as { targetVersion?: string } | null)?.targetVersion ??
      null,
  }))
}

/** The adoption key and the version the Issue asks the consumer to reach. */
export async function attachAdoptionKey(
  tenantId: string,
  issueId: string,
  key: string,
  now: bigint,
  id: string,
  targetVersion: string
) {
  await prisma.workItemDevelopmentLink.create({
    data: {
      id,
      tenantId,
      workItemId: issueId,
      kind: 'adoption',
      url: '',
      externalId: key,
      metadata: { targetVersion },
      createdAt: now,
      updatedAt: now,
    },
  })
}

export async function setAdoptionTarget(
  tenantId: string,
  key: string,
  targetVersion: string
) {
  await prisma.workItemDevelopmentLink.updateMany({
    where: { tenantId, kind: 'adoption', externalId: key },
    data: { metadata: { targetVersion } },
  })
}

/** Linked Issues of a Release in a completed category, with the Project they sit in. */
export async function listCompletedIssuesOfRelease(
  tenantId: string,
  releaseId: string
) {
  const entries = await prisma.changeEntry.findMany({
    where: { tenantId, releaseId, issueId: { not: null } },
    select: { issueId: true },
    take: LIMIT,
  })
  const ids = [...new Set(entries.map((entry) => entry.issueId as string))]
  if (ids.length === 0) return []
  return prisma.issue.findMany({
    where: {
      tenantId,
      id: { in: ids },
      deletedAt: null,
      completedAt: { not: null },
    },
    select: { id: true, identifier: true, status: true, projectId: true },
  })
}

export async function listDecisionReleaseReferences(
  tenantId: string,
  decisionId: string
) {
  const refs = await prisma.decisionReference.findMany({
    where: { tenantId, decisionId, targetType: 'release' },
    select: { targetId: true, relation: true },
  })
  if (refs.length === 0) return []
  const releases = await prisma.release.findMany({
    where: { tenantId, id: { in: refs.map((ref) => ref.targetId) } },
    select: { id: true, name: true, status: true },
  })
  const byId = new Map(releases.map((release) => [release.id, release]))
  return refs.flatMap((ref) => {
    const release = byId.get(ref.targetId)
    return release ? [{ ...release, relation: ref.relation }] : []
  })
}

export async function decisionExists(tenantId: string, decisionId: string) {
  return Boolean(
    await prisma.decision.findFirst({
      where: { id: decisionId, tenantId },
      select: { id: true },
    })
  )
}

export async function retrieveLatestStandardsCheck(
  tenantId: string,
  repositoryId: string
) {
  return prisma.verification.findFirst({
    where: {
      tenantId,
      subjectType: 'repository',
      subjectId: repositoryId,
      kind: 'standards-check',
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, verifiedAt: true, createdAt: true },
  })
}
