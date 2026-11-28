import { describe, expect, it, vi } from 'vitest'
import { hashAgreementSubject, hashDeliverableSubject } from '../kernel/hash.js'
import { loadApprovalSubject, type ApprovalsTransactionPrisma } from '../approvals.repository.js'

describe('phase 04 approval subjects', () => {
  it('loads an agreement only within the requested tenant and hashes its current content', async () => {
    const agreement = { id: 'agr_1', tenantId: 'tenant_1', number: 1, billingCustomerId: 'cus_1', engagementId: null, parentAgreementId: null, type: 'msa', title: 'Agreement', effectiveAt: null, expiresAt: null, draftDocId: null, executedFileId: null, executedHash: null }
    const findFirst = vi.fn().mockResolvedValue(agreement)
    const result = await loadApprovalSubject({ agreement: { findFirst } } as unknown as ApprovalsTransactionPrisma, 'tenant_1', 'agreement', 'agr_1')
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'agr_1', tenantId: 'tenant_1' } })
    expect(result).toEqual({ ok: true, subjectType: 'agreement', agreement, engagementId: null, currentHash: hashAgreementSubject(agreement) })
  })

  it('includes the tenant-scoped release issues in the deliverable approval hash', async () => {
    const deliverable = { id: 'dlv_1', engagementId: 'eng_1', projectId: 'prj_1', goalId: null, releaseId: 'rel_1', name: 'Website', description: '', targetAt: null, previewUrl: null }
    const findMany = vi.fn().mockResolvedValue([{ identifier: 'WEB-1' }])
    const result = await loadApprovalSubject({ deliverable: { findFirst: vi.fn().mockResolvedValue(deliverable) }, issue: { findMany } } as unknown as ApprovalsTransactionPrisma, 'tenant_1', 'deliverable', 'dlv_1')
    expect(findMany).toHaveBeenCalledWith({ where: { tenantId: 'tenant_1', releaseId: 'rel_1', deletedAt: null }, select: { identifier: true } })
    expect(result).toEqual({ ok: true, subjectType: 'deliverable', deliverable, engagementId: 'eng_1', currentHash: hashDeliverableSubject({ ...deliverable, releaseIssueIdentifiers: ['WEB-1'] }) })
  })
})
