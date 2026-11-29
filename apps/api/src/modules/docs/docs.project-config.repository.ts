import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

const BACKFILL_BATCH_SIZE = 250

export function getProjectConfig(tenantId: string, projectId: string) {
  return prisma.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
}

export function ensureDefaultProjectConfig(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    now: bigint
  }
) {
  return tx.docsProjectConfig.upsert({
    where: { projectId: input.projectId },
    create: {
      id: generateId('docsProjectConfig'),
      tenantId: input.tenantId,
      projectId: input.projectId,
      archetypes: [],
      categoryGroups: [],
      repoWrites: false,
      updatedAt: input.now,
    },
    update: {},
  })
}

export function saveProjectConfig(input: {
  tenantId: string
  projectId: string
  archetypes: string[]
  categoryGroups: string[]
  updatedAt: bigint
}) {
  return prisma.docsProjectConfig.upsert({
    where: { projectId: input.projectId },
    create: {
      id: generateId('docsProjectConfig'),
      ...input,
    },
    update: {
      tenantId: input.tenantId,
      archetypes: input.archetypes,
      categoryGroups: input.categoryGroups,
      updatedAt: input.updatedAt,
    },
  })
}

export interface DocsProjectConfigBackfillResult {
  projectsScanned: number
  missing: number
  created: number
  existing: number
}

/**
 * Idempotently inserts default DocsProjectConfig rows for projects that do not
 * have one. Never updates or deletes existing configuration or documentation
 * pages.
 */
export async function backfillMissingProjectConfigs(options: {
  tenantId?: string
  apply: boolean
  now?: bigint
}): Promise<DocsProjectConfigBackfillResult> {
  const timestamp = options.now ?? BigInt(Math.floor(Date.now() / 1000))
  let cursor: string | undefined
  let projectsScanned = 0
  let missing = 0
  let created = 0
  let existing = 0

  for (;;) {
    const projects = await prisma.project.findMany({
      where: options.tenantId ? { tenantId: options.tenantId } : undefined,
      select: { id: true, tenantId: true },
      orderBy: { id: 'asc' },
      take: BACKFILL_BATCH_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    if (projects.length === 0) break
    projectsScanned += projects.length
    cursor = projects[projects.length - 1]!.id

    const present = await prisma.docsProjectConfig.findMany({
      where: {
        projectId: { in: projects.map((project) => project.id) },
        ...(options.tenantId ? { tenantId: options.tenantId } : {}),
      },
      select: { projectId: true },
    })
    const presentIds = new Set(present.map((row) => row.projectId))
    const toCreate = projects.filter((project) => !presentIds.has(project.id))
    existing += projects.length - toCreate.length
    missing += toCreate.length

    if (options.apply && toCreate.length > 0) {
      const inserted = await prisma.docsProjectConfig.createMany({
        data: toCreate.map((project) => ({
          id: generateId('docsProjectConfig'),
          tenantId: project.tenantId,
          projectId: project.id,
          archetypes: [],
          categoryGroups: [],
          repoWrites: false,
          updatedAt: timestamp,
        })),
        skipDuplicates: true,
      })
      created += inserted.count
    }
  }

  return { projectsScanned, missing, created, existing }
}
