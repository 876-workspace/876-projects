import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/**
 * M11 resolver reads/writes. Binding rows come with their entity links so
 * the resolver can map changed paths to durable entities in one round trip.
 */
export type EntityBindingRow = {
  bindingId: string
  repositoryId: string | null
  kind: string
  locator: string
  symbolName: string | null
  contractFingerprint: string | null
  fingerprintType: string | null
  fingerprintSource: string | null
  entityId: string
  role: string
}

export async function listEntityBindings(
  tenantId: string,
  projectId: string,
  repositoryId?: string | null
): Promise<EntityBindingRow[]> {
  const links = await prisma.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      binding: repositoryId ? { repositoryId } : undefined,
    },
    include: { binding: true },
  })
  return links.map((link) => ({
    bindingId: link.bindingId,
    repositoryId: link.binding.repositoryId,
    kind: link.binding.kind,
    locator: link.binding.locator,
    symbolName: link.binding.symbolName,
    contractFingerprint: link.binding.contractFingerprint,
    fingerprintType: link.binding.fingerprintType,
    fingerprintSource: link.binding.fingerprintSource,
    entityId: link.ownerId,
    role: link.role,
  }))
}

export async function listEntityFreshness(
  tenantId: string,
  projectId: string
): Promise<Map<string, string>> {
  const links = await prisma.softwareBindingLink.findMany({
    where: { tenantId, projectId, ownerType: 'software-entity' },
    select: { ownerId: true, freshness: true },
  })
  const rank = (value: string) =>
    value === 'needs-review' ? 0 : value === 'possibly-stale' ? 1 : 2
  const worst = new Map<string, string>()
  for (const link of links) {
    const current = worst.get(link.ownerId)
    if (current === undefined || rank(link.freshness) < rank(current))
      worst.set(link.ownerId, link.freshness)
  }
  const staleSections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      possiblyStale: true,
      page: { entityId: { not: null } },
    },
    select: { page: { select: { entityId: true } } },
    take: 500,
  })
  for (const section of staleSections) {
    const entityId = section.page.entityId!
    if (worst.get(entityId) !== 'needs-review')
      worst.set(entityId, 'possibly-stale')
  }
  return worst
}

export async function findOpenObligation(
  tenantId: string,
  projectId: string,
  runId: string,
  entityId: string,
  tier: number,
  impactKind: string
) {
  return prisma.docsObligation.findFirst({
    where: {
      tenantId,
      projectId,
      runId,
      entityId,
      tier,
      impactKind,
      state: 'open',
    },
  })
}

export async function createObligation(
  data: Prisma.DocsObligationUncheckedCreateInput
) {
  return prisma.docsObligation.create({ data })
}
