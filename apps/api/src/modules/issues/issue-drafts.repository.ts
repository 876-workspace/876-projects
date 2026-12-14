import { randomUUID } from 'node:crypto'
import type { IssueDraftFields } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

type Owner = { tenantId: string; ownerUserId: string }

export function findDraft(owner: Owner, id: string) {
  return prisma.issueDraft.findFirst({ where: { ...owner, id } })
}

export async function listDrafts(owner: Owner, after?: string) {
  const cursor = after ? await findDraft(owner, after) : null
  if (after && (!cursor || cursor.publishedIssueId)) return null
  return prisma.issueDraft.findMany({
    where: {
      ...owner,
      publishedIssueId: null,
      ...(cursor
        ? {
            OR: [
              { updatedAt: { lt: cursor.updatedAt } },
              { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: 26,
  })
}

export function createDraft(owner: Owner, fields: IssueDraftFields) {
  return prisma.issueDraft.create({
    data: {
      ...owner,
      id: randomUUID(),
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
      fields,
    },
  })
}

export function updateDraft(
  owner: Owner,
  id: string,
  revision: number,
  fields: IssueDraftFields
) {
  return prisma.issueDraft
    .updateManyAndReturn({
      where: { ...owner, id, revision, publishedIssueId: null },
      data: {
        fields,
        updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        revision: { increment: 1 },
      },
    })
    .then(([row]) => row ?? null)
}

export function discardDraft(owner: Owner, id: string, revision: number) {
  return prisma.issueDraft.deleteMany({
    where: { ...owner, id, revision, publishedIssueId: null },
  })
}

export function consumeDraft(
  tx: Prisma.TransactionClient,
  owner: Owner,
  id: string,
  revision: number,
  publishedIssueId: string
) {
  return tx.issueDraft.updateMany({
    where: { ...owner, id, revision, publishedIssueId: null },
    data: {
      publishedIssueId,
      fields: Prisma.DbNull,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    },
  })
}
