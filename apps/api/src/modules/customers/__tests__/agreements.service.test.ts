import { describe, expect, it, vi } from 'vitest'
import type { Agreement, PrismaClient } from '../../../db/generated/prisma/client.js'
import { createAgreementsService } from '../agreements.service.js'
import type { CustomersBilling } from '../billing.js'
import type { CustomersStorage } from '../storage.js'

vi.mock('../billing.js', () => ({ retrieveBillingCustomer: async () => ({ data: { id: 'cus_1' }, error: null }) }))

function fixture() {
  const rows: Agreement[] = [{ id: 'agr_1', tenantId: 'tenant_1', number: 1, billingCustomerId: 'cus_1', engagementId: null, parentAgreementId: null, type: 'msa', title: 'Terms', status: 'sent', effectiveAt: null, expiresAt: null, draftDocId: null, executedFileId: null, executedHash: null, executedAt: null, createdAt: 1n, updatedAt: 1n }]
  let approvalHash = ''
  const agreement = {
    findFirst: async ({ where }: { where: { id: string; tenantId: string } }) => rows.find(r => r.id === where.id && r.tenantId === where.tenantId) ?? null,
    aggregate: async ({ where }: { where: { tenantId: string } }) => ({ _max: { number: Math.max(0, ...rows.filter(r => r.tenantId === where.tenantId).map(r => r.number)) } }),
    create: async ({ data }: { data: Partial<Agreement> }) => { const row = { status: 'draft', executedFileId: null, executedHash: null, executedAt: null, ...data } as Agreement; rows.push(row); return row },
    updateMany: async ({ where, data }: { where: Partial<Agreement>; data: Partial<Agreement> }) => {
      const row = rows.find(r => Object.entries(where).every(([key, value]) => r[key as keyof Agreement] === value))
      if (!row) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
    findMany: async ({ where }: { where: { tenantId: string } }) => rows.filter(r => r.tenantId === where.tenantId),
  }
  const raw = { tenant: { findUnique: async ({ where }: { where: { organizationId: string } }) => ({ id: where.organizationId === 'org_1' ? 'tenant_1' : 'tenant_2', organizationId: where.organizationId }) }, agreement, approval: { findFirst: async ({ where }: { where: { subjectHash: string } }) => where.subjectHash === approvalHash ? { id: 'apr_1' } : null }, $transaction: async (fn: (tx: unknown) => unknown) => fn(raw) }
  const file = { id: 'file_1', owner_type: 'organization', owner_id: 'org_1', status: 'ready', purpose: 'projects_customer_agreement', audience: 'app', content_type: 'application/pdf', size_bytes: 3 }
  const hash = 'c35b21d6ca39aa7cc3b79a705d989f1a6e88b99ab43988d74048799e3db926a3'
  const storage = { uploads: { complete: async () => ({ data: file, error: null }) }, resourceLinks: { create: async () => ({ data: { id: 'link_1' }, error: null }) }, files: { retrieve: async () => ({ data: file, error: null }), verifyAgreement: async () => ({ data: { sha256: hash, object_identity: 'etag', recorded_sha256: hash, recorded_object_identity: 'etag' }, error: null }), retainAgreement: async () => ({ data: { id: 'file_1' }, error: null }) } } as unknown as CustomersStorage
  const service = createAgreementsService({ prisma: raw as unknown as PrismaClient, billing: {} as CustomersBilling, storage: () => storage, now: () => 10 })
  return { rows, service, approve: (hash: string) => { approvalHash = hash } }
}

describe('agreement flow', () => {
  it('requires a matching approval, preserves the executed record and creates an amendment', async () => {
    const f = fixture()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('pdf'))
    try {
      f.approve('a'.repeat(64))
      await f.service.update('org_1', 'agr_1', { title: 'Changed' })
      expect((await f.service.execute('org_1', 'agr_1', 'user_1', { sessionId: 'upl_1' })).error?.code).toBe('projects/customers-agreement-invalid-transition')
      f.approve('c35b21d6ca39aa7cc3b79a705d989f1a6e88b99ab43988d74048799e3db926a3')
      const executed = await f.service.execute('org_1', 'agr_1', 'user_1', { sessionId: 'upl_1' })
      expect(executed.data).toMatchObject({ status: 'executed', executedFileId: 'file_1', executedAt: 10, executedHash: 'c35b21d6ca39aa7cc3b79a705d989f1a6e88b99ab43988d74048799e3db926a3' })
      expect((await f.service.update('org_1', 'agr_1', { title: 'Forbidden' })).error?.code).toBe('projects/customers-agreement-immutable')
      const amendment = await f.service.create('org_1', { billingCustomerId: 'cus_1', parentAgreementId: 'agr_1', type: 'amendment', title: 'Amendment' })
      expect(amendment.data).toMatchObject({ parentAgreementId: 'agr_1', type: 'amendment', status: 'draft' })
      expect(f.rows[0]?.title).toBe('Changed')
    } finally { fetchMock.mockRestore() }
  })
  it('isolates agreement reads and amendment parents by tenant', async () => {
    const f = fixture()
    f.rows[0]!.executedHash = 'a'.repeat(64)
    expect((await f.service.get('org_2', 'agr_1')).error?.code).toBe('projects/customers-agreement-not-found')
    expect((await f.service.update('org_2', 'agr_1', { title: 'Other' })).error?.code).toBe('projects/customers-agreement-not-found')
    expect((await f.service.create('org_2', { billingCustomerId: 'cus_1', parentAgreementId: 'agr_1', type: 'amendment', title: 'Other' })).error?.code).toBe('projects/customers-agreement-parent-not-found')
    expect((await f.service.list('org_2')).data?.items).toEqual([])
  })
})
