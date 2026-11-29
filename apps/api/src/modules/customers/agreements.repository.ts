import type { Agreement, PrismaClient } from '../../db/generated/prisma/client.js'
import { generateId } from './kernel/ids.js'
import type { CreateAgreementInput } from './agreements.schemas.js'

type AgreementDb = Pick<PrismaClient, 'agreement' | 'approval'>

export async function findAgreementEngagement(db: PrismaClient, tenantId: string, id: string, billingCustomerId: string) {
  return db.engagement.findFirst({ where: { tenantId, id, billingCustomerId } })
}

export async function createAgreement(db: PrismaClient, tenantId: string, input: CreateAgreementInput, now: bigint) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(async tx => {
        const max = await tx.agreement.aggregate({ where: { tenantId }, _max: { number: true } })
        return tx.agreement.create({ data: {
          id: generateId('agreement'), tenantId, number: (max._max.number ?? 0) + 1,
          billingCustomerId: input.billingCustomerId, engagementId: input.engagementId ?? null,
          parentAgreementId: input.parentAgreementId ?? null, type: input.type, title: input.title,
          effectiveAt: input.effectiveAt == null ? null : BigInt(input.effectiveAt),
          expiresAt: input.expiresAt == null ? null : BigInt(input.expiresAt),
          draftDocId: input.draftDocId ?? null, createdAt: now, updatedAt: now,
        } })
      })
    } catch (error) {
      if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') || attempt === 4) throw error
    }
  }
  throw new Error('Unable to allocate agreement number')
}

export async function listAgreements(db: AgreementDb, tenantId: string) {
  return db.agreement.findMany({ where: { tenantId }, orderBy: { number: 'desc' } })
}

export async function transitionAgreement(db: AgreementDb, row: Agreement, status: string, now: bigint) {
  return db.agreement.updateMany({ where: { tenantId: row.tenantId, id: row.id, status: row.status, updatedAt: row.updatedAt, executedHash: row.executedHash }, data: { status, updatedAt: now } })
}

export async function findAgreement(db: AgreementDb, tenantId: string, id: string) {
  return db.agreement.findFirst({ where: { tenantId, id } })
}

/** Update only the exact unexecuted snapshot read by the caller. */
export async function updateAgreementDraft(
  db: AgreementDb,
  row: Agreement,
  data: { title?: string; effectiveAt?: bigint | null; expiresAt?: bigint | null; draftDocId?: string | null; updatedAt: bigint }
) {
  return db.agreement.updateMany({
    where: {
      id: row.id, tenantId: row.tenantId, status: row.status,
      executedHash: null, title: row.title, effectiveAt: row.effectiveAt,
      expiresAt: row.expiresAt, draftDocId: row.draftDocId,
    },
    data,
  })
}

/** An approval must describe the current subject; the write is conditional on
 * that same subject snapshot so a concurrent edit cannot use stale approval. */
export async function executeAgreement(
  db: AgreementDb,
  row: Agreement,
  file: { id: string; sha256: string; objectIdentity: string },
  now: bigint
): Promise<'executed' | 'approval_required' | 'conflict'> {
  const approval = await findAgreementApproval(db, row, file.id, file.sha256, file.objectIdentity)
  if (!approval) return 'approval_required'
  const result = await db.agreement.updateMany({
    where: {
      id: row.id, tenantId: row.tenantId, status: 'sent', executedHash: null,
      number: row.number, billingCustomerId: row.billingCustomerId,
      engagementId: row.engagementId, parentAgreementId: row.parentAgreementId,
      type: row.type, title: row.title, effectiveAt: row.effectiveAt,
      expiresAt: row.expiresAt, draftDocId: row.draftDocId,
      executedFileId: row.executedFileId,
    },
    data: { status: 'executed', executedFileId: file.id, executedHash: file.sha256, executedAt: now, updatedAt: now },
  })
  return result.count === 1 ? 'executed' : 'conflict'
}

export async function findAgreementApproval(db: AgreementDb, row: Agreement, fileId: string, sha256: string, objectIdentity: string) {
  return db.approval.findFirst({
    where: {
      tenantId: row.tenantId, subjectType: 'agreement', subjectId: row.id,
      kind: 'internal', decision: 'approved', subjectHash: sha256, objectIdentity, evidenceFileId: fileId,
    },
    select: { id: true },
  })
}
