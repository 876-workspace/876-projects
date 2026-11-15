import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { recordReleaseEvents } from './releases.activity.js'
import type {
  CreateReleaseUnitInput,
  UpdateReleaseUnitInput,
} from './releases.schemas.js'
import type { ReleaseUnitRow } from './releases.serializers.js'

const CONSUMER_RELATION_TYPES = ['uses', 'consumes']
const CONSUMER_LIMIT = 100

/** Resolves a unit by id, tag prefix or package name within one Project. */
export async function retrieveUnit(
  tenantId: string,
  projectId: string,
  ref: string
): Promise<ReleaseUnitRow | null> {
  return (await prisma.releaseUnit.findFirst({
    where: {
      tenantId,
      projectId,
      OR: [{ id: ref }, { tagPrefix: ref }, { packageName: ref }],
    },
  })) as ReleaseUnitRow | null
}

export async function retrieveUnitById(
  tenantId: string,
  unitId: string
): Promise<ReleaseUnitRow | null> {
  return (await prisma.releaseUnit.findFirst({
    where: { tenantId, id: unitId },
  })) as ReleaseUnitRow | null
}

/** Looks up an opt-in public changelog unit by tagPrefix, packageName, id, or software entity key. */
export async function retrievePublicUnitByKey(
  tenantId: string,
  unitKey: string
): Promise<
  (ReleaseUnitRow & { project: { id: string; name: string; slug: string } }) | null
> {
  return (await prisma.releaseUnit.findFirst({
    where: {
      tenantId,
      publicChangelog: true,
      OR: [
        { tagPrefix: unitKey },
        { packageName: unitKey },
        { id: unitKey },
        { softwareEntity: { key: unitKey } },
      ],
    },
    include: {
      project: { select: { id: true, name: true, slug: true } },
    },
  })) as
    | (ReleaseUnitRow & { project: { id: string; name: string; slug: string } })
    | null
}

export async function listUnits(
  tenantId: string,
  projectId: string
): Promise<ReleaseUnitRow[]> {
  return (await prisma.releaseUnit.findMany({
    where: { tenantId, projectId },
    orderBy: [{ tagPrefix: 'asc' }, { id: 'asc' }],
    take: 200,
  })) as ReleaseUnitRow[]
}

/** True when another unit in the tenant already uses the tag prefix or package name. */
export async function unitIdentityTaken(
  tenantId: string,
  identity: { tagPrefix?: string; packageName?: string | null },
  exceptUnitId?: string
): Promise<boolean> {
  const or: Prisma.ReleaseUnitWhereInput[] = []
  if (identity.tagPrefix) or.push({ tagPrefix: identity.tagPrefix })
  if (identity.packageName) or.push({ packageName: identity.packageName })
  if (or.length === 0) return false
  const found = await prisma.releaseUnit.findFirst({
    where: { tenantId, OR: or, ...(exceptUnitId ? { id: { not: exceptUnitId } } : {}) },
    select: { id: true },
  })
  return found !== null
}

export async function softwareEntityInProject(
  tenantId: string,
  projectId: string,
  softwareEntityId: string
) {
  return prisma.softwareEntity.findFirst({
    where: { tenantId, projectId, id: softwareEntityId },
    select: { id: true },
  })
}

