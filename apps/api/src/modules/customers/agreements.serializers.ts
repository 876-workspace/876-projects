import type { Agreement } from '../../db/generated/prisma/client.js'
import { hashAgreementSubject } from './kernel/hash.js'

export function serializeAgreement(row: Agreement) {
  return {
    object: 'projects.agreement' as const,
    ...row,
    subjectHash: hashAgreementSubject(row),
    effectiveAt: row.effectiveAt === null ? null : Number(row.effectiveAt),
    expiresAt: row.expiresAt === null ? null : Number(row.expiresAt),
    executedAt: row.executedAt === null ? null : Number(row.executedAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}
