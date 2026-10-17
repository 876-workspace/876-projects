import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export function withTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(fn)
}

/**
 * M12 context reads: pages, obligations, drafts, and fingerprints for the
 * entities a change set touches. Read-only; impact computation lives in
 * `./docs.resolver`.
 */
export async function listPagesByEntityIds(
  tenantId: string,
  projectId: string,
  entityIds: string[]
) {
  if (entityIds.length === 0) return []
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      entityId: { in: entityIds },
      lifecycle: { not: 'archived' },
    },
    include: { sections: { orderBy: { order: 'asc' } } },
    orderBy: [{ navigationOrder: 'asc' }, { key: 'asc' }],
  })
}

export async function listOpenObligationsForRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.docsObligation.findMany({
    where: { tenantId, projectId, runId, state: 'open' },
    orderBy: [{ tier: 'asc' }, { createdAt: 'asc' }],
  })
}

export async function listDraftsForRunPages(
  tenantId: string,
  projectId: string,
  runId: string,
  pageIds: string[]
) {
  if (pageIds.length === 0) return []
  return prisma.docsRevision.findMany({
    where: {
      tenantId,
      projectId,
      runId,
      pageId: { in: pageIds },
      state: 'draft',
    },
    select: { id: true, pageId: true },
  })
}

export async function listBindingsForEntities(
  tenantId: string,
  projectId: string,
  entityIds: string[]
) {
  if (entityIds.length === 0) return []
  const links = await prisma.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      ownerId: { in: entityIds },
    },
    include: { binding: true },
  })
  return links.map((link) => ({
    entityId: link.ownerId,
    locator: link.binding.locator,
    type: link.binding.fingerprintType,
    fingerprint: link.binding.contractFingerprint,
  }))
}
