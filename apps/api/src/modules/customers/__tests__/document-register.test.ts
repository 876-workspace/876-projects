import { describe, expect, it, vi } from 'vitest'
import type { PrismaClient, DocumentRegisterEntry } from '../../../db/generated/prisma/client.js'
import { createDocumentRegisterService } from '../document-register.service.js'

function fixture() {
  const rows: DocumentRegisterEntry[] = []
  const table = {
    create: vi.fn(async ({ data }: { data: Partial<DocumentRegisterEntry> }) => { const row = { storageFileId: null, projectsDocId: null, vaultPointer: null, status: 'requested', audience: 'internal', required: false, ...data } as DocumentRegisterEntry; rows.push(row); return row }),
    findFirst: vi.fn(async ({ where }: { where: { id: string; tenantId: string } }) => rows.find(row => row.id === where.id && row.tenantId === where.tenantId) ?? null),
    findMany: vi.fn(async ({ where }: { where: { tenantId: string; subjectType: string; subjectId: string } }) => rows.filter(row => row.tenantId === where.tenantId && row.subjectType === where.subjectType && row.subjectId === where.subjectId)),
    count: vi.fn(async ({ where }: { where: { tenantId: string; subjectType: string; subjectId: string } }) => rows.filter(row => row.tenantId === where.tenantId && row.subjectType === where.subjectType && row.subjectId === where.subjectId).length),
    updateMany: vi.fn(async ({ where, data }: { where: { id: string; tenantId: string }; data: Partial<DocumentRegisterEntry> }) => { const row = rows.find(r => r.id === where.id && r.tenantId === where.tenantId); if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 } }),
    deleteMany: vi.fn(async ({ where }: { where: { id: string; tenantId: string } }) => { const index = rows.findIndex(r => r.id === where.id && r.tenantId === where.tenantId); if (index < 0) return { count: 0 }; rows.splice(index, 1); return { count: 1 } }),
  }
  const prisma = { tenant: { findUnique: async ({ where }: { where: { organizationId: string } }) => ({ id: where.organizationId, organizationId: where.organizationId }) }, documentRegisterEntry: table } as unknown as PrismaClient
  return { rows, table, service: createDocumentRegisterService({ prisma, now: () => 100 }) }
}
const base = { subjectType: 'engagement', subjectId: 'eng_1', docType: 'credential', title: 'Production vault', vaultPointer: 'vault://team/production' }

describe('document register', () => {
  it('creates, lists by subject, updates and deletes only within the tenant', async () => {
    const f = fixture()
    const created = await f.service.create('org_1', base)
    expect(created.data).toMatchObject({ vaultPointer: base.vaultPointer, required: false, createdAt: 100 })
    const id = created.data!.id
    expect((await f.service.list('org_1', { subjectType: 'engagement', subjectId: 'eng_1' })).data?.items).toHaveLength(1)
    expect((await f.service.list('org_2', { subjectType: 'engagement', subjectId: 'eng_1' })).data?.items).toHaveLength(0)
    expect((await f.service.update('org_2', id, { required: true })).error).not.toBeNull()
    expect((await f.service.update('org_1', id, { required: true, status: 'received', audience: 'restricted' })).data).toMatchObject({ required: true, status: 'received', audience: 'restricted' })
    expect((await f.service.delete('org_2', id)).error).not.toBeNull()
    expect((await f.service.delete('org_1', id)).data).toMatchObject({ deleted: true })
  })
  it.each([
    { vaultPointer: null }, { vaultPointer: 'password123' }, { storageFileId: 'file_1' }, { projectsDocId: 'doc_1' },
    { title: 'password=abc' }, { title: 'token = abc' }, { title: '-----BEGIN PRIVATE KEY-----' }, { title: 'x'.repeat(121) },
    { docType: 'proposal' },
  ])('rejects invalid credential or secret input %#', async patch => {
    const f = fixture()
    expect((await f.service.create('org_1', { ...base, ...patch })).error?.code).toBe('projects/invalid-request')
    expect(f.table.create).not.toHaveBeenCalled()
  })
  it('validates the merged record on update', async () => {
    const f = fixture()
    const created = await f.service.create('org_1', base)
    expect((await f.service.update('org_1', created.data!.id, { storageFileId: 'file_1' })).error?.code).toBe('projects/invalid-request')
    expect((await f.service.update('org_1', created.data!.id, { docType: 'proposal' })).error?.code).toBe('projects/invalid-request')
    expect(f.table.updateMany).not.toHaveBeenCalled()
  })
})
