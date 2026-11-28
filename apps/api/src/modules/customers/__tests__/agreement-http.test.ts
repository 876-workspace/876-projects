import express from 'express'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../../db/generated/prisma/client.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import { createCustomersApiRouter } from '../extension.js'
import type { CustomersBilling } from '../billing.js'
import type { CustomersStorage } from '../storage.js'

vi.mock('../billing.js', () => ({
  retrieveBillingCustomer: async () => ({ data: { id: 'cus_1' }, error: null }),
}))

function harness() {
  type Row = Record<string, unknown>
  const agreements: Row[] = [
    {
      id: 'agr_1',
      tenantId: 'ten_1',
      number: 1,
      billingCustomerId: 'cus_1',
      engagementId: null,
      parentAgreementId: null,
      type: 'msa',
      title: 'Terms',
      status: 'sent',
      effectiveAt: null,
      expiresAt: null,
      draftDocId: null,
      executedFileId: null,
      executedHash: null,
      executedAt: null,
      createdAt: 1n,
      updatedAt: 1n,
    },
  ]
  const deliverables: Row[] = [
    {
      id: 'dlv_1',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: null,
      releaseId: null,
      name: 'Site',
      description: '',
      targetAt: null,
      previewUrl: null,
      status: 'ready_for_review',
      acceptanceApprovalId: null,
      createdAt: 1n,
      updatedAt: 1n,
    },
  ]
  const approvals: Row[] = []
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value)
  const table = (rows: Row[]) => ({
    findFirst: async ({ where }: { where: Row }) =>
      rows.find((row) => matches(row, where)) ?? null,
    findMany: async () => [],
    create: async ({ data }: { data: Row }) => {
      const row = { ...data }
      rows.push(row)
      return row
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const row = rows.find((item) => matches(item, where))
      if (!row) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
  })
  const agreement = {
    ...table(agreements),
    aggregate: async () => ({ _max: { number: 1 } }),
    create: async ({ data }: { data: Row }) => {
      const row = {
        status: 'draft',
        executedFileId: null,
        executedHash: null,
        executedAt: null,
        ...data,
      }
      agreements.push(row)
      return row
    },
  }
  const db = {
    tenant: {
      findUnique: async ({ where }: { where: { organizationId: string } }) => ({
        id: where.organizationId === 'org_1' ? 'ten_1' : 'ten_2',
        organizationId: where.organizationId,
      }),
    },
    agreement,
    approval: table(approvals),
    deliverable: table(deliverables),
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  }
  const contents: Record<string, string> = {
    file_1: 'pdf',
    file_2: 'pdf',
    evidence: 'proof',
  }
  const file = (id: string) => ({
    id,
    owner_type: 'organization',
    owner_id: 'org_1',
    status: 'ready',
    purpose:
      id === 'evidence'
        ? 'projects_customer_evidence'
        : 'projects_customer_agreement',
    audience: 'app',
    content_type: 'application/pdf',
    size_bytes: contents[id]!.length,
    original_name: 'signed.pdf',
  })
  const recorded = (id: string) =>
    createHash('sha256')
      .update(id === 'evidence' ? 'proof' : 'pdf')
      .digest('hex')
  const links: Row[] = []
  const retained: string[] = []
  const storage = {
    uploads: {
      create: async () => ({
        data: {
          id: 'evidence',
          file_id: 'evidence',
          upload_url: 'https://upload.example',
          headers: {},
          method: 'PUT',
          upload_body: 'raw',
          expires_at: 100,
        },
        error: null,
      }),
      complete: async (id: string) => ({ data: file(id), error: null }),
    },
    files: {
      retrieve: async (id: string) => ({ data: file(id), error: null }),
      verifyAgreement: async (id: string) => ({
        data: {
          sha256: createHash('sha256').update(contents[id]!).digest('hex'),
          object_identity: contents[id],
          recorded_sha256: recorded(id),
          recorded_object_identity: id === 'evidence' ? 'proof' : 'pdf',
        },
        error: null,
      }),
      retainAgreement: async (id: string) => {
        retained.push(id)
        return { data: { id }, error: null }
      },
    },
    resourceLinks: {
      create: async (params: Row) => {
        links.push(params)
        return { data: { id: 'link_1', ...params }, error: null }
      },
      list: async (params: Row) => ({
        data: {
          object: 'list',
          data: links.filter((link) => link.resource_id === params.resource_id),
        },
        error: null,
      }),
    },
  } as unknown as CustomersStorage
  const helpers: CustomersRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope: async () => ({ ok: true as const }),
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules: () => (_req, _res, next) => next(),
  }
  const app = express()
  app.use((_req, res, next) => {
    res.locals.session = {
      userId: 'user_1',
      permissions: ['projects.view', 'projects.edit'],
    }
    next()
  })
  app.use(
    '/orgs/:organizationId',
    createCustomersApiRouter({
      prisma: db as unknown as PrismaClient,
      billing: {} as CustomersBilling,
      storage: () => storage,
    }).create(helpers)
  )
  return { app, contents, retained, approvals, agreements, deliverables }
}

