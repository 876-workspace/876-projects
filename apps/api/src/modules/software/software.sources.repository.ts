import type { ProjectSourceObservation } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export function findSource(
  tenantId: string,
  projectId: string,
  id: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.projectSource.findFirst({
    where: { tenantId, projectId, id },
  })
}

export function listSources(tenantId: string, projectId: string) {
  return prisma.projectSource.findMany({
    where: { tenantId, projectId },
    take: 50,
    orderBy: { lastObservedAt: 'desc' },
  })
}

export async function observeSource(
  tenantId: string,
  projectId: string,
  input: ProjectSourceObservation
) {
  const data = {
    kind: input.kind,
    rootPath: input.rootPath,
    vcs: input.vcs ?? Prisma.JsonNull,
    packageIdentity: input.packageIdentity,
    observation: input,
    lastObservedAt: BigInt(input.observedAt),
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + ':' + input.key}))`
    )
    const current = await tx.projectSource.findUnique({
      where: {
        tenantId_projectId_key: { tenantId, projectId, key: input.key },
      },
    })
    if (current && current.lastObservedAt > data.lastObservedAt) return current
    return tx.projectSource.upsert({
      where: {
        tenantId_projectId_key: { tenantId, projectId, key: input.key },
      },
      create: {
        id: generateId('projectSource'),
        tenantId,
        projectId,
        key: input.key,
        ...data,
      },
      update: data,
    })
  })
}