export async function createUnit(
  tenantId: string,
  project: { id: string; name: string; slug: string },
  input: CreateReleaseUnitInput,
  now: bigint,
  actor: ProjectActor
): Promise<ReleaseUnitRow> {
  return prisma.$transaction(async (tx) => {
    let softwareEntityId = input.softwareEntityId
    if (!softwareEntityId) {
      softwareEntityId = generateId('softwareEntity')
      await tx.softwareEntity.create({
        data: {
          id: softwareEntityId,
          tenantId,
          projectId: project.id,
          key: input.key ?? input.tagPrefix,
          name: input.name ?? input.tagPrefix,
          kind: 'application',
          origin: 'generated',
          createdAt: now,
          updatedAt: now,
        },
      })
    }
    const row = await tx.releaseUnit.create({
      data: {
        id: generateId('releaseUnit'),
        tenantId,
        projectId: project.id,
        softwareEntityId,
        packageName: input.packageName ?? null,
        repositoryId: input.repositoryId ?? null,
        sourcePath: input.sourcePath ?? null,
        distribution: input.distribution ?? 'none',
        tagPrefix: input.tagPrefix,
        releasePolicy: input.releasePolicy ?? 'manual',
        deployConfig: (input.deployConfig ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        notesTemplate: input.notesTemplate ?? null,
        publicChangelog: input.publicChangelog ?? false,
        createdAt: now,
        updatedAt: now,
      },
    })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId: project.id,
      releaseId: null,
      actor,
      createdAt: now,
      events: [{ type: 'unit_created', to: input.tagPrefix }],
    })
    return row as ReleaseUnitRow
  })
}

export async function updateUnit(
  tenantId: string,
  existing: ReleaseUnitRow,
  input: UpdateReleaseUnitInput,
  now: bigint,
  actor: ProjectActor
): Promise<ReleaseUnitRow> {
  return prisma.$transaction(async (tx) => {
    const { deployConfig, ...rest } = input
    const row = await tx.releaseUnit.update({
      where: { id: existing.id },
      data: {
        ...rest,
        ...(deployConfig !== undefined
          ? {
              deployConfig:
                deployConfig === null
                  ? { set: null }
                  : (deployConfig as Prisma.InputJsonValue),
            }
          : {}),
        updatedAt: now,
      } as Prisma.ReleaseUnitUncheckedUpdateInput,
    })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId: existing.projectId,
      releaseId: null,
      actor,
      createdAt: now,
      events: [
        {
          type: 'unit_updated',
          from: existing.tagPrefix,
          to: row.tagPrefix,
          metadata: { releaseUnitId: existing.id },
        },
      ],
    })
    return row as ReleaseUnitRow
  })
}

/** Units whose Software entity uses or consumes the given entity, in any Project of the tenant. */
export async function listConsumerUnits(
  tenantId: string,
  softwareEntityId: string
): Promise<ReleaseUnitRow[]> {
  const relations = await prisma.softwareEntityRelation.findMany({
    where: {
      tenantId,
      toEntityId: softwareEntityId,
      type: { in: CONSUMER_RELATION_TYPES },
    },
    select: { fromEntityId: true },
    take: CONSUMER_LIMIT,
  })
  if (relations.length === 0) return []
  return (await prisma.releaseUnit.findMany({
    where: {
      tenantId,
      softwareEntityId: { in: relations.map((r) => r.fromEntityId) },
    },
    orderBy: [{ tagPrefix: 'asc' }],
  })) as ReleaseUnitRow[]
}

/** The released Releases of a unit (any channel) with their change flags, for "behind" counts. */
export async function listReleasedWithBreaking(releaseUnitId: string) {
  const releases = await prisma.release.findMany({
    where: { releaseUnitId, status: 'released' },
    select: { id: true, version: true },
  })
  const breaking = await prisma.changeEntry.findMany({
    where: {
      releaseUnitId,
      breaking: true,
      releaseId: { in: releases.map((r) => r.id) },
    },
    select: { releaseId: true },
  })
  const breakingIds = new Set(breaking.map((entry) => entry.releaseId))
  return releases.map((release) => ({
    version: release.version,
    breaking: breakingIds.has(release.id),
  }))
}

/** The Software entity name, used as the display name of the unit's Releases. */
export async function entityName(
  tenantId: string,
  softwareEntityId: string
): Promise<string | null> {
  const entity = await prisma.softwareEntity.findFirst({
    where: { tenantId, id: softwareEntityId },
    select: { name: true },
  })
  return entity?.name ?? null
}
