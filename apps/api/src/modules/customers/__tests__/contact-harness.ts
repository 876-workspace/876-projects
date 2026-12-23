import express from 'express'

import type { PrismaClient } from '../../../db/generated/prisma/client.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import type { CustomersBilling } from '../billing.js'
import { createCustomersPortalApiRouter } from '../contact-portal.routes.js'
import { createCustomersApiRouter } from '../extension.js'
import type { CustomersContactMailer } from '../contact-session.service.js'

export type Row = Record<string, unknown>

function cmp(a: unknown, b: unknown): number {
  const x = typeof a === 'bigint' ? Number(a) : (a as number)
  const y = typeof b === 'bigint' ? Number(b) : (b as number)
  return x < y ? -1 : x > y ? 1 : 0
}

export function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true
  return Object.entries(where).every(([key, cond]) => {
    if (cond === undefined) return true
    if (key === 'OR') return (cond as Row[]).some((item) => matches(row, item))
    if (key === 'AND')
      return (cond as Row[]).every((item) => matches(row, item))
    const value = row[key]
    if (
      cond !== null &&
      typeof cond === 'object' &&
      !Array.isArray(cond) &&
      typeof cond !== 'bigint'
    ) {
      const c = cond as Record<string, unknown>
      if ('in' in c) return (c.in as unknown[]).includes(value)
      if ('gt' in c)
        return value !== null && value !== undefined && cmp(value, c.gt) > 0
      if ('gte' in c)
        return value !== null && value !== undefined && cmp(value, c.gte) >= 0
      if ('lt' in c)
        return value !== null && value !== undefined && cmp(value, c.lt) < 0
      if ('not' in c) return value !== c.not
    }
    return value === cond
  })
}

export function table(rows: Row[], defaults: Row = {}) {
  const sorted = (items: Row[], orderBy?: Row | Row[]) => {
    const keys = ([] as Row[]).concat(orderBy ?? [])
    return [...items].sort((a, b) => {
      for (const entry of keys)
        for (const [key, dir] of Object.entries(entry)) {
          const order = cmp(a[key], b[key])
          if (order !== 0) return dir === 'desc' ? -order : order
        }
      return 0
    })
  }
  return {
    rows,
    findFirst: async ({ where }: { where?: Row } = {}) =>
      rows.find((row) => matches(row, where)) ?? null,
    findUnique: async ({ where }: { where: Row }) =>
      rows.find((row) => matches(row, where)) ?? null,
    findMany: async ({
      where,
      orderBy,
      take,
      skip,
    }: {
      where?: Row
      orderBy?: Row | Row[]
      take?: number
      skip?: number
    } = {}) =>
      sorted(
        rows.filter((row) => matches(row, where)),
        orderBy
      ).slice(skip ?? 0, take === undefined ? undefined : (skip ?? 0) + take),
    count: async ({ where }: { where?: Row } = {}) =>
      rows.filter((row) => matches(row, where)).length,
    create: async ({ data }: { data: Row }) => {
      const row = { ...defaults, ...data }
      rows.push(row)
      return row
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hits = rows.filter((row) => matches(row, where))
      for (const row of hits) Object.assign(row, data)
      return { count: hits.length }
    },
  }
}

export const T1 = 'ten_1'
export const T2 = 'ten_2'

export type Harness = ReturnType<typeof createHarness>