async function withHttp(
  fn: (
    f: ReturnType<typeof harness> & {
      request: (
        path: string,
        body?: unknown,
        method?: string
      ) => Promise<{
        status: number
        body: {
          data: Record<string, unknown> | null
          error: { code: string } | null
        }
      }>
    }
  ) => Promise<void>
) {
  const f = harness()
  const server = f.app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port bound')
  const request = async (path: string, body?: unknown, method = 'POST') => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/orgs/${path}`,
      {
        method,
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    )
    return {
      status: response.status,
      body: (await response.json()) as {
        data: Record<string, unknown> | null
        error: { code: string } | null
      },
    }
  }
  try {
    await fn({ ...f, request })
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
}

async function approve(
  request: Parameters<Parameters<typeof withHttp>[0]>[0]['request'],
  subjectType: string,
  subjectId: string,
  sessionId?: string
) {
  const created = await request('org_1/approvals', {
    subjectType,
    subjectId,
    kind: 'internal',
    ...(sessionId ? { sessionId } : {}),
  })
  expect(created.status).toBe(201)
  return created.body.data!
}

describe('agreement and deliverable HTTP flows', () => {
  it('binds approval to the uploaded bytes and executes once, preserving amendments', async () =>
    withHttp(async (f) => {
      const approval = await approve(f.request, 'agreement', 'agr_1', 'file_1')
      expect(approval).toMatchObject({
        subjectHash: createHash('sha256').update('pdf').digest('hex'),
        evidenceFileId: 'file_1',
      })
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).status
      ).toBe(200)
      expect(
        (
          await f.request('org_1/agreements/agr_1/execute', {
            sessionId: 'file_2',
          })
        ).status
      ).toBe(422)
      const executed = await f.request('org_1/agreements/agr_1/execute', {
        sessionId: 'file_1',
      })
      expect(executed.status).toBe(200)
      expect(executed.body.data).toMatchObject({
        status: 'executed',
        executedFileId: 'file_1',
        executedHash: approval.subjectHash,
      })
      expect(f.retained).toEqual(['file_1'])
      expect(
        (
          await f.request('org_1/agreements/agr_1/execute', {
            sessionId: 'file_1',
          })
        ).status
      ).toBe(422)
      expect(
        (
          await f.request(
            'org_1/agreements/agr_1',
            { title: 'Edited' },
            'PATCH'
          )
        ).body.error?.code
      ).toBe('projects/customers-agreement-immutable')
      const amendment = await f.request('org_1/agreements', {
        billingCustomerId: 'cus_1',
        parentAgreementId: 'agr_1',
        type: 'amendment',
        title: 'Amendment',
      })
      expect(amendment.status).toBe(201)
      expect(amendment.body.data).toMatchObject({
        parentAgreementId: 'agr_1',
        status: 'draft',
      })
    }))

  it('rejects changed bytes at decision and execution', async () =>
    withHttp(async (f) => {
      const approval = await approve(f.request, 'agreement', 'agr_1', 'file_1')
      f.contents.file_1 = 'new'
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).body.error?.code
      ).toBe('projects/customers-approval-hash-mismatch')
      f.contents.file_1 = 'pdf'
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).status
      ).toBe(200)
      f.contents.file_1 = 'new'
      expect(
        (
          await f.request('org_1/agreements/agr_1/execute', {
            sessionId: 'file_1',
          })
        ).status
      ).toBe(409)
      expect(f.agreements[0]).toMatchObject({
        status: 'sent',
        executedHash: null,
      })
    }))

  it('rejects a client-supplied agreement hash and an approval for another agreement', async () =>
    withHttp(async (f) => {
      const forged = await f.request('org_1/approvals', {
        subjectType: 'agreement',
        subjectId: 'agr_1',
        kind: 'internal',
        sessionId: 'file_1',
        subjectHash: 'forged',
      })
      expect(forged.status).toBe(400)
      expect(f.approvals).toHaveLength(0)
      const approval = await approve(f.request, 'agreement', 'agr_1', 'file_1')
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).status
      ).toBe(200)
      f.agreements.push({ ...f.agreements[0], id: 'agr_2', number: 2 })
      expect(
        (
          await f.request('org_1/agreements/agr_2/execute', {
            sessionId: 'file_1',
          })
        ).status
      ).toBe(422)
    }))

  it('requires an approval and evidence for deliverable acceptance', async () =>
    withHttp(async (f) => {
      expect(
        (
          await f.request('org_1/deliverables/dlv_1/transition', {
            status: 'accepted',
          })
        ).body.error?.code
      ).toBe('projects/customers-deliverable-approval-required')
      const approval = await approve(f.request, 'deliverable', 'dlv_1')
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).body.error?.code
      ).toBe('projects/customers-deliverable-approval-required')
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
            evidenceFileId: 'evidence',
          })
        ).status
      ).toBe(422)
      expect(
        (
          await f.request('org_1/deliverables/dlv_1/evidence/uploads', {
            fileName: 'proof.pdf',
            contentType: 'application/pdf',
            sizeBytes: 5,
          })
        ).status
      ).toBe(201)
      expect(
        (
          await f.request(
            'org_1/deliverables/dlv_1/evidence/uploads/complete',
            { sessionId: 'evidence' }
          )
        ).status
      ).toBe(200)
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
            evidenceFileId: 'evidence',
          })
        ).status
      ).toBe(200)
      expect(f.deliverables[0]).toMatchObject({
        status: 'accepted',
        acceptanceApprovalId: approval.id,
      })
    }))

  it('rejects acceptance evidence changed after upload and invalid evidence uploads', async () =>
    withHttp(async (f) => {
      const approval = await approve(f.request, 'deliverable', 'dlv_1')
      expect(
        (
          await f.request('org_1/deliverables/dlv_1/evidence/uploads', {
            fileName: 'a.exe',
            contentType: 'application/x-msdownload',
            sizeBytes: 5,
          })
        ).status
      ).toBe(400)
      expect(
        (
          await f.request('org_1/deliverables/dlv_1/evidence/uploads', {
            fileName: 'a.pdf',
            contentType: 'application/pdf',
            sizeBytes: 25 * 1024 * 1024 + 1,
          })
        ).status
      ).toBe(400)
      expect(
        (
          await f.request('org_1/deliverables/dlv_1/evidence/uploads', {
            fileName: 'a.pdf',
            contentType: 'application/pdf',
            sizeBytes: 5,
            audience: 'internal',
          })
        ).status
      ).toBe(400)
      expect(
        (
          await f.request(
            'org_1/deliverables/dlv_1/evidence/uploads/complete',
            { sessionId: 'evidence' }
          )
        ).status
      ).toBe(200)
      f.contents.evidence = 'swapped'
      expect(
        (
          await f.request(
            'org_1/deliverables/dlv_1/evidence/uploads/complete',
            { sessionId: 'evidence' }
          )
        ).body.error?.code
      ).toBe('projects/customers-approval-hash-mismatch')
      expect(
        (
          await f.request(`org_1/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
            evidenceFileId: 'evidence',
          })
        ).body.error?.code
      ).toBe('projects/customers-approval-hash-mismatch')
      expect(f.deliverables[0]).toMatchObject({
        status: 'ready_for_review',
        acceptanceApprovalId: null,
      })
    }))

  it('isolates agreements and approvals across tenants', async () =>
    withHttp(async (f) => {
      const approval = await approve(f.request, 'agreement', 'agr_1', 'file_1')
      expect(
        (await f.request('org_2/agreements/agr_1', undefined, 'GET')).status
      ).toBe(404)
      expect(
        (
          await f.request(`org_2/approvals/${approval.id}/decide`, {
            decision: 'approved',
            method: 'upload',
          })
        ).status
      ).toBe(404)
      expect(
        (
          await f.request('org_2/agreements/agr_1/execute', {
            sessionId: 'file_1',
          })
        ).status
      ).toBe(404)
    }))
})
