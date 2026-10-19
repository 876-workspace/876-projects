import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export function listUnaddressedTier1(
  client: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  runId: string
) {
  return client.docsObligation.findMany({
    where: {
      tenantId,
      projectId,
      runId,
      tier: 1,
      state: { in: ['open', 'blocked'] },
    },
    select: { id: true },
  })
}

export function listUnaddressedTier1ForRuns(
  tenantId: string,
  runIds: string[]
) {
  return prisma.docsObligation.findMany({
    where: {
      tenantId,
      runId: { in: runIds },
      tier: 1,
      state: { in: ['open', 'blocked'] },
    },
    select: { id: true, runId: true },
  })
}

/**
 * M14 authoritative reconciliation reads. Obligation evaluation inspects
 * persisted Docs state only — drafts, bindings, and sections — never
 * agent declarations.
 */
export async function listRunObligations(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.docsObligation.findMany({
    where: { tenantId, projectId, runId },
    orderBy: [{ tier: 'asc' }, { createdAt: 'asc' }],
  })
}

export async function countOpenObligationsByEntity(
  tenantId: string,
  projectId: string
): Promise<Map<string, number>> {
  const rows = await prisma.docsObligation.groupBy({
    by: ['entityId'],
    where: { tenantId, projectId, state: { in: ['open', 'blocked'] } },
    _count: { _all: true },
  })
  return new Map(rows.map((row) => [row.entityId, row._count._all]))
}

export function listOpenProjectObligations(
  tenantId: string,
  projectId: string,
  limit = 50
) {
  return prisma.docsObligation.findMany({
    where: { tenantId, projectId, state: { in: ['open', 'blocked'] } },
    select: {
      id: true,
      runId: true,
      entityId: true,
      tier: true,
      impactKind: true,
      reason: true,
      state: true,
      createdAt: true,
    },
    orderBy: [{ tier: 'asc' }, { createdAt: 'desc' }],
    take: Math.min(Math.max(limit, 1), 100),
  })
}

export async function listRunRevisions(
  tenantId: string,
  projectId: string,
  runId: string,
  publishedOnly = false
) {
  return prisma.docsRevision.findMany({
    where: {
      tenantId,
      projectId,
      runId,
      state: {
        in: publishedOnly
          ? ['published', 'superseded']
          : ['draft', 'published', 'superseded'],
      },
      ...(publishedOnly ? { publishedAt: { not: null } } : {}),
    },
    include: {
      sections: true,
      page: { select: { id: true, entityId: true } },
    },
    orderBy: { createdAt: 'asc' },
  })
}

export async function reopenRevisionSatisfactions(
  tenantId: string,
  projectId: string,
  runId: string
) {
  await prisma.docsObligation.updateMany({
    where: { tenantId, projectId, runId, state: 'satisfied' },
    data: { state: 'open', resolvedAt: null },
  })
}

export async function markObligationsSatisfied(
  tenantId: string,
  projectId: string,
  runId: string,
  obligationIds: string[],
  now: bigint
): Promise<number> {
  if (obligationIds.length === 0) return 0
  const updated = await prisma.docsObligation.updateMany({
    where: {
      id: { in: obligationIds },
      tenantId,
      projectId,
      runId,
      state: 'open',
    },
    data: { state: 'satisfied', resolvedAt: now },
  })
  return updated.count
}
