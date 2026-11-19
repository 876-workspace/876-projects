import { createHash } from 'node:crypto'
import { PLAN_DOCUMENT_KINDS, type PlanDocumentKind } from '@876/projects'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export type UpsertPlanDocumentResult =
  | 'created'
  | 'updated'
  | 'unchanged'
  | 'completed-run'

export async function upsertPlanDocument(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    planId: string
    kind: PlanDocumentKind
    path: string
    title: string
    body: string
    now: number
  }
): Promise<UpsertPlanDocumentResult> {
  const { tenantId, planId, kind, path, title, body, now } = input
  const plan = await tx.plan.findFirst({
    where: { id: planId, tenantId },
    select: { status: true },
  })
  if (plan?.status === 'completed') return 'completed-run'
  const completedRun = await tx.run.findFirst({
    where: { tenantId, planId, status: 'completed' },
    select: { id: true },
  })
  if (completedRun) return 'completed-run'
  const contentHash = createHash('sha256').update(body, 'utf8').digest('hex')
  const existing = await tx.planDocument.findFirst({
    where: { tenantId, planId, path },
    select: { id: true, contentHash: true, kind: true, title: true },
  })
  if (
    existing &&
    existing.contentHash === contentHash &&
    existing.kind === kind &&
    existing.title === title
  )
    return 'unchanged'
  const data = {
    kind,
    title,
    body,
    contentHash,
    byteSize: Buffer.byteLength(body, 'utf8'),
    updatedAt: BigInt(now),
  }
  if (existing) {
    await tx.planDocument.update({ where: { id: existing.id }, data })
    return 'updated'
  }
  await tx.planDocument.create({
    data: {
      ...data,
      id: generateId('planDocument'),
      tenantId,
      planId,
      path,
      createdAt: BigInt(now),
    },
  })
  return 'created'
}

export async function listPlanDocuments(
  tenantId: string,
  planId: string,
  kind?: PlanDocumentKind
) {
  const rows = await prisma.planDocument.findMany({
    where: { tenantId, planId, ...(kind ? { kind } : {}) },
    select: {
      id: true,
      planId: true,
      kind: true,
      path: true,
      title: true,
      byteSize: true,
      updatedAt: true,
    },
    orderBy: { path: 'asc' },
  })
  return rows.sort((a, b) => {
    const rank = (value: string) => {
      const index = PLAN_DOCUMENT_KINDS.findIndex((item) => item === value)
      return index < 0 ? PLAN_DOCUMENT_KINDS.length : index
    }
    return rank(a.kind) - rank(b.kind)
  })
}

export function getPlanDocument(
  tenantId: string,
  planId: string,
  path: string
) {
  return prisma.planDocument.findFirst({ where: { tenantId, planId, path } })
}

export function countPlanDocuments(
  tenantId: string,
  planId: string
): Promise<number> {
  return prisma.planDocument.count({ where: { tenantId, planId } })
}
