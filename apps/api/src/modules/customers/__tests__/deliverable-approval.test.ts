import { describe, expect, it, vi } from 'vitest'
import { hashDeliverableSubject } from '../kernel/hash.js'
import { decideApprovalInTransaction, type ApprovalsRepositoryPrisma } from '../approvals.repository.js'
import { createApprovalsService, type ApprovalsServiceDeps } from '../approvals.service.js'
import type { CustomersStorage } from '../storage.js'

function fixture() {
  const row = { id: 'dlv_1', tenantId: 'ten_1', engagementId: 'eng_1', projectId: 'prj_1', goalId: null, releaseId: null, name: 'Website', description: '', targetAt: null, previewUrl: null, status: 'ready_for_review' }
  const approval = { id: 'apr_1', tenantId: 'ten_1', subjectType: 'deliverable', subjectId: row.id, subjectHash: hashDeliverableSubject(row), kind: 'internal', decision: 'pending', approverContactId: null }
  const approvalUpdate = vi.fn(async () => ({ count: 1 }))
  const deliverableUpdate = vi.fn(async () => ({ count: 1 }))
  const tx = { approval: { findFirst: async () => approval, updateMany: approvalUpdate }, deliverable: { findFirst: async () => row, updateMany: deliverableUpdate } }
  const prisma = { $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as ApprovalsRepositoryPrisma
  const params = { tenantId: 'ten_1', approvalId: 'apr_1', decision: 'approved' as const, method: 'upload' as const, evidenceFileId: 'file_1', exceptions: null, approverUserId: 'user_1', now: 10 }
  return { row, approval, prisma, params, approvalUpdate, deliverableUpdate }
}

describe('deliverable approval', () => {
  it('accepts a matching internal upload approval with evidence', async () => {
    const f = fixture()
    const result = await decideApprovalInTransaction(f.prisma, f.params)
    expect(result.error).toBeNull()
    expect(f.deliverableUpdate).toHaveBeenCalledWith({ where: { id: 'dlv_1', tenantId: 'ten_1', status: 'ready_for_review', engagementId: 'eng_1', projectId: 'prj_1', goalId: null, releaseId: null, name: 'Website', description: '', targetAt: null, previewUrl: null }, data: { status: 'accepted', acceptanceApprovalId: 'apr_1', updatedAt: 10n } })
  })

  it.each([{ method: 'email' as const, evidenceFileId: 'file_1' }, { method: 'upload' as const, evidenceFileId: null }])('requires upload evidence', async (input) => {
    const f = fixture()
    const result = await decideApprovalInTransaction(f.prisma, { ...f.params, ...input })
    expect(result.error?.code).toBe('projects/customers-deliverable-approval-required')
    expect(f.approvalUpdate).not.toHaveBeenCalled()
    expect(f.deliverableUpdate).not.toHaveBeenCalled()
  })

  it('rejects an approval after the deliverable changes', async () => {
    const f = fixture()
    f.row.name = 'Changed website'
    const result = await decideApprovalInTransaction(f.prisma, f.params)
    expect(result.error?.code).toBe('projects/customers-approval-hash-mismatch')
    expect(f.deliverableUpdate).not.toHaveBeenCalled()
  })

  it('rejects evidence belonging to another organization before deciding', async () => {
    const f = fixture()
    const prisma = { ...f.prisma, tenant: { findUnique: async () => ({ id: 'ten_1', organizationId: 'org_1' }) }, approval: { findFirst: async () => f.approval } } as unknown as ApprovalsServiceDeps['prisma']
    const retrieve = vi.fn(async () => ({ data: { id: 'file_1', status: 'ready', owner_type: 'organization', owner_id: 'org_2', purpose: 'projects_customer_evidence', audience: 'app' }, error: null }))
    const storage = { files: { retrieve } } as unknown as CustomersStorage
    const service = createApprovalsService({ prisma, storage: () => storage })
    const result = await service.decideApproval('org_1', 'apr_1', { decision: 'approved', method: 'upload', evidenceFileId: 'file_1' }, { userId: 'user_1' })
    expect(result.error?.code).toBe('projects/customers-deliverable-approval-required')
    expect(retrieve).toHaveBeenCalledTimes(1)
    expect(f.approvalUpdate).not.toHaveBeenCalled()
  })
})
