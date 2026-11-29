import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express, { type RequestHandler } from 'express'
import { describe, expect, it } from 'vitest'

import type {
  Approval,
  Engagement,
  HandoverChecklistItem,
} from '../../../db/generated/prisma/client.js'
import { hashHandoverSubject } from '../kernel/hash.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import { createApprovalsService, type ApprovalsServiceDeps } from '../approvals.service.js'
import {
  hasIncompleteRequiredHandoverItems,
  listIncompleteRequiredHandoverItems,
} from '../handover.repository.js'
import { mountHandoverRoutes } from '../handover.routes.js'
import { HANDOVER_STANDARD_SEED_CATEGORIES } from '../handover.schemas.js'
import {
  createHandoverService,
  type HandoverServiceDeps,
} from '../handover.service.js'

interface FakeTenant {
  id: string
  organizationId: string
}

type FakeEngagement = Pick<Engagement, 'id' | 'tenantId' | 'status'>

function matchesNotIn(value: string, filter?: { notIn?: string[] }): boolean {
  if (!filter || !Array.isArray(filter.notIn)) return true
  return !filter.notIn.includes(value)
}

const refFakes = {
  resolveDocsPage: async (tenantId: string, id: string) =>
    id.startsWith('doc_foreign') ? null : ({ id, tenantId } as never),
  storage: () => ({
    files: {
      async retrieve(fileId: string) {
        const foreign = fileId.startsWith('fil_foreign')
        return {
          data: {
            id: fileId,
            status: 'ready',
            owner_type: 'organization',
            owner_id: foreign ? 'org_2' : 'org_1',
            original_name: 'x.pdf',
            content_type: 'application/pdf',
            size_bytes: 10,
            purpose: 'projects_customer_internal_document',
          },
          error: null,
        }
      },
    },
  }) as never,
}

