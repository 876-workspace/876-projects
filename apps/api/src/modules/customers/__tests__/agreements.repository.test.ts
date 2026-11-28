import { describe, expect, it, vi } from 'vitest'
import type { Agreement, PrismaClient } from '../../../db/generated/prisma/client.js'
import { executeAgreement, updateAgreementDraft } from '../agreements.repository.js'

const row: Agreement = {
  id: 'agr_1', tenantId: 'tenant_1', number: 1, billingCustomerId: 'cus_1',
  engagementId: null, parentAgreementId: null, type: 'msa', title: 'Terms',
  status: 'sent', effectiveAt: null, expiresAt: null, draftDocId: null,
  executedFileId: null, executedHash: null, executedAt: null, createdAt: 1n, updatedAt: 1n,
}

describe('agreement repository guards', () => {
  it('does not execute when there is no matching internal approval', async () => {
    const findFirst = vi.fn().mockResolvedValue(null)
    const updateMany = vi.fn()
    const db = { approval: { findFirst }, agreement: { updateMany } } as unknown as PrismaClient
    expect(await executeAgreement(db, row, { id: 'file_1', sha256: 'a'.repeat(64), objectIdentity: 'etag' }, 2n)).toBe('approval_required')
    expect(findFirst.mock.calls[0]?.[0].where).toMatchObject({
      tenantId: 'tenant_1', subjectId: 'agr_1', subjectType: 'agreement', kind: 'internal', decision: 'approved',
    })
    expect(updateMany).not.toHaveBeenCalled()
  })

  it('makes edits conditional on tenant and the absence of an execution hash', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 })
    const db = { agreement: { updateMany } } as unknown as PrismaClient
    await updateAgreementDraft(db, row, { title: 'Revised', updatedAt: 2n })
    expect(updateMany.mock.calls[0]?.[0].where).toMatchObject({ tenantId: 'tenant_1', id: 'agr_1', executedHash: null })
  })
})