export function createHarness() {
  const state = {
    tenants: [
      { id: T1, organizationId: 'org_1' },
      { id: T2, organizationId: 'org_2' },
    ] as Row[],
    engagements: [
      {
        id: 'eng_1',
        tenantId: T1,
        number: 1,
        billingCustomerId: 'cus_1',
        billingProjectId: null,
        name: 'Website',
        type: 'build',
        status: 'active',
        ownerUserId: 'user_owner',
        primaryContactId: null,
        startsAt: 100n,
        targetEndAt: 200n,
        completedAt: null,
        warrantyEndsAt: null,
        coverageNotes: 'INTERNAL COVERAGE',
        createdAt: 1n,
        updatedAt: 1n,
      },
      {
        id: 'eng_2',
        tenantId: T1,
        number: 2,
        billingCustomerId: 'cus_2',
        billingProjectId: null,
        name: 'Other client',
        type: 'build',
        status: 'active',
        ownerUserId: 'user_owner',
        primaryContactId: null,
        startsAt: null,
        targetEndAt: null,
        completedAt: null,
        warrantyEndsAt: null,
        coverageNotes: null,
        createdAt: 1n,
        updatedAt: 1n,
      },
    ] as Row[],
    engagementProjects: [
      {
        tenantId: T1,
        engagementId: 'eng_1',
        projectId: 'prj_1',
        role: 'primary',
        createdAt: 1n,
      },
    ] as Row[],
    customerProjectLinks: [] as Row[],
    contactAccess: [] as Row[],
    contactLoginTokens: [] as Row[],
    contactSessions: [] as Row[],
    scopeBaselines: [
      {
        id: 'sbl_1',
        tenantId: T1,
        engagementId: 'eng_1',
        sequence: 1,
        contentHash: 'h1',
        approvalId: null,
        createdAt: 5n,
        snapshot: {
          requirements: [
            {
              issueId: 'iss_internal',
              title: 'Login page',
              acceptance: ['Works'],
            },
          ],
          deliverables: [{ id: 'dlv_1', name: 'Site' }],
          exclusions: ['Hosting'],
          assumptions: ['Content supplied'],
          priceReference: { quoteId: 'quo_secret' },
        },
      },
    ] as Row[],
    changeOrders: [
      {
        id: 'cho_sent',
        tenantId: T1,
        number: 1,
        engagementId: 'eng_1',
        fromBaselineId: 'sbl_1',
        toBaselineId: null,
        title: 'Add blog',
        status: 'sent',
        quoteId: null,
        createdAt: 6n,
        updatedAt: 6n,
        impact: {
          scopeChanges: [
            { kind: 'add', title: 'Blog', acceptance: ['Posts render'] },
          ],
          scheduleImpact: '2 weeks',
          effortEstimate: { low: 10, high: 20, unit: 'hours' },
          risks: ['Content'],
          dependenciesOnClient: ['Copy'],
          openQuestions: ['INTERNAL QUESTION'],
        },
      },
      {
        id: 'cho_priced',
        tenantId: T1,
        number: 2,
        engagementId: 'eng_1',
        fromBaselineId: 'sbl_1',
        toBaselineId: null,
        title: 'Add shop',
        status: 'sent',
        quoteId: 'quo_1',
        createdAt: 7n,
        updatedAt: 7n,
        impact: {
          scopeChanges: [],
          scheduleImpact: '1 month',
          effortEstimate: null,
          risks: [],
          dependenciesOnClient: [],
          openQuestions: [],
        },
      },
      {
        id: 'cho_draft',
        tenantId: T1,
        number: 3,
        engagementId: 'eng_1',
        fromBaselineId: 'sbl_1',
        toBaselineId: null,
        title: 'DRAFT SECRET',
        status: 'draft',
        quoteId: null,
        createdAt: 8n,
        updatedAt: 8n,
        impact: {
          scopeChanges: [],
          scheduleImpact: 'unknown',
          effortEstimate: null,
          risks: [],
          dependenciesOnClient: [],
          openQuestions: [],
        },
      },
    ] as Row[],
    changeOrderIssues: [] as Row[],
    approvals: [] as Row[],
    deliverables: [
      {
        id: 'dlv_1',
        tenantId: T1,
        engagementId: 'eng_1',
        projectId: 'prj_1',
        goalId: null,
        releaseId: null,
        name: 'Site',
        description: 'The site',
        targetAt: null,
        previewUrl: 'https://preview.example',
        status: 'ready_for_review',
        acceptanceApprovalId: null,
        createdAt: 1n,
        updatedAt: 1n,
      },
    ] as Row[],
    clientRequests: [
      {
        id: 'crq_other',
        tenantId: T1,
        number: 9,
        billingCustomerId: 'cus_1',
        subject: 'Not mine',
        body: 'x',
        requesterContactId: 'con_other',
        engagementId: 'eng_1',
        classification: 'inquiry',
        disposition: 'pending',
        aiAssessment: { secret: true },
        decidedByUserId: null,
        createdAt: 1n,
        updatedAt: 1n,
      },
    ] as Row[],
    documentEntries: [
      {
        id: 'dre_client',
        tenantId: T1,
        subjectType: 'engagement',
        subjectId: 'eng_1',
        docType: 'brief',
        title: 'Project brief',
        storageFileId: 'file_secret',
        projectsDocId: null,
        vaultPointer: 'vault://x',
        status: 'final',
        audience: 'client',
        required: false,
        createdAt: 1n,
        updatedAt: 2n,
      },
      {
        id: 'dre_internal',
        tenantId: T1,
        subjectType: 'engagement',
        subjectId: 'eng_1',
        docType: 'notes',
        title: 'Internal notes',
        storageFileId: null,
        projectsDocId: null,
        vaultPointer: null,
        status: 'draft',
        audience: 'internal',
        required: false,
        createdAt: 1n,
        updatedAt: 2n,
      },
      {
        id: 'dre_other',
        tenantId: T1,
        subjectType: 'engagement',
        subjectId: 'eng_2',
        docType: 'brief',
        title: 'Other client brief',
        storageFileId: null,
        projectsDocId: null,
        vaultPointer: null,
        status: 'final',
        audience: 'client',
        required: false,
        createdAt: 1n,
        updatedAt: 2n,
      },
    ] as Row[],
    agreements: [] as Row[],
    issues: [] as Row[],
  }
  const tables = {
    tenant: table(state.tenants),
    project: table([]),
    engagement: table(state.engagements),
    engagementProject: table(state.engagementProjects),
    customerProjectLink: table(state.customerProjectLinks),
    contactAccess: table(state.contactAccess),
    contactLoginToken: table(state.contactLoginTokens, { usedAt: null }),
    contactSession: table(state.contactSessions, { revokedAt: null }),
    scopeBaseline: table(state.scopeBaselines),
    changeOrder: table(state.changeOrders),
    changeOrderIssue: table(state.changeOrderIssues),
    approval: table(state.approvals),
    deliverable: table(state.deliverables),
    clientRequest: {
      ...table(state.clientRequests),
      create: async ({ data }: { data: Row }) => {
        const row = {
          aiAssessment: null,
          decidedByUserId: null,
          decidedAt: null,
          ...data,
        }
        state.clientRequests.push(row)
        return row
      },
      aggregate: async () => ({
        _max: { number: state.clientRequests.length + 10 },
      }),
    },
    documentRegisterEntry: table(state.documentEntries),
    agreement: table(state.agreements),
    issue: table(state.issues),
  }
  // Transactions run one at a time, standing in for the advisory lock the service takes.
  let transactionChain: Promise<unknown> = Promise.resolve()
  const db = {
    ...tables,
    $executeRaw: async () => 0,
    $transaction: (fn: (tx: unknown) => unknown) => {
      const run = transactionChain.then(() => fn(db))
      transactionChain = run.catch(() => undefined)
      return run
    },
  } as unknown as PrismaClient

  const invoices: Row[] = [
    {
      id: 'inv_1',
      customerId: 'cus_1',
      number: 'INV-1',
      status: 'SENT',
      currency: 'USD',
      subject: 'Phase 1',
      issueAt: 1,
      dueAt: 2,
      paidAt: null,
      totalAmount: '100.00',
      amountDue: '100.00',
      amountPaid: '0.00',
    },
    {
      id: 'inv_draft',
      customerId: 'cus_1',
      number: 'INV-2',
      status: 'DRAFT',
      currency: 'USD',
      subject: null,
      issueAt: null,
      dueAt: null,
      paidAt: null,
      totalAmount: '5.00',
      amountDue: '5.00',
      amountPaid: '0.00',
    },
    {
      id: 'inv_pending',
      customerId: 'cus_1',
      number: 'INV-4',
      status: 'PENDING_APPROVAL',
      currency: 'USD',
      subject: null,
      issueAt: 1,
      dueAt: 2,
      paidAt: null,
      totalAmount: '7.00',
      amountDue: '7.00',
      amountPaid: '0.00',
    },
    {
      id: 'inv_other',
      customerId: 'cus_2',
      number: 'INV-3',
      status: 'SENT',
      currency: 'USD',
      subject: 'Other',
      issueAt: 1,
      dueAt: 2,
      paidAt: null,
      totalAmount: '9.00',
      amountDue: '9.00',
      amountPaid: '0.00',
    },
  ]
  const contacts: Record<string, Row[]> = {
    cus_1: [
      {
        id: 'con_admin',
        userId: null,
        salutation: null,
        firstName: 'Ada',
        lastName: 'Admin',
        email: 'ada@client.example',
        workPhone: null,
        mobilePhone: null,
        isPrimary: true,
      },
      {
        id: 'con_req',
        userId: null,
        salutation: null,
        firstName: 'Rae',
        lastName: 'Requester',
        email: 'rae@client.example',
        workPhone: null,
        mobilePhone: null,
        isPrimary: false,
      },
      {
        id: 'con_fin',
        userId: null,
        salutation: null,
        firstName: 'Fin',
        lastName: 'Ance',
        email: 'fin@client.example',
        workPhone: null,
        mobilePhone: null,
        isPrimary: false,
      },
    ],
    cus_2: [
      {
        id: 'con_other',
        userId: null,
        salutation: null,
        firstName: 'Olly',
        lastName: 'Other',
        email: 'olly@other.example',
        workPhone: null,
        mobilePhone: null,
        isPrimary: true,
      },
    ],
  }
  const billing: CustomersBilling = {
    createClient: () => ({
      customers: {
        list: async () => ({
          data: {
            object: 'list',
            data: [],
            has_more: false,
            total_count: 0,
            url: '',
          },
          error: null,
        }),
        retrieve: async (_org: string, id: string) =>
          contacts[id]
            ? {
                data: {
                  id,
                  customerType: 'company',
                  organizationId: null,
                  userId: null,
                  externalReference: null,
                  name: id,
                  organizationName: null,
                  email: null,
                  phone: null,
                  status: 'ACTIVE',
                  primaryContact: null,
                },
                error: null,
              }
            : {
                data: null,
                error: { code: 'resource_missing', message: 'missing' },
              },
        contacts: {
          list: async (_org: string, id: string) => ({
            data: { data: (contacts[id] ?? []) as never },
            error: null,
          }),
        },
      },
      invoices: {
        list: async () => ({ data: { data: invoices as never }, error: null }),
      },
    }),
  }

  const sent: Array<{ email: string; token: string; contactId: string }> = []
  const mailer: CustomersContactMailer & { fail: boolean } = {
    fail: false,
    async sendLoginLink(input) {
      if (mailer.fail) return { ok: false }
      sent.push({
        email: input.email,
        token: input.token,
        contactId: input.contactId,
      })
      return { ok: true }
    },
  }

  const helpers: CustomersRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope: async (req) =>
      req.header('x-service') === 'ok'
        ? { ok: true as const }
        : { ok: false as const, reason: 'unauthorized' },
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules: () => (_req, _res, next) => next(),
  }

  const deps = { billing, prisma: db, mailer }
  const app = express()
  app.use((req, res, next) => {
    // Internal management routes run as a signed-in operator.
    if (req.header('x-internal-user'))
      res.locals.session = {
        userId: req.header('x-internal-user'),
        organizationId: 'org_1',
        organizationRole: 'admin',
        memberType: 'member',
        permissions: ['projects.view', 'projects.edit'],
      }
    if (req.header('x-agent') === '1')
      res.locals.projectsAuth = { role: 'worker' }
    next()
  })
  app.use(
    '/internal/:organizationId',
    createCustomersApiRouter(deps).create(helpers)
  )
  app.use(
    '/portal/:organizationId',
    createCustomersPortalApiRouter(deps).create(helpers)
  )

  return { app, db, state, billing, mailer, sent, deps, helpers }
}

export async function withServer<T>(
  harness: Harness,
  fn: (
    call: (
      path: string,
      init?: {
        method?: string
        body?: unknown
        headers?: Record<string, string>
      }
    ) => Promise<{
      status: number
      body: { data: any; error: { code: string } | null }
      raw: string
    }>
  ) => Promise<T>
): Promise<T> {
  const server = harness.app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port bound')
  const call = async (
    path: string,
    init: {
      method?: string
      body?: unknown
      headers?: Record<string, string>
    } = {}
  ) => {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', ...init.headers },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    })
    const raw = await response.text()
    if (!response.headers.get('content-type')?.includes('application/json'))
      throw new Error(`Unexpected response (${response.status}): ${raw}`)
    return { status: response.status, body: JSON.parse(raw), raw }
  }
  try {
    return await fn(call)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
}
