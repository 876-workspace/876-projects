import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export type ArtifactCreateInput = {
  tenantId: string
  projectId: string
  title: string
  description: string
  authorUserId: string | null
  authorExecutionId: string | null
  now: number | bigint
}

export async function createArtifact(input: ArtifactCreateInput) {
  return prisma.planArtifact.create({
    data: {
      id: generateId('planArtifact'),
      tenantId: input.tenantId,
      projectId: input.projectId,
      title: input.title,
      description: input.description,
      status: 'active',
      currentVersion: 0,
      authorUserId: input.authorUserId,
      authorExecutionId: input.authorExecutionId,
      createdAt: input.now,
      updatedAt: input.now,
    },
    include: { _count: { select: { versions: true } } },
  })
}

export async function findArtifact(
  tenantId: string,
  projectId: string,
  artifactRef: string
) {
  return prisma.planArtifact.findFirst({
    where: { tenantId, projectId, id: artifactRef },
    include: { _count: { select: { versions: true } } },
  })
}

export async function listArtifacts(
  tenantId: string,
  projectId: string,
  input: { limit: number; startingAfter?: string }
) {
  return prisma.planArtifact.findMany({
    where: {
      tenantId,
      projectId,
      ...(input.startingAfter ? { id: { lt: input.startingAfter } } : {}),
    },
    orderBy: { id: 'desc' },
    take: input.limit + 1,
    include: { _count: { select: { versions: true } } },
  })
}

export type VersionCreateInput = {
  tenantId: string
  contentHash: string
  byteSize: number
  fileId: string
  fallbackText: string
  searchableSummary: string
  authorUserId: string | null
  authorExecutionId: string | null
  now: number | bigint
  expectedVersion?: number
}

export type VersionAppendOutcome =
  { ok: true; version: number } | { ok: false; currentVersion: number }

/**
 * Appends an immutable version under a row lock. Versions are numbered
 * densely from 1; `expectedVersion` gives compare-and-write semantics so two
 * concurrent publishers cannot both claim the same number.
 */
export async function appendVersion(
  artifactId: string,
  input: VersionCreateInput
): Promise<VersionAppendOutcome> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ current_version: number }[]>`
      SELECT current_version FROM projects_plan_artifacts
      WHERE id = ${artifactId}
      FOR UPDATE
    `
    const current = locked[0]?.current_version ?? 0
    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== current
    )
      return { ok: false, currentVersion: current }
    const version = current + 1
    await tx.planArtifactVersion.create({
      data: {
        artifactId,
        version,
        tenantId: input.tenantId,
        contentHash: input.contentHash,
        byteSize: input.byteSize,
        fileId: input.fileId,
        fallbackText: input.fallbackText,
        searchableSummary: input.searchableSummary,
        authorUserId: input.authorUserId,
        authorExecutionId: input.authorExecutionId,
        createdAt: input.now,
      },
    })
    await tx.planArtifact.update({
      where: { id: artifactId },
      data: { currentVersion: version, updatedAt: input.now },
    })
    return { ok: true, version }
  })
}

export async function findVersion(artifactId: string, version: number) {
  return prisma.planArtifactVersion.findUnique({
    where: { artifactId_version: { artifactId, version } },
  })
}

export async function listVersions(artifactId: string) {
  return prisma.planArtifactVersion.findMany({
    where: { artifactId },
    orderBy: { version: 'asc' },
  })
}

export async function updateArtifactStatus(
  artifactId: string,
  status: 'revoked' | 'deleted',
  now: number | bigint
) {
  return prisma.planArtifact.update({
    where: { id: artifactId },
    data: { status, updatedAt: now },
    include: { _count: { select: { versions: true } } },
  })
}