function createFakePrisma() {
  const tenants: FakeTenant[] = [
    { id: 'ten_1', organizationId: 'org_1' },
    { id: 'ten_2', organizationId: 'org_2' },
  ]
  let engagements: FakeEngagement[] = [
    { id: 'eng_1', tenantId: 'ten_1', status: 'active' },
    { id: 'eng_2', tenantId: 'ten_2', status: 'active' },
  ]
  let items: HandoverChecklistItem[] = []
  let approvals: Approval[] = []

  const db = {
    tenant: {
      async findFirst({
        where,
      }: {
        where: { organizationId?: string; id?: string }
      }) {
        return (
          tenants.find(
            (t) =>
              (where.organizationId === undefined ||
                t.organizationId === where.organizationId) &&
              (where.id === undefined || t.id === where.id)
          ) ?? null
        )
      },
      async findUnique({
        where,
      }: {
        where: { organizationId?: string; id?: string }
      }) {
        return (
          tenants.find(
            (t) =>
              (where.organizationId === undefined ||
                t.organizationId === where.organizationId) &&
              (where.id === undefined || t.id === where.id)
          ) ?? null
        )
      },
    },
    engagement: {
      async findFirst({ where }: { where: { id: string; tenantId: string } }) {
        const match = engagements.find(
          (row) => row.id === where.id && row.tenantId === where.tenantId
        )
        return match ? { ...match } : null
      },
    },
    approval: {
      async findFirst({ where }: { where: { id: string; tenantId: string } }) {
        const match = approvals.find(
          (row) => row.id === where.id && row.tenantId === where.tenantId
        )
        return match ? { ...match } : null
      },
      async findMany({
        where,
      }: {
        where: {
          tenantId: string
          subjectType?: string
          subjectId?: string
        }
      }) {
        return approvals
          .filter(
            (row) =>
              row.tenantId === where.tenantId &&
              (where.subjectType === undefined ||
                row.subjectType === where.subjectType) &&
              (where.subjectId === undefined || row.subjectId === where.subjectId)
          )
          .map((row) => ({ ...row }))
      },
      async count() {
        return approvals.length
      },
      async create({ data }: { data: Approval }) {
        const created = { ...data }
        approvals.push(created)
        return { ...created }
      },
      async updateMany({
        where,
        data,
      }: {
        where: { id: string; tenantId: string; decision?: string }
        data: Partial<Approval>
      }) {
        let count = 0
        approvals = approvals.map((row) => {
          if (
            row.id === where.id &&
            row.tenantId === where.tenantId &&
            (where.decision === undefined || row.decision === where.decision)
          ) {
            count += 1
            return { ...row, ...data }
          }
          return row
        })
        return { count }
      },
    },
    handoverChecklistItem: {
      async findMany({
        where,
        orderBy,
        select,
      }: {
        where: {
          tenantId: string
          engagementId: string
          required?: boolean
          status?: { notIn?: string[] }
        }
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>
        select?: {
          id?: boolean
          category?: boolean
          title?: boolean
          status?: boolean
        }
      }) {
        const filtered = items.filter(
          (row) =>
            row.tenantId === where.tenantId &&
            row.engagementId === where.engagementId &&
            (where.required === undefined || row.required === where.required) &&
            matchesNotIn(row.status, where.status)
        )
        const sorted = [...filtered]
        if (orderBy && orderBy.length > 0) {
          sorted.sort((a, b) => {
            for (const clause of orderBy) {
              if (clause.createdAt) {
                const dir = clause.createdAt === 'asc' ? 1 : -1
                if (a.createdAt !== b.createdAt) {
                  return a.createdAt < b.createdAt ? -dir : dir
                }
              }
              if (clause.id) {
                const dir = clause.id === 'asc' ? 1 : -1
                if (a.id !== b.id) {
                  return a.id < b.id ? -dir : dir
                }
              }
            }
            return 0
          })
        }
        if (select) {
          return sorted.map((row) => ({
            id: row.id,
            category: row.category,
            title: row.title,
            status: row.status,
          }))
        }
        return sorted.map((row) => ({ ...row }))
      },
      async findFirst({ where }: { where: { id: string; tenantId: string } }) {
        const match = items.find(
          (row) => row.id === where.id && row.tenantId === where.tenantId
        )
        return match ? { ...match } : null
      },
      async count({
        where,
      }: {
        where: {
          tenantId: string
          engagementId: string
          required?: boolean
          status?: { notIn?: string[] }
        }
      }) {
        return items.filter(
          (row) =>
            row.tenantId === where.tenantId &&
            row.engagementId === where.engagementId &&
            (where.required === undefined || row.required === where.required) &&
            matchesNotIn(row.status, where.status)
        ).length
      },
      async create({ data }: { data: HandoverChecklistItem }) {
        const created = { ...data, revision: data.revision ?? 0 }
        items.push(created)
        return { ...created }
      },
      async updateMany({
        where,
        data,
      }: {
        where: { id: string; tenantId: string; revision?: number }
        data: Omit<Partial<HandoverChecklistItem>, 'revision'> & {
          revision?: { increment: number }
        }
      }) {
        let count = 0
        items = items.map((row) => {
          if (
            row.id === where.id &&
            row.tenantId === where.tenantId &&
            (where.revision === undefined || row.revision === where.revision)
          ) {
            count += 1
            const { revision: bump, ...rest } = data as Partial<HandoverChecklistItem> & {
              revision?: { increment: number }
            }
            return {
              ...row,
              ...rest,
              revision: row.revision + (bump?.increment ?? 0),
            }
          }
          return row
        })
        return { count }
      },
      async deleteMany({
        where,
      }: {
        where: { id: string; tenantId: string }
      }) {
        const before = items.length
        items = items.filter(
          (row) => !(row.id === where.id && row.tenantId === where.tenantId)
        )
        return { count: before - items.length }
      },
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const engagementsSnapshot = engagements.map((row) => ({ ...row }))
      const itemsSnapshot = items.map((row) => ({ ...row }))
      const approvalsSnapshot = approvals.map((row) => ({ ...row }))
      try {
        return await fn(db)
      } catch (err) {
        engagements = engagementsSnapshot
        items = itemsSnapshot
        approvals = approvalsSnapshot
        throw err
      }
    },
  }

  return {
    prisma: db as unknown as NonNullable<HandoverServiceDeps['prisma']> &
      NonNullable<ApprovalsServiceDeps['prisma']>,
    tenants,
    get engagements() {
      return engagements
    },
    get items() {
      return items
    },
    get approvals() {
      return approvals
    },
  }
}

function createHttpHarness(options: {
  authorizeScope?: CustomersRouterHelpers['authorizeProjectsScope']
  gate?: (...modules: string[]) => RequestHandler
  role?: string
  sessionUserId?: string | null
} = {}) {
  const store = createFakePrisma()
  let clock = 1_700_100_000

  const service = createHandoverService({
    prisma: store.prisma,
    ...refFakes,
    now: () => clock,
  })

  const helpers: CustomersRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope:
      options.authorizeScope ?? (async () => ({ ok: true as const })),
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules: options.gate ?? (() => (_req, _res, next) => next()),
  }

  const router = helpers.createRouter()
  mountHandoverRoutes(router, helpers, service)

  const app = express()
  app.use((_req, res, next) => {
    const locals = res.locals as Record<string, unknown>
    if (options.sessionUserId !== null || options.role) {
      locals.session = {
        ...(options.sessionUserId !== null
          ? { userId: options.sessionUserId ?? 'usr_session' }
          : {}),
        ...(options.role ? { role: options.role } : {}),
      }
    }
    next()
  })
  app.use('/v1/organizations/:organizationId/x/customers', router)

  return {
    app,
    store,
    setNow(nextNow: number) {
      clock = nextNow
    },
  }
}

async function withServer<T>(
  app: express.Express,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(app)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  try {
    const addr = server.address() as AddressInfo
    return await fn(`http://127.0.0.1:${addr.port}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  }
}

async function requestJson(
  url: string,
  init?: {
    method?: string
    body?: string | Record<string, unknown>
    headers?: Record<string, string>
  }
) {
  const headers: Record<string, string> = { ...init?.headers }
  let bodyStr: string | undefined
  if (typeof init?.body === 'string') {
    bodyStr = init.body
    headers['content-type'] ??= 'application/json'
  } else if (init?.body !== undefined) {
    bodyStr = JSON.stringify(init.body)
    headers['content-type'] ??= 'application/json'
  }

  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers,
    body: bodyStr,
  })
  const text = await res.text()
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  return {
    status: res.status,
    body: json as {
      data: Record<string, unknown> | null
      error: { code: string; param?: string; message?: string } | null
    },
  }
}

describe('Phase 07a handoverChecklist service & D19 security', () => {
  it('constructs lazily and mounts routes without invoking getPrisma() eagerly when PROJECTS_DATABASE_URL is unset', () => {
    const previousUrl = process.env.PROJECTS_DATABASE_URL
    delete process.env.PROJECTS_DATABASE_URL
    try {
      const lazyService = createHandoverService()
      expect(typeof lazyService.getChecklist).toBe('function')
      expect(typeof lazyService.initializeChecklist).toBe('function')
      expect(typeof lazyService.createItem).toBe('function')
      expect(typeof lazyService.updateItem).toBe('function')
      expect(typeof lazyService.deleteItem).toBe('function')

      const helpers: CustomersRouterHelpers = {
        requireInternalKey: (_req, _res, next) => next(),
        authorizeProjectsScope: async () => ({ ok: true }),
        createRouter: () => express.Router({ mergeParams: true }),
        requireModules: () => (_req, _res, next) => next(),
      }
      const router = mountHandoverRoutes(helpers.createRouter(), helpers, lazyService)
      expect(router).toBeDefined()
    } finally {
      if (previousUrl !== undefined) {
        process.env.PROJECTS_DATABASE_URL = previousUrl
      }
    }
  })

  it('idempotently initializes standard non-credential checklist categories and returns summary + hash', async () => {
    const store = createFakePrisma()
    const service = createHandoverService({
      prisma: store.prisma,
      ...refFakes,
      now: () => 1_700_100_000,
    })

    const first = await service.initializeChecklist('org_1', 'eng_1')
    expect(first.error).toBeNull()
    expect(first.data?.object).toBe('projects.handover-checklist')
    expect(first.data?.engagementId).toBe('eng_1')
    expect(first.data?.items).toHaveLength(
      HANDOVER_STANDARD_SEED_CATEGORIES.length
    )
    expect(first.data?.items.map((item) => item.category).sort()).toEqual(
      [...HANDOVER_STANDARD_SEED_CATEGORIES].sort()
    )
    expect(
      first.data?.items.every(
        (item) =>
          item.id.startsWith('hcl_') &&
          item.required === true &&
          item.status === 'pending' &&
          item.category !== 'credentials'
      )
    ).toBe(true)
    expect(first.data?.summary).toEqual({
      total: 7,
      completed: 0,
      pending: 7,
      notApplicable: 0,
      requiredIncomplete: 7,
    })
    expect(first.data?.handoverHash).toBe(
      hashHandoverSubject({ engagementId: 'eng_1', items: store.items })
    )
    expect(first.data?.handoverApproval).toBeNull()

    // Second call is idempotent and does not duplicate rows
    const second = await service.initializeChecklist('org_1', 'eng_1', {})
    expect(second.error).toBeNull()
    expect(second.data?.items.map((item) => item.id)).toEqual(
      first.data?.items.map((item) => item.id)
    )
    expect(store.items).toHaveLength(7)

    // Cross-tenant & unknown org/engagement checks
    const wrongTenant = await service.initializeChecklist('org_1', 'eng_2')
    expect(wrongTenant.error?.httpStatus).toBe(404)
    expect(wrongTenant.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )

    const unknownOrg = await service.initializeChecklist('org_missing', 'eng_1')
    expect(unknownOrg.error?.httpStatus).toBe(404)
    expect(unknownOrg.error?.code).toBe('projects/tenant-not-found')
  })

  it('enforces D19 vault pointer and secret-shape constraints on create and merged patch', async () => {
    const store = createFakePrisma()
    let clock = 1_700_200_000
    const service = createHandoverService({
      prisma: store.prisma,
      ...refFakes,
      now: () => clock,
    })

    // Valid credential item with vault:// pointer
    const validCred = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'credentials',
        title: 'Production database root credentials',
        vaultPointer: 'vault://ops-prod/postgres/root_2026.json',
        notes: 'Rotated prior to handover',
      },
      { userId: 'usr_1' }
    )
    expect(validCred.error).toBeNull()
    expect(validCred.data?.id).toMatch(/^hcl_/)
    expect(validCred.data?.vaultPointer).toBe(
      'vault://ops-prod/postgres/root_2026.json'
    )

    // Valid non-credential item with documentation references
    const validDoc = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'documentation',
        title: 'Runbook and architecture notes',
        documentationUrl: 'https://docs.example.com/runbook',
        projectsDocId: 'doc_1',
        storageFileId: 'fil_1',
      },
      { userId: 'usr_1' }
    )
    expect(validDoc.error).toBeNull()
    expect(validDoc.data?.documentationUrl).toBe(
      'https://docs.example.com/runbook'
    )

    // Invalid credential cases -> 422 projects/customers-invalid-vault-pointer
    const d19Rejects: Array<{ label: string; body: Record<string, unknown> }> = [
      {
        label: 'credentials missing vaultPointer',
        body: { category: 'credentials', title: 'Missing pointer' },
      },
      {
        label: 'invalid vaultPointer scheme/format',
        body: {
          category: 'credentials',
          title: 'Bad pointer',
          vaultPointer: 'https://1password.com/item/123',
        },
      },
      {
        label: 'credentials with uppercase namespace in vaultPointer',
        body: {
          category: 'credentials',
          title: 'Uppercase namespace',
          vaultPointer: 'vault://Prod/db-pass',
        },
      },
      {
        label: 'credentials with storageFileId',
        body: {
          category: 'credentials',
          title: 'Has storageFileId',
          vaultPointer: 'vault://ops/db-pass',
          storageFileId: 'fil_secret',
        },
      },
      {
        label: 'credentials with projectsDocId',
        body: {
          category: 'credentials',
          title: 'Has projectsDocId',
          vaultPointer: 'vault://ops/db-pass',
          projectsDocId: 'doc_secret',
        },
      },
      {
        label: 'credentials with documentationUrl',
        body: {
          category: 'credentials',
          title: 'Has documentationUrl',
          vaultPointer: 'vault://ops/db-pass',
          documentationUrl: 'https://example.com/secrets',
        },
      },
      {
        label: 'non-credential with vaultPointer',
        body: {
          category: 'hosting',
          title: 'Vercel project',
          vaultPointer: 'vault://ops/vercel-token',
        },
      },
      {
        label: 'private key header in notes',
        body: {
          category: 'hosting',
          title: 'SSH deployment target',
          notes: '-----BEGIN RSA PRIVATE KEY-----\nMIIE...',
        },
      },
      {
        label: 'password= assignment in title',
        body: {
          category: 'dns',
          title: 'Registrar login password=supersecret',
        },
      },
      {
        label: 'token= assignment in notes',
        body: {
          category: 'analytics',
          title: 'GA4 setup',
          notes: 'API token = secret_abc_123',
        },
      },
      {
        label: 'token > 120 non-whitespace chars in notes',
        body: {
          category: 'backups',
          title: 'S3 backup bucket',
          notes: `Bearer ${'x'.repeat(121)}`,
        },
      },
    ]

    for (const testCase of d19Rejects) {
      const res = await service.createItem(
        'org_1',
        'eng_1',
        testCase.body,
        { userId: 'usr_1' }
      )
      expect(res.data, testCase.label).toBeNull()
      expect(res.error?.httpStatus, testCase.label).toBe(422)
      expect(res.error?.code, testCase.label).toBe(
        'projects/customers-invalid-vault-pointer'
      )
    }

    // Structural invalid URL rejected as 400 invalid-request
    const badUrl = await service.createItem('org_1', 'eng_1', {
      category: 'documentation',
      title: 'Bad URL',
      documentationUrl: 'ftp://example.com/runbook',
    })
    expect(badUrl.error?.httpStatus).toBe(400)
    expect(badUrl.error?.code).toBe('projects/invalid-request')

    // Merged PATCH validation: switching validDoc to credentials without clearing refs fails 422
    clock += 10
    const badCategorySwitch = await service.updateItem(
      'org_1',
      validDoc.data!.id,
      {
        category: 'credentials',
        vaultPointer: 'vault://ops-prod/runbook-key',
      },
      { userId: 'usr_1' }
    )
    expect(badCategorySwitch.error?.httpStatus).toBe(422)
    expect(badCategorySwitch.error?.code).toBe(
      'projects/customers-invalid-vault-pointer'
    )

    // Clearing vaultPointer on existing credential item fails 422
    const clearedPointer = await service.updateItem(
      'org_1',
      validCred.data!.id,
      { vaultPointer: null },
      { userId: 'usr_1' }
    )
    expect(clearedPointer.error?.httpStatus).toBe(422)
    expect(clearedPointer.error?.code).toBe(
      'projects/customers-invalid-vault-pointer'
    )

    // Secret pattern in PATCH notes fails 422
    const secretPatch = await service.updateItem(
      'org_1',
      validDoc.data!.id,
      { notes: 'token=ghp_super_secret_value' },
      { userId: 'usr_1' }
    )
    expect(secretPatch.error?.httpStatus).toBe(422)
    expect(secretPatch.error?.code).toBe(
      'projects/customers-invalid-vault-pointer'
    )

    // Valid switch to credentials when non-credential refs are nulled out succeeds
    const validSwitch = await service.updateItem(
      'org_1',
      validDoc.data!.id,
      {
        category: 'credentials',
        vaultPointer: 'vault://ops-prod/admin-secret',
        documentationUrl: null,
        projectsDocId: null,
        storageFileId: null,
      },
      { userId: 'usr_1' }
    )
    expect(validSwitch.error).toBeNull()
    expect(validSwitch.data?.category).toBe('credentials')
    expect(validSwitch.data?.vaultPointer).toBe('vault://ops-prod/admin-secret')
  })

  it('tracks completedByUserId/completedAt across status transitions and powers completion gates', async () => {
    const store = createFakePrisma()
    let clock = 1_700_300_000
    const service = createHandoverService({
      prisma: store.prisma,
      ...refFakes,
      now: () => clock,
    })

    const reqItem = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'repo_transfer',
        title: 'Transfer GitHub repository',
        required: true,
      },
      { userId: 'usr_creator' }
    )
    expect(reqItem.error).toBeNull()
    expect(reqItem.data?.status).toBe('pending')
    expect(reqItem.data?.completedByUserId).toBeNull()
    expect(reqItem.data?.completedAt).toBeNull()

    const optItem = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'analytics',
        title: 'Optional Tag Manager walkthrough',
        required: false,
      },
      { userId: 'usr_creator' }
    )
    expect(optItem.error).toBeNull()

    // Gate detects incomplete required item
    expect(
      await hasIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toBe(true)
    expect(
      await listIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toEqual([
      {
        id: reqItem.data!.id,
        category: 'repo_transfer',
        title: 'Transfer GitHub repository',
        status: 'pending',
      },
    ])
    // Different tenant has no incomplete items for eng_1
    expect(
      await hasIncompleteRequiredHandoverItems(store.prisma, 'ten_2', 'eng_1')
    ).toBe(false)

    // Move required item to completed -> stamps actor + timestamp
    clock = 1_700_300_100
    const completed = await service.updateItem(
      'org_1',
      reqItem.data!.id,
      { status: 'completed' },
      { userId: 'usr_completer' }
    )
    expect(completed.error).toBeNull()
    expect(completed.data?.completedByUserId).toBe('usr_completer')
    expect(completed.data?.completedAt).toBe(1_700_300_100)

    // Optional pending item does NOT block gate
    expect(
      await hasIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toBe(false)
    expect(
      await listIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toEqual([])

    // Editing notes/title while already completed preserves original completedByUserId/completedAt
    clock = 1_700_300_200
    const editedWhileCompleted = await service.updateItem(
      'org_1',
      reqItem.data!.id,
      { status: 'completed', notes: 'Confirmed admin rights' },
      { userId: 'usr_editor' }
    )
    expect(editedWhileCompleted.error).toBeNull()
    expect(editedWhileCompleted.data?.completedByUserId).toBe('usr_completer')
    expect(editedWhileCompleted.data?.completedAt).toBe(1_700_300_100)
    expect(editedWhileCompleted.data?.notes).toBe('Confirmed admin rights')

    // Reopening back to pending clears completedByUserId/completedAt and re-blocks gate
    clock = 1_700_300_300
    const reopened = await service.updateItem(
      'org_1',
      reqItem.data!.id,
      { status: 'pending', notes: '   ' },
      { userId: 'usr_reopener' }
    )
    expect(reopened.error).toBeNull()
    expect(reopened.data?.status).toBe('pending')
    expect(reopened.data?.notes).toBeNull()
    expect(reopened.data?.completedByUserId).toBeNull()
    expect(reopened.data?.completedAt).toBeNull()
    expect(
      await hasIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toBe(true)

    // Marking not_applicable unblocks gate and clears completion metadata
    clock = 1_700_300_400
    const na = await service.updateItem(
      'org_1',
      reqItem.data!.id,
      { status: 'not_applicable' },
      { userId: 'usr_reopener' }
    )
    expect(na.error).toBeNull()
    expect(na.data?.status).toBe('not_applicable')
    expect(na.data?.completedByUserId).toBeNull()
    expect(na.data?.completedAt).toBeNull()
    expect(
      await hasIncompleteRequiredHandoverItems(store.prisma, 'ten_1', 'eng_1')
    ).toBe(false)

    // Checklist GET returns summary counts and latest handoverApproval once created
    const approvalsService = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_300_500,
    })
    const approvalCreated = await approvalsService.createApproval(
      'org_1',
      { subjectType: 'handover', subjectId: 'eng_1', kind: 'client' },
      { userId: 'usr_creator' }
    )
    expect(approvalCreated.error).toBeNull()

    const checklist = await service.getChecklist('org_1', 'eng_1')
    expect(checklist.error).toBeNull()
    expect(checklist.data?.summary).toEqual({
      total: 2,
      completed: 0,
      pending: 1,
      notApplicable: 1,
      requiredIncomplete: 0,
    })
    expect(checklist.data?.handoverApproval?.id).toBe(approvalCreated.data?.id)
    expect(checklist.data?.handoverApproval?.subjectHash).toBe(
      checklist.data?.handoverHash
    )

    // Cross-tenant update/delete return 404 item-not-found
    const crossTenantUpdate = await service.updateItem(
      'org_2',
      reqItem.data!.id,
      { title: 'Tampered' }
    )
    expect(crossTenantUpdate.error?.httpStatus).toBe(404)
    expect(crossTenantUpdate.error?.code).toBe(
      'projects/customers-handover-item-not-found'
    )

    const crossTenantDelete = await service.deleteItem('org_2', reqItem.data!.id)
    expect(crossTenantDelete.error?.httpStatus).toBe(404)
    expect(crossTenantDelete.error?.code).toBe(
      'projects/customers-handover-item-not-found'
    )

    const deleted = await service.deleteItem('org_1', optItem.data!.id)
    expect(deleted.error).toBeNull()
    expect(deleted.data).toEqual({
      object: 'projects.handover-checklist-item',
      id: optItem.data!.id,
      deleted: true,
    })
  })

  it('stamps completion on create when status=completed, enforces >200-char vault path limits, and returns 409 on concurrent updates', async () => {
    const store = createFakePrisma()
    const service = createHandoverService({
      prisma: store.prisma,
      ...refFakes,
      now: () => 1_700_400_000,
    })

    const createdCompleted = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'credentials',
        title: 'Production Redis vault reference',
        status: 'completed',
        vaultPointer: 'vault://infra-prod/redis/primary',
      },
      { userId: 'usr_finisher' }
    )
    expect(createdCompleted.error).toBeNull()
    expect(createdCompleted.data?.status).toBe('completed')
    expect(createdCompleted.data?.completedByUserId).toBe('usr_finisher')
    expect(createdCompleted.data?.completedAt).toBe(1_700_400_000)

    const tooLongPath = await service.createItem(
      'org_1',
      'eng_1',
      {
        category: 'credentials',
        title: 'Overly long vault pointer',
        vaultPointer: `vault://infra-prod/${'a'.repeat(201)}`,
      },
      { userId: 'usr_finisher' }
    )
    expect(tooLongPath.data).toBeNull()
    expect(tooLongPath.error?.httpStatus).toBe(422)
    expect(tooLongPath.error?.code).toBe(
      'projects/customers-invalid-vault-pointer'
    )

    const itemId = createdCompleted.data!.id
    const baseFindFirst = store.prisma.handoverChecklistItem.findFirst
    let simulatedRace = false
    const racePrisma: NonNullable<HandoverServiceDeps['prisma']> = {
      ...store.prisma,
      handoverChecklistItem: {
        ...store.prisma.handoverChecklistItem,
        findFirst(args: Parameters<typeof baseFindFirst>[0]) {
          const promise = baseFindFirst(args)
          return Promise.resolve(promise).then((snapshot) => {
            if (!simulatedRace && snapshot) {
              simulatedRace = true
              const target = store.items.find((row) => row.id === itemId)
              if (target) {
                target.revision = target.revision + 1
              }
            }
            return snapshot
          })
        },
      },
    }

    const raceService = createHandoverService({
      prisma: racePrisma,
      now: () => 1_700_400_100,
    })
    const conflictRes = await raceService.updateItem(
      'org_1',
      itemId,
      { notes: 'Stale write after concurrent edit' },
      { userId: 'usr_other' }
    )
    expect(conflictRes.data).toBeNull()
    expect(conflictRes.error?.httpStatus).toBe(409)
    expect(conflictRes.error?.code).toBe('projects/customers-conflict')
  })
})

describe('Phase 07a handover HTTP routes & auth/module gates', () => {
  it('serves initialize, GET checklist, POST 201 item, PATCH item, and DELETE item over HTTP', async () => {
    const h = createHttpHarness({ sessionUserId: 'usr_alice' })
    const base = '/v1/organizations/org_1/x/customers'

    await withServer(h.app, async (url) => {
      // Initialize with empty body
      const initRes = await requestJson(
        `${url}${base}/engagements/eng_1/handover/initialize`,
        { method: 'POST' }
      )
      expect(initRes.status).toBe(200)
      expect(initRes.body.error).toBeNull()
      expect((initRes.body.data?.items as unknown[]).length).toBe(7)

      // Create credential item (returns 201 and tolerates matching engagementId in body)
      const createRes = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          body: {
            engagementId: 'eng_1',
            category: 'credentials',
            title: 'Production Stripe Webhook Secret',
            vaultPointer: 'vault://billing-prod/stripe/webhook-secret',
          },
        }
      )
      expect(createRes.status).toBe(201)
      expect(createRes.body.error).toBeNull()
      const createdId = createRes.body.data?.id as string
      expect(createdId).toMatch(/^hcl_/)

      // Mismatching engagementId in body returns 400
      const mismatchRes = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          body: {
            engagementId: 'eng_other',
            category: 'hosting',
            title: 'Mismatch test',
          },
        }
      )
      expect(mismatchRes.status).toBe(400)
      expect(mismatchRes.body.error?.code).toBe('projects/invalid-request')

      // PATCH completed captures actor userId from session
      h.setNow(1_700_100_250)
      const patchRes = await requestJson(
        `${url}${base}/handover/items/${createdId}`,
        {
          method: 'PATCH',
          body: { status: 'completed', notes: 'Verified in 1Password team vault' },
        }
      )
      expect(patchRes.status).toBe(200)
      expect(patchRes.body.data?.completedByUserId).toBe('usr_alice')
      expect(patchRes.body.data?.completedAt).toBe(1_700_100_250)

      // GET checklist reflects 8 items (7 seeded + 1 credential)
      const getRes = await requestJson(`${url}${base}/engagements/eng_1/handover`)
      expect(getRes.status).toBe(200)
      expect(getRes.body.data?.summary).toEqual({
        total: 8,
        completed: 1,
        pending: 7,
        notApplicable: 0,
        requiredIncomplete: 7,
      })

      // DELETE item removes it
      const delRes = await requestJson(
        `${url}${base}/handover/items/${createdId}`,
        { method: 'DELETE' }
      )
      expect(delRes.status).toBe(200)
      expect(delRes.body.data).toEqual({
        object: 'projects.handover-checklist-item',
        id: createdId,
        deleted: true,
      })

      // Malformed JSON body returns 400
      const badJson = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          body: '{invalid-json',
        }
      )
      expect(badJson.status).toBe(400)
      expect(badJson.body.error?.code).toBe('projects/invalid-request')
    })
  })

  it('enforces customers module gate, scope auth, operator-read read-only access, and actor header matching', async () => {
    const base = '/v1/organizations/org_1/x/customers'

    const gated = createHttpHarness({
      gate: () => (_req, res) => {
        res.status(403).json({
          data: null,
          error: { code: 'projects/module-disabled', message: 'Disabled' },
        })
      },
    })
    await withServer(gated.app, async (url) => {
      const checks: Array<[string, string]> = [
        ['GET', `${base}/engagements/eng_1/handover`],
        ['POST', `${base}/engagements/eng_1/handover/initialize`],
        ['POST', `${base}/engagements/eng_1/handover/items`],
        ['PATCH', `${base}/handover/items/hcl_1`],
        ['DELETE', `${base}/handover/items/hcl_1`],
      ]
      for (const [method, path] of checks) {
        const res = await requestJson(`${url}${path}`, { method })
        expect(res.status).toBe(403)
        expect(res.body.error?.code).toBe('projects/module-disabled')
      }
    })

    const unauth = createHttpHarness({
      authorizeScope: async () => ({ ok: false, reason: 'unauthorized' }),
    })
    await withServer(unauth.app, async (url) => {
      const res = await requestJson(`${url}${base}/engagements/eng_1/handover`)
      expect(res.status).toBe(401)
      expect(res.body.error?.code).toBe('projects/unauthorized')
    })

    const operatorRead = createHttpHarness({ role: 'operator-read' })
    await withServer(operatorRead.app, async (url) => {
      expect(
        (await requestJson(`${url}${base}/engagements/eng_1/handover`)).status
      ).toBe(200)

      for (const [method, path, body] of [
        ['POST', `${base}/engagements/eng_1/handover/initialize`, undefined],
        [
          'POST',
          `${base}/engagements/eng_1/handover/items`,
          { category: 'hosting', title: 'Forbidden write' },
        ],
        ['PATCH', `${base}/handover/items/hcl_1`, { status: 'completed' }],
        ['DELETE', `${base}/handover/items/hcl_1`, undefined],
      ] as const) {
        const res = await requestJson(`${url}${path}`, {
          method,
          body: body as Record<string, unknown> | undefined,
        })
        expect(res.status).toBe(403)
        expect(res.body.error?.code).toBe('projects/forbidden')
      }
    })

    // Actor header mismatch against authenticated session user returns 403
    const spoofed = createHttpHarness({ sessionUserId: 'usr_real' })
    await withServer(spoofed.app, async (url) => {
      const res = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          headers: { 'x-actor-user-id': 'usr_spoofed' },
          body: { category: 'hosting', title: 'Spoofed actor test' },
        }
      )
      expect(res.status).toBe(403)
      expect(res.body.error?.code).toBe('projects/forbidden')
    })

    // D19 rejections & 404 boundaries over HTTP
    const d19AndNotFound = createHttpHarness({ sessionUserId: 'usr_bob' })
    await withServer(d19AndNotFound.app, async (url) => {
      const missingEngRes = await requestJson(
        `${url}${base}/engagements/eng_missing/handover/initialize`,
        { method: 'POST' }
      )
      expect(missingEngRes.status).toBe(404)
      expect(missingEngRes.body.error?.code).toBe(
        'projects/customers-engagement-not-found'
      )

      const rawSecretRes = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          body: {
            category: 'hosting',
            title: 'Production hosting notes',
            notes: 'password=plaintext',
          },
        }
      )
      expect(rawSecretRes.status).toBe(422)
      expect(rawSecretRes.body.error?.code).toBe(
        'projects/customers-invalid-vault-pointer'
      )

      const missingVaultPointerRes = await requestJson(
        `${url}${base}/engagements/eng_1/handover/items`,
        {
          method: 'POST',
          body: {
            category: 'credentials',
            title: 'Database credentials without vault pointer',
          },
        }
      )
      expect(missingVaultPointerRes.status).toBe(422)
      expect(missingVaultPointerRes.body.error?.code).toBe(
        'projects/customers-invalid-vault-pointer'
      )

      const missingItemDeleteRes = await requestJson(
        `${url}${base}/handover/items/hcl_missing`,
        { method: 'DELETE' }
      )
      expect(missingItemDeleteRes.status).toBe(404)
      expect(missingItemDeleteRes.body.error?.code).toBe(
        'projects/customers-handover-item-not-found'
      )
    })
  })

  it('rejects storage files and docs pages of another tenant, and edits after approval or close', async () => {
    const store = createFakePrisma()
    const service = createHandoverService({ prisma: store.prisma, ...refFakes, now: () => 1_700_200_000 })
    const actor = { userId: 'usr_1' }
    const base = { category: 'documentation', title: 'Docs' }

    const foreignFile = await service.createItem('org_1', 'eng_1', { ...base, storageFileId: 'fil_foreign_1' }, actor)
    expect(foreignFile.error?.code).toBe('projects/invalid-request')
    expect(foreignFile.error?.param).toBe('storageFileId')
    const foreignDoc = await service.createItem('org_1', 'eng_1', { ...base, projectsDocId: 'doc_foreign_1' }, actor)
    expect(foreignDoc.error?.param).toBe('projectsDocId')

    const created = await service.createItem('org_1', 'eng_1', base, actor)
    expect(created.error).toBeNull()
    const itemId = created.data!.id
    const badUpdate = await service.updateItem('org_1', itemId, { storageFileId: 'fil_foreign_2' }, actor)
    expect(badUpdate.error?.code).toBe('projects/invalid-request')

    store.engagements[0]!.status = 'closed'
    const afterClose = await service.updateItem('org_1', itemId, { title: 'Changed' }, actor)
    expect(afterClose.error?.code).toBe('projects/customers-conflict')
    expect((await service.deleteItem('org_1', itemId)).error?.code).toBe('projects/customers-conflict')
    expect((await service.createItem('org_1', 'eng_1', base, actor)).error?.code).toBe('projects/customers-conflict')
  })

  it('returns customers-conflict for a same-second stale write', async () => {
    const store = createFakePrisma()
    const service = createHandoverService({ prisma: store.prisma, ...refFakes, now: () => 1_700_300_000 })
    const created = await service.createItem('org_1', 'eng_1', { category: 'dns', title: 'DNS' })
    const itemId = created.data!.id
    const baseFindFirst = store.prisma.handoverChecklistItem.findFirst
    let raced = false
    const racePrisma: NonNullable<HandoverServiceDeps['prisma']> = {
      ...store.prisma,
      handoverChecklistItem: {
        ...store.prisma.handoverChecklistItem,
        findFirst(args: Parameters<typeof baseFindFirst>[0]) {
          return Promise.resolve(baseFindFirst(args)).then((snapshot) => {
            if (!raced && snapshot) {
              raced = true
              // A concurrent writer changes the row within the same second: updatedAt is unchanged.
              const target = store.items.find((row) => row.id === itemId)!
              target.title = 'Concurrent'
              target.revision += 1
            }
            return snapshot
          })
        },
      },
    }
    const raceService = createHandoverService({ prisma: racePrisma, ...refFakes, now: () => 1_700_300_000 })
    const stale = await raceService.updateItem('org_1', itemId, { notes: 'stale' })
    expect(stale.error?.code).toBe('projects/customers-conflict')
    expect(stale.error?.httpStatus).toBe(409)
  })
})
