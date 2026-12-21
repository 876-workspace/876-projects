import express from 'express'
import { describe, expect, it, vi } from 'vitest'

import type {
  Approval,
  ChangeOrder,
  ChangeOrderIssue,
  ClientRequest,
  Engagement,
  ScopeBaseline,
} from '../../../db/generated/prisma/client.js'
import { isProjectsError } from '../kernel/errors.js'
import { hashScopeBaselineSubject } from '../kernel/hash.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import { toDbUnixSeconds } from '../kernel/timestamps.js'
import {
  getLatestApprovedBaseline,
  hasApprovedScopeBaseline,
  type BaselinesIssueCheckPrisma,
} from '../baselines.repository.js'
import { createBaselinesRouter } from '../baselines.routes.js'
import { serializeChangeOrder } from '../baselines.serializers.js'
import {
  assertIssuesAuthorizedForDelegation,
  checkIssuesDelegationAuthorization,
  createBaselinesService,
  type BaselinesServicePrisma,
} from '../baselines.service.js'
import type {
  CustomersBilling,
  CustomersBillingQuote,
  CustomersBillingQuoteCreateParams,
} from '../billing.js'

class FakeUniqueError extends Error {
  code = 'P2002'
  meta: { target: string[] }
  constructor(message: string, target: string[]) {
    super(message)
    this.meta = { target }
  }
}

type FakeIssueRow = {
  id: string
  tenantId: string
  projectId: string
  number: number
  identifier: string
  title: string
  description: string | null
  summary: string | null
  status: string
  typeKey: string
  workItemTypeId: string | null
  archivedAt: bigint | null
  deletedAt: bigint | null
}

type FakeCriterionRow = {
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
  createdAt: bigint
}

type FakeDbState = {
  tenants: Array<{ id: string; organizationId: string }>
  projects: Array<{
    id: string
    tenantId: string
    name: string
    key: string
    archivedAt: bigint | null
  }>
  engagements: Engagement[]
  issues: FakeIssueRow[]
  criteria: FakeCriterionRow[]
  scopeBaselines: ScopeBaseline[]
  changeOrders: ChangeOrder[]
  changeOrderIssues: ChangeOrderIssue[]
  clientRequests: ClientRequest[]
  approvals: Approval[]
}

function matchesScalarOrIn(value: unknown, condition: unknown): boolean {
  if (condition === undefined) return true
  if (
    typeof condition === 'object' &&
    condition !== null &&
    !Array.isArray(condition)
  ) {
    const cond = condition as Record<string, unknown>
    if ('in' in cond && Array.isArray(cond.in)) {
      return cond.in.includes(value)
    }
    if ('notIn' in cond && Array.isArray(cond.notIn)) {
      return !cond.notIn.includes(value)
    }
    if ('not' in cond) {
      return value !== cond.not
    }
    if ('gte' in cond && typeof cond.gte === 'number' && typeof value === 'number') {
      return value >= cond.gte
    }
  }
  return value === condition
}

function matchesWhere(
  row: Record<string, unknown>,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  for (const [key, expected] of Object.entries(where)) {
    if (expected === undefined) continue
    if (!matchesScalarOrIn(row[key], expected)) return false
  }
  return true
}

function compareValues(a: unknown, b: unknown, dir: 'asc' | 'desc'): number {
  const sign = dir === 'desc' ? -1 : 1
  if (a instanceof Date && b instanceof Date) {
    return (a.getTime() - b.getTime()) * sign
  }
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    return a < b ? -1 * sign : a > b ? 1 * sign : 0
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * sign
  }
  const sa = String(a ?? '')
  const sb = String(b ?? '')
  return sa < sb ? -1 * sign : sa > sb ? 1 * sign : 0
}

function sortRows<T extends Record<string, unknown>>(
  rows: T[],
  orderBy: Array<Record<string, 'asc' | 'desc'>> | Record<string, 'asc' | 'desc'> | undefined
): T[] {
  if (!orderBy) return rows
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy]
  return [...rows].sort((left, right) => {
    for (const spec of specs) {
      for (const [field, dir] of Object.entries(spec)) {
        const cmp = compareValues(left[field], right[field], dir)
        if (cmp !== 0) return cmp
      }
    }
    return 0
  })
}

function createFakeBaselinesPrisma(initial?: Partial<FakeDbState>) {
  const state: FakeDbState = {
    tenants: [...(initial?.tenants ?? [])],
    projects: [...(initial?.projects ?? [])],
    engagements: [...(initial?.engagements ?? [])],
    issues: [...(initial?.issues ?? [])],
    criteria: [...(initial?.criteria ?? [])],
    scopeBaselines: [...(initial?.scopeBaselines ?? [])],
    changeOrders: [...(initial?.changeOrders ?? [])],
    changeOrderIssues: [...(initial?.changeOrderIssues ?? [])],
    clientRequests: [...(initial?.clientRequests ?? [])],
    approvals: [...(initial?.approvals ?? [])],
  }

  const fake = {
    tenant: {
      findUnique: async (args: { where: { organizationId?: string; id?: string } }) =>
        state.tenants.find((row) =>
          args.where.organizationId !== undefined
            ? row.organizationId === args.where.organizationId
            : row.id === args.where.id
        ) ?? null,
    },
    project: {
      findFirst: async (args: { where?: Record<string, unknown> }) =>
        state.projects.find((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args.where)
        ) ?? null,
      findMany: async (args?: { where?: Record<string, unknown> }) =>
        state.projects.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ),
    },
    engagement: {
      findFirst: async (args: { where?: Record<string, unknown>; include?: unknown }) => {
        const row =
          state.engagements.find((item) =>
            matchesWhere(item as unknown as Record<string, unknown>, args.where)
          ) ?? null
        if (!row) return null
        return { ...row, projects: [] }
      },
    },
    issue: {
      findFirst: async (args: { where?: Record<string, unknown> }) =>
        state.issues.find((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args.where)
        ) ?? null,
      findMany: async (args?: { where?: Record<string, unknown> }) =>
        state.issues.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ),
    },
    issueAcceptanceCriterion: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.criteria.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        return sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as FakeCriterionRow[]
      },
    },
    scopeBaseline: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) => {
        const filtered = state.scopeBaselines.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        const sorted = sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ScopeBaseline[]
        const offset = args?.skip ?? 0
        const limit = args?.take ?? sorted.length
        return sorted.slice(offset, offset + limit)
      },
      count: async (args?: { where?: Record<string, unknown> }) =>
        state.scopeBaselines.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ).length,
      findFirst: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.scopeBaselines.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        const sorted = sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ScopeBaseline[]
        return sorted[0] ?? null
      },
      create: async (args: { data: ScopeBaseline }) => {
        const dup = state.scopeBaselines.find(
          (row) =>
            row.tenantId === args.data.tenantId &&
            row.engagementId === args.data.engagementId &&
            row.sequence === args.data.sequence
        )
        if (dup) {
          throw new FakeUniqueError('Duplicate sequence', ['tenantId', 'engagementId', 'sequence'])
        }
        const created: ScopeBaseline = { ...args.data }
        state.scopeBaselines.push(created)
        return created
      },
      update: async (args: {
        where: { tenantId_id: { tenantId: string; id: string } }
        data: Partial<ScopeBaseline>
      }) => {
        const idx = state.scopeBaselines.findIndex(
          (row) =>
            row.tenantId === args.where.tenantId_id.tenantId &&
            row.id === args.where.tenantId_id.id
        )
        if (idx === -1) throw new Error('ScopeBaseline not found')
        const updated: ScopeBaseline = {
          ...state.scopeBaselines[idx],
          ...args.data,
        }
        state.scopeBaselines[idx] = updated
        return updated
      },
    },
    changeOrder: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) => {
        const filtered = state.changeOrders.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        const sorted = sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ChangeOrder[]
        const offset = args?.skip ?? 0
        const limit = args?.take ?? sorted.length
        return sorted.slice(offset, offset + limit)
      },
      count: async (args?: { where?: Record<string, unknown> }) =>
        state.changeOrders.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ).length,
      findFirst: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.changeOrders.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        const sorted = sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ChangeOrder[]
        return sorted[0] ?? null
      },
      create: async (args: { data: ChangeOrder }) => {
        const dup = state.changeOrders.find(
          (row) =>
            row.tenantId === args.data.tenantId && row.number === args.data.number
        )
        if (dup) {
          throw new FakeUniqueError('Duplicate number', ['tenantId', 'number'])
        }
        const created: ChangeOrder = { ...args.data }
        state.changeOrders.push(created)
        return created
      },
      update: async (args: {
        where: { tenantId_id: { tenantId: string; id: string } }
        data: Partial<ChangeOrder>
      }) => {
        const idx = state.changeOrders.findIndex(
          (row) =>
            row.tenantId === args.where.tenantId_id.tenantId &&
            row.id === args.where.tenantId_id.id
        )
        if (idx === -1) throw new Error('ChangeOrder not found')
        const updated: ChangeOrder = {
          ...state.changeOrders[idx],
          ...args.data,
        }
        state.changeOrders[idx] = updated
        return updated
      },
    },
    changeOrderIssue: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.changeOrderIssues.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        return sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ChangeOrderIssue[]
      },
      create: async (args: { data: ChangeOrderIssue }) => {
        const dup = state.changeOrderIssues.find(
          (row) =>
            row.changeOrderId === args.data.changeOrderId &&
            row.issueId === args.data.issueId
        )
        if (dup) {
          throw new FakeUniqueError('Duplicate link', ['changeOrderId', 'issueId'])
        }
        const created: ChangeOrderIssue = { ...args.data }
        state.changeOrderIssues.push(created)
        return created
      },
      deleteMany: async (args?: { where?: Record<string, unknown> }) => {
        const before = state.changeOrderIssues.length
        state.changeOrderIssues = state.changeOrderIssues.filter(
          (row) => !matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        return { count: before - state.changeOrderIssues.length }
      },
    },
    clientRequest: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.clientRequests.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        return sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as ClientRequest[]
      },
      update: async (args: {
        where: { tenantId_id: { tenantId: string; id: string } }
        data: Partial<ClientRequest>
      }) => {
        const idx = state.clientRequests.findIndex(
          (row) =>
            row.tenantId === args.where.tenantId_id.tenantId &&
            row.id === args.where.tenantId_id.id
        )
        if (idx === -1) throw new Error('ClientRequest not found')
        const updated: ClientRequest = {
          ...state.clientRequests[idx],
          ...args.data,
        }
        state.clientRequests[idx] = updated
        return updated
      },
    },
    approval: {
      findMany: async (args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) => {
        const filtered = state.approvals.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        )
        return sortRows(
          filtered as unknown as Array<Record<string, unknown>>,
          args?.orderBy
        ) as unknown as Approval[]
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      return fn(fake)
    },
  }

  return {
    prisma: fake as unknown as BaselinesServicePrisma,
    state,
  }
}

function createFakeQuoteBilling(options?: { omitQuotes?: boolean }) {
  const quotes = new Map<string, CustomersBillingQuote>()
  const createdCalls: Array<{
    organizationId: string
    params: CustomersBillingQuoteCreateParams
    idempotencyKey: string
  }> = []
  let seq = 0

  const billing: CustomersBilling = {
    createClient() {
      return {
        customers: {
          list: async () => ({
            data: { object: 'list', data: [], has_more: false, total_count: 0, url: '/v1/customers' },
            error: null,
          }),
          retrieve: async (orgId, customerId) => ({
            data: {
              object: 'customer',
              id: customerId,
              customerType: 'organization',
              organizationId: orgId,
              userId: null,
              externalReference: null,
              name: 'Acme',
              organizationName: 'Acme Corp',
              email: 'billing@acme.example',
              phone: null,
              status: 'ACTIVE',
            },
            error: null,
          }),
        },
        ...(options?.omitQuotes
          ? {}
          : {
              quotes: {
                list: async (_orgId, params) => {
                  const list = [...quotes.values()].filter((q) =>
                    params?.billingProjectId
                      ? q.billingProjectId === params.billingProjectId
                      : true
                  )
                  return {
                    data: {
                      object: 'list',
                      data: list,
                      has_more: false,
                      total_count: list.length,
                      url: '/v1/quotes',
                    },
                    error: null,
                  }
                },
                retrieve: async (_orgId, quoteId) => {
                  const found = quotes.get(quoteId)
                  if (!found) {
                    return {
                      data: null,
                      error: { code: 'billing/quote-not-found', message: 'Not found' },
                    }
                  }
                  return { data: found, error: null }
                },
                create: async (organizationId, params, createOptions) => {
                  seq += 1
                  createdCalls.push({
                    organizationId,
                    params,
                    idempotencyKey: createOptions.idempotencyKey,
                  })
                  const created: CustomersBillingQuote = {
                    object: 'quote',
                    id: `qt_${seq}`,
                    customerId: params.customerId,
                    billingProjectId: params.billingProjectId ?? null,
                    status: 'DRAFT',
                    lines: params.lines,
                  }
                  quotes.set(created.id, created)
                  return { data: created, error: null }
                },
                send: async (_orgId, quoteId) => {
                  const existing = quotes.get(quoteId)
                  if (!existing) {
                    return {
                      data: null,
                      error: { code: 'billing/quote-not-found', message: 'Not found' },
                    }
                  }
                  const sent = { ...existing, status: 'SENT' }
                  quotes.set(quoteId, sent)
                  return { data: sent, error: null }
                },
              },
            }),
      }
    },
  }

  return { billing, quotes, createdCalls }
}

function makeEngagement(overrides?: Partial<Engagement>): Engagement {
  const now = toDbUnixSeconds(1_700_000_000)
  return {
    id: 'eng_1',
    tenantId: 'ten_a',
    number: 1,
    billingCustomerId: 'cus_acme',
    billingProjectId: 'bprj_1',
    name: 'Acme Portal Delivery',
    type: 'build',
    status: 'agreed',
    ownerUserId: 'usr_owner',
    primaryContactId: null,
    startsAt: null,
    targetEndAt: null,
    completedAt: null,
    warrantyEndsAt: null,
    coverageNotes: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function makeIssue(overrides?: Partial<FakeIssueRow>): FakeIssueRow {
  return {
    id: 'iss_1',
    tenantId: 'ten_a',
    projectId: 'prj_a1',
    number: 1,
    identifier: 'PORTAL-1',
    title: 'Build client portal sign-in',
    description: null,
    summary: null,
    status: 'todo',
    typeKey: 'requirement',
    workItemTypeId: 'wit_req',
    archivedAt: null,
    deletedAt: null,
    ...overrides,
  }
}

function makeClientRequest(overrides?: Partial<ClientRequest>): ClientRequest {
  const now = toDbUnixSeconds(1_700_000_000)
  return {
    id: 'crq_1',
    tenantId: 'ten_a',
    number: 1,
    billingCustomerId: 'cus_acme',
    crmRequestId: null,
    subject: 'Add SSO login support',
    body: 'Please add Okta SAML login.',
    requesterContactId: null,
    engagementId: 'eng_1',
    projectId: 'prj_a1',
    classification: 'change',
    disposition: 'pending',
    duplicateOfId: null,
    changeOrderId: null,
    aiAssessment: null,
    decidedByUserId: null,
    decidedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

async function request(
  app: express.Express,
  method: string,
  path: string,
  body?: unknown
) {
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port bound')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers:
        body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await response.text()
    const trimmed = text.trimStart()
    return {
      status: response.status,
      body:
        trimmed.startsWith('{') || trimmed.startsWith('[')
          ? (JSON.parse(trimmed) as Record<string, unknown>)
          : { rawText: text },
    }
  } finally {
    server.close()
  }
}

function createSeededFixture(options?: {
  omitQuotes?: boolean
  engagementOverrides?: Partial<Engagement>
  gate?: (...modules: string[]) => express.RequestHandler
  authorizeScope?: CustomersRouterHelpers['authorizeProjectsScope']
}) {
  const { prisma, state } = createFakeBaselinesPrisma({
    tenants: [
      { id: 'ten_a', organizationId: 'org_a' },
      { id: 'ten_b', organizationId: 'org_b' },
    ],
    projects: [
      { id: 'prj_a1', tenantId: 'ten_a', name: 'Portal', key: 'PORTAL', archivedAt: null },
    ],
    engagements: [
      makeEngagement(options?.engagementOverrides),
      makeEngagement({
        id: 'eng_2',
        number: 2,
        name: 'Second Engagement',
        billingProjectId: 'bprj_2',
      }),
      makeEngagement({
        id: 'eng_other',
        tenantId: 'ten_b',
        number: 1,
        billingProjectId: 'bprj_other',
      }),
    ],
    issues: [
      makeIssue({ id: 'iss_1', number: 1, identifier: 'PORTAL-1', title: 'Initial requirement' }),
      makeIssue({ id: 'iss_2', number: 2, identifier: 'PORTAL-2', title: 'SSO SAML login' }),
      makeIssue({ id: 'iss_3', number: 3, identifier: 'PORTAL-3', title: 'Audit export' }),
      makeIssue({
        id: 'iss_other_tenant',
        tenantId: 'ten_b',
        projectId: 'prj_b1',
        number: 1,
        identifier: 'B-1',
        title: 'Tenant B secret issue',
      }),
    ],
    criteria: [
      {
        id: 'iac_2',
        tenantId: 'ten_a',
        issueId: 'iss_1',
        description: 'Redirect back to dashboard after sign-in',
        position: 2,
        status: 'pending',
        createdAt: toDbUnixSeconds(1_700_000_002),
      },
      {
        id: 'iac_1',
        tenantId: 'ten_a',
        issueId: 'iss_1',
        description: 'Supports email magic link',
        position: 1,
        status: 'pending',
        createdAt: toDbUnixSeconds(1_700_000_001),
      },
      {
        id: 'iac_3',
        tenantId: 'ten_a',
        issueId: 'iss_2',
        description: 'Accepts IdP metadata XML',
        position: 1,
        status: 'pending',
        createdAt: toDbUnixSeconds(1_700_000_003),
      },
    ],
    clientRequests: [makeClientRequest({ id: 'crq_1' })],
  })

  const billingFixture = createFakeQuoteBilling({
    omitQuotes: options?.omitQuotes,
  })
  billingFixture.quotes.set('qt_existing', {
    object: 'quote',
    id: 'qt_existing',
    customerId: 'cus_acme',
    billingProjectId: 'bprj_1',
    status: 'ACCEPTED',
  })
  billingFixture.quotes.set('qt_wrong_customer', {
    object: 'quote',
    id: 'qt_wrong_customer',
    customerId: 'cus_other',
    billingProjectId: 'bprj_1',
    status: 'ACCEPTED',
  })

  const service = createBaselinesService({
    billing: billingFixture.billing,
    prisma,
  })

  const defaultGate: (...modules: string[]) => express.RequestHandler =
    () => (_req, _res, next) =>
      next()
  const requireModules = vi.fn(options?.gate ?? defaultGate)
  const authorizeProjectsScope = vi.fn(
    options?.authorizeScope ?? (async () => ({ ok: true as const }))
  )
  const helpers: CustomersRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope,
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules,
  }

  const app = express()
  app.use(
    '/v1/organizations/:organizationId/x/customers',
    createBaselinesRouter(helpers, { billing: billingFixture.billing, prisma })
  )

  return {
    prisma,
    state,
    billingFixture,
    service,
    app,
    requireModules,
    authorizeProjectsScope,
  }
}

describe('Phase 03d ScopeBaselines, ChangeOrders, Quote Integration & Delegation Gating', () => {
  it('resolves Issues + ordered AcceptanceCriteria into sequential ScopeBaselines and enforces immutability once approved', async () => {
    const { service, prisma, state } = createSeededFixture()

    const v1 = await service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_1'],
      deliverables: [{ id: 'del_1', name: 'Auth portal milestone' }],
      exclusions: ['Mobile native apps'],
      assumptions: ['Customer provides sandbox credentials'],
      quoteId: 'qt_existing',
    })
    expect(v1.error).toBeNull()
    expect(v1.data?.sequence).toBe(1)
    expect(v1.data?.snapshot.requirements).toEqual([
      {
        issueId: 'iss_1',
        title: 'Initial requirement',
        acceptance: [
          'Supports email magic link',
          'Redirect back to dashboard after sign-in',
        ],
      },
    ])
    expect(v1.data?.snapshot.priceReference).toEqual({ quoteId: 'qt_existing' })
    expect(v1.data?.contentHash).toMatch(/^[a-f0-9]{64}$/)
    expect(v1.data?.subjectHash).toMatch(/^[a-f0-9]{64}$/)

    // Pre-approval update works cleanly
    const updatedDraft = await service.updateScopeBaseline('org_a', v1.data!.id, {
      assumptions: ['Updated sandbox timeline'],
    })
    expect(updatedDraft.error).toBeNull()
    expect(updatedDraft.data?.snapshot.assumptions).toEqual([
      'Updated sandbox timeline',
    ])
    expect(updatedDraft.data?.contentHash).not.toBe(v1.data?.contentHash)

    // Sequence monotonically increments on the same engagement, and restarts at 1 on eng_2
    const eng1Seq2 = await service.createScopeBaseline('org_a', 'eng_1', {
      requirements: [
        { issueId: 'iss_3', title: 'Audit export', acceptance: ['CSV download'] },
      ],
    })
    expect(eng1Seq2.data?.sequence).toBe(2)

    const eng2Seq1 = await service.createScopeBaseline('org_a', 'eng_2', {
      requirementIssueIds: ['iss_1'],
    })
    expect(eng2Seq1.data?.sequence).toBe(1)

    // Cross-tenant issue rejected
    const crossTenant = await service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_other_tenant'],
    })
    expect(crossTenant.error?.code).toBe('projects/customers-issue-not-found')
    expect(crossTenant.error?.httpStatus).toBe(404)

    // Wrong customer quote rejected
    const badQuote = await service.createScopeBaseline('org_a', 'eng_1', {
      quoteId: 'qt_wrong_customer',
    })
    expect(badQuote.error?.code).toBe('projects/customers-quote-conflict')
    expect(badQuote.error?.httpStatus).toBe(409)

    // Gate is false before approval, then true once Approval is linked
    expect(await hasApprovedScopeBaseline(prisma, 'ten_a', 'eng_1')).toBe(false)

    const latestRow = state.scopeBaselines.find((b) => b.id === v1.data!.id)!
    const approvalId = 'apr_sbl_1'
    latestRow.approvalId = approvalId
    state.approvals.push({
      id: approvalId,
      tenantId: 'ten_a',
      subjectType: 'scope_baseline',
      subjectId: latestRow.id,
      objectIdentity: null,
      subjectHash: hashScopeBaselineSubject({
        engagementId: latestRow.engagementId,
        sequence: latestRow.sequence,
        contentHash: latestRow.contentHash,
      }),
      kind: 'client',
      decision: 'approved',
      exceptions: null,
      approverUserId: 'usr_lead',
      approverContactId: null,
      method: 'in_person',
      evidenceFileId: null,
      requestedByUserId: 'usr_owner',
      requestedAt: toDbUnixSeconds(1_700_000_050),
      decidedAt: toDbUnixSeconds(1_700_000_100),
    })

    expect(await hasApprovedScopeBaseline(prisma, 'ten_a', 'eng_1')).toBe(true)
    const approvedRow = await getLatestApprovedBaseline(prisma, 'ten_a', 'eng_1')
    expect(approvedRow?.id).toBe(v1.data!.id)

    // Editing an approved ScopeBaseline fails with 409 projects/customers-baseline-immutable
    const immutableAttempt = await service.updateScopeBaseline('org_a', v1.data!.id, {
      exclusions: ['Trying to mutate'],
    })
    expect(immutableAttempt.error?.code).toBe('projects/customers-baseline-immutable')
    expect(immutableAttempt.error?.httpStatus).toBe(409)

    // Rejected decision does not satisfy approval gate
    state.approvals[0].decision = 'rejected'
    expect(await hasApprovedScopeBaseline(prisma, 'ten_a', 'eng_1')).toBe(false)
  })

  it('enforces ChangeOrder lifecycle transitions, Approval requirement for approved state, quote creation, and v2 baseline promotion', async () => {
    const { service, state, billingFixture } = createSeededFixture()

    const v1 = await service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_1'],
      deliverables: [{ id: 'del_1', name: 'Core portal' }],
      exclusions: ['SAML SSO'],
      assumptions: ['Single region'],
      quoteId: 'qt_existing',
    })
    expect(v1.error).toBeNull()
    const v1SnapshotBefore = JSON.stringify(v1.data!.snapshot)
    const v1ContentHashBefore = v1.data!.contentHash

    const co = await service.createChangeOrder('org_a', {
      engagementId: 'eng_1',
      fromBaselineId: v1.data!.id,
      title: 'Add Okta SAML Single Sign-On',
      impact: {
        scopeChanges: [
          {
            kind: 'added',
            requirementId: 'iss_2',
            title: 'SSO SAML login',
            acceptance: ['Accepts IdP metadata XML'],
          },
        ],
        scheduleImpact: '+1 week',
        effortEstimate: { low: 12, high: 20, unit: 'hours' },
        risks: ['IdP metadata delay'],
        dependenciesOnClient: ['Okta tenant admin'],
        openQuestions: ['Require SCIM provisioning?'],
      },
      issueIds: ['iss_2'],
      clientRequestIds: ['crq_1'],
    })
    expect(co.error).toBeNull()
    expect(co.data?.key).toBe('CO-1')
    expect(co.data?.status).toBe('draft')
    expect(co.data?.issueIds).toEqual(['iss_2'])
    expect(co.data?.clientRequestIds).toEqual(['crq_1'])
    expect(state.clientRequests[0].changeOrderId).toBe(co.data!.id)

    // Duplicate clientRequest claim fails with 409
    const dupClaim = await service.createChangeOrder('org_a', {
      engagementId: 'eng_1',
      fromBaselineId: v1.data!.id,
      title: 'Competing CO',
      clientRequestIds: ['crq_1'],
    })
    expect(dupClaim.error?.code).toBe('projects/customers-request-conflict')
    expect(dupClaim.error?.httpStatus).toBe(409)

    // Create Billing Quote for ChangeOrder forwarding billingProjectId and lines without storing money in Cloud DB
    const quoteRes = await service.createChangeOrderQuote('org_a', co.data!.id, {
      currency: 'usd',
      lines: [
        {
          description: 'SAML SSO implementation',
          quantity: 1,
          unitAmount: '250000',
        },
      ],
    })
    expect(quoteRes.error).toBeNull()
    expect(quoteRes.data?.quote.id).toBe('qt_1')
    expect(quoteRes.data?.changeOrder.quoteId).toBe('qt_1')
    expect(billingFixture.createdCalls).toHaveLength(1)
    expect(billingFixture.createdCalls[0].params.billingProjectId).toBe('bprj_1')
    expect(billingFixture.createdCalls[0].params.customerId).toBe('cus_acme')
    expect(billingFixture.createdCalls[0].params.lines[0].unitAmount).toBe('250000')
    expect(
      Object.keys(state.changeOrders[0] as unknown as Record<string, unknown>)
    ).not.toContain('lines')

    // Re-creating quote without replace: true triggers 409 projects/customers-quote-conflict
    const quoteConflict = await service.createChangeOrderQuote('org_a', co.data!.id, {
      lines: [{ description: 'Overwrite attempt', quantity: 1, unitAmount: '100' }],
    })
    expect(quoteConflict.error?.code).toBe('projects/customers-quote-conflict')
    expect(quoteConflict.error?.httpStatus).toBe(409)

    // Replacing quote with replace: true succeeds before approval
    const quoteReplaced = await service.createChangeOrderQuote('org_a', co.data!.id, {
      replace: true,
      lines: [{ description: 'Revised SSO scope', quantity: 1, unitAmount: '300000' }],
    })
    expect(quoteReplaced.error).toBeNull()
    expect(quoteReplaced.data?.changeOrder.quoteId).toBe('qt_2')

    // Transition through assessed -> sent
    expect(
      (await service.transitionChangeOrder('org_a', co.data!.id, { status: 'assessed' })).data?.status
    ).toBe('assessed')
    expect(
      (await service.transitionChangeOrder('org_a', co.data!.id, { status: 'sent' })).data?.status
    ).toBe('sent')

    // Invalid direct jump sent -> implemented rejected
    const badHop = await service.transitionChangeOrder('org_a', co.data!.id, {
      status: 'implemented',
    })
    expect(badHop.error?.code).toBe('projects/customers-change-order-invalid-transition')
    expect(badHop.error?.httpStatus).toBe(422)

    // Bypass attempt sent -> approved WITHOUT Approval record fails with 422
    const unapprovedBypass = await service.transitionChangeOrder('org_a', co.data!.id, {
      status: 'approved',
    })
    expect(unapprovedBypass.error?.code).toBe(
      'projects/customers-change-order-invalid-transition'
    )
    expect(unapprovedBypass.error?.httpStatus).toBe(422)

    // Promote before approval fails
    const earlyPromote = await service.promoteChangeOrderToBaseline(
      'org_a',
      co.data!.id,
      {}
    )
    expect(earlyPromote.error?.code).toBe(
      'projects/customers-change-order-invalid-transition'
    )

    // Delegation MUST be blocked while ChangeOrder is still in 'sent'
    const blockedCheck = await checkIssuesDelegationAuthorization('ten_a', ['iss_2'], {
      prisma: createSeededPrismaForCheck(state),
    })
    expect(blockedCheck.authorized).toBe(false)
    expect(blockedCheck.blockedBy).toHaveLength(1)
    expect(blockedCheck.blockedBy[0].key).toBe('CO-1')

    let delegationError: unknown = null
    try {
      await assertIssuesAuthorizedForDelegation('ten_a', ['iss_2'], {
        prisma: createSeededPrismaForCheck(state),
      })
    } catch (error) {
      delegationError = error
    }
    expect(isProjectsError(delegationError)).toBe(true)
    if (isProjectsError(delegationError)) {
      expect(delegationError.code).toBe('projects/customers-change-order-unapproved')
      expect(delegationError.httpStatus).toBe(422)
    }

    // Unlinked issue 'iss_1' is NOT blocked
    const unlinkedCheck = await assertIssuesAuthorizedForDelegation('ten_a', ['iss_1'], {
      prisma: createSeededPrismaForCheck(state),
    })
    expect(unlinkedCheck.authorized).toBe(true)

    // Record matching Approval for CO's live subjectHash
    const liveRow = await service.getChangeOrder('org_a', co.data!.id)
    state.approvals.push({
      id: 'apr_co_1',
      tenantId: 'ten_a',
      subjectType: 'change_order',
      subjectId: co.data!.id,
      subjectHash: liveRow.data!.subjectHash,
      objectIdentity: null,
      kind: 'client',
      decision: 'approved',
      exceptions: null,
      approverUserId: 'usr_client_approver',
      approverContactId: null,
      method: 'email',
      evidenceFileId: null,
      requestedByUserId: 'usr_owner',
      requestedAt: toDbUnixSeconds(1_700_000_400),
      decidedAt: toDbUnixSeconds(1_700_000_500),
    })

    // Transition sent -> approved succeeds now
    const approvedCo = await service.transitionChangeOrder('org_a', co.data!.id, {
      status: 'approved',
    })
    expect(approvedCo.error).toBeNull()
    expect(approvedCo.data?.status).toBe('approved')

    // Editing approved CO is rejected with 409
    const editApproved = await service.updateChangeOrder('org_a', co.data!.id, {
      title: 'Sneaky edit',
    })
    expect(editApproved.error?.code).toBe('projects/customers-conflict')
    expect(editApproved.error?.httpStatus).toBe(409)

    // Delegation for 'iss_2' succeeds now that CO-1 is approved
    const allowedCheck = await assertIssuesAuthorizedForDelegation('ten_a', ['iss_2'], {
      prisma: createSeededPrismaForCheck(state),
    })
    expect(allowedCheck.authorized).toBe(true)
    expect(allowedCheck.blockedBy).toEqual([])

    // Promote CO-1 to ScopeBaseline v2 while leaving v1 completely untouched
    const promoted = await service.promoteChangeOrderToBaseline('org_a', co.data!.id, {
      exclusions: [],
      linkChangeOrderApproval: true,
    })
    expect(promoted.error).toBeNull()
    expect(promoted.data?.baseline.sequence).toBe(2)
    expect(promoted.data?.baseline.approvalId).toBe('apr_co_1')
    expect(promoted.data?.baseline.snapshot.priceReference).toEqual({ quoteId: 'qt_2' })
    expect(
      promoted.data?.baseline.snapshot.requirements.map((req) => req.issueId)
    ).toEqual(['iss_1', 'iss_2'])
    expect(promoted.data?.changeOrder.toBaselineId).toBe(promoted.data?.baseline.id)

    // Verify v1 baseline row was NEVER mutated
    const v1After = await service.getScopeBaseline('org_a', v1.data!.id)
    expect(JSON.stringify(v1After.data!.snapshot)).toBe(v1SnapshotBefore)
    expect(v1After.data!.contentHash).toBe(v1ContentHashBefore)
    expect(v1After.data!.sequence).toBe(1)

    // Double promotion blocked
    const secondPromote = await service.promoteChangeOrderToBaseline(
      'org_a',
      co.data!.id,
      {}
    )
    expect(secondPromote.error?.code).toBe('projects/customers-conflict')
    expect(secondPromote.error?.httpStatus).toBe(409)
  })

  it('requires engagement billingProjectId and returns 502 if Billing lacks quotes operations', async () => {
    const missingProj = createSeededFixture({
      engagementOverrides: { billingProjectId: null },
    })
    const baseline = await missingProj.service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_1'],
    })
    const co = await missingProj.service.createChangeOrder('org_a', {
      engagementId: 'eng_1',
      fromBaselineId: baseline.data!.id,
      title: 'Missing billing project CO',
    })
    const res = await missingProj.service.createChangeOrderQuote('org_a', co.data!.id, {
      lines: [{ description: 'Work', quantity: 1, unitAmount: '5000' }],
    })
    expect(res.error?.code).toBe('projects/customers-billing-project-required')
    expect(res.error?.httpStatus).toBe(422)

    const noQuotes = createSeededFixture({ omitQuotes: true })
    const b2 = await noQuotes.service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_1'],
    })
    const co2 = await noQuotes.service.createChangeOrder('org_a', {
      engagementId: 'eng_1',
      fromBaselineId: b2.data!.id,
      title: 'No quotes client CO',
    })
    const unavailable = await noQuotes.service.createChangeOrderQuote('org_a', co2.data!.id, {
      lines: [{ description: 'Work', quantity: 1, unitAmount: '5000' }],
    })
    expect(unavailable.error?.code).toBe('projects/billing-unavailable')
    expect(unavailable.error?.httpStatus).toBe(502)
  })

  it('invalidates stale Approval when ChangeOrder subjectHash changes before approval transition', async () => {
    const { service, state } = createSeededFixture()
    const v1 = await service.createScopeBaseline('org_a', 'eng_1', {
      requirementIssueIds: ['iss_1'],
    })
    const co = await service.createChangeOrder('org_a', {
      engagementId: 'eng_1',
      fromBaselineId: v1.data!.id,
      title: 'Initial scope title',
      issueIds: ['iss_2'],
    })
    state.approvals.push({
      id: 'apr_stale',
      tenantId: 'ten_a',
      subjectType: 'change_order',
      subjectId: co.data!.id,
      subjectHash: co.data!.subjectHash,
      objectIdentity: null,
      kind: 'client',
      decision: 'approved',
      exceptions: null,
      approverUserId: 'usr_client',
      approverContactId: null,
      method: 'email',
      evidenceFileId: null,
      requestedByUserId: 'usr_owner',
      requestedAt: toDbUnixSeconds(1_700_000_150),
      decidedAt: toDbUnixSeconds(1_700_000_200),
    })

    // Editing CO changes subjectHash
    const updated = await service.updateChangeOrder('org_a', co.data!.id, {
      title: 'Expanded scope title after signature',
    })
    expect(updated.data?.subjectHash).not.toBe(co.data?.subjectHash)

    await service.transitionChangeOrder('org_a', co.data!.id, { status: 'sent' })
    const staleTransition = await service.transitionChangeOrder('org_a', co.data!.id, {
      status: 'approved',
    })
    expect(staleTransition.error?.code).toBe(
      'projects/customers-change-order-invalid-transition'
    )
    expect(staleTransition.error?.httpStatus).toBe(422)
  })

  it('serves all Baseline, ChangeOrder, Quote, Promotion, and Delegation HTTP routes with module & scope gates', async () => {
    const { app, state, requireModules, authorizeProjectsScope } = createSeededFixture()

    // Create v1 baseline via POST route
    const createBaselineRes = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/baselines',
      {
        requirementIssueIds: ['iss_1'],
        deliverables: [{ id: 'del_web', name: 'Web app' }],
      }
    )
    expect(createBaselineRes.status).toBe(201)
    const baselineId = (createBaselineRes.body.data as { id: string }).id

    // List & Get baseline
    const listBaselinesRes = await request(
      app,
      'GET',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/baselines'
    )
    expect(listBaselinesRes.status).toBe(200)
    expect(
      (listBaselinesRes.body.data as { object: string; data: unknown[] }).object
    ).toBe('list')
    expect(
      (listBaselinesRes.body.data as { object: string; data: unknown[] }).data
        .length
    ).toBe(1)

    const getBaselineRes = await request(
      app,
      'GET',
      `/v1/organizations/org_a/x/customers/baselines/${baselineId}`
    )
    expect(getBaselineRes.status).toBe(200)

    // Create ChangeOrder via POST /engagements/:engagementId/change-orders (omitting engagementId in body)
    const createCoRes = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/change-orders',
      {
        fromBaselineId: baselineId,
        title: 'Add audit export',
        impact: {
          scheduleImpact: '+3 days',
          effortEstimate: { low: 8, high: 12, unit: 'hours' },
        },
        issueIds: ['iss_3'],
      }
    )
    expect(createCoRes.status).toBe(201)
    const changeOrderId = (createCoRes.body.data as { id: string }).id

    // Link an additional issue via POST /change-orders/:changeOrderId/issues
    const linkIssuesRes = await request(
      app,
      'POST',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}/issues`,
      { issueIds: ['iss_2'], mode: 'add' }
    )
    expect(linkIssuesRes.status).toBe(200)
    expect((linkIssuesRes.body.data as { issueIds: string[] }).issueIds).toEqual([
      'iss_2',
      'iss_3',
    ])

    // PATCH change order & GET single + engagement list
    const patchCoRes = await request(
      app,
      'PATCH',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}`,
      { title: 'Add audit CSV export + SAML' }
    )
    expect(patchCoRes.status).toBe(200)

    const listCoRes = await request(
      app,
      'GET',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/change-orders'
    )
    expect(listCoRes.status).toBe(200)
    expect(
      (listCoRes.body.data as { object: string; data: unknown[] }).object
    ).toBe('list')
    expect(
      (listCoRes.body.data as { object: string; data: unknown[] }).data.length
    ).toBe(1)

    const rejectMoneyField = await request(
      app,
      'PATCH',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}`,
      { impact: { cost: 5000 } }
    )
    expect(rejectMoneyField.status).toBe(400)
    expect((rejectMoneyField.body.error as { code: string }).code).toBe(
      'projects/invalid-request'
    )

    const getCoRes = await request(
      app,
      'GET',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}`
    )
    expect(getCoRes.status).toBe(200)

    // Delegation check endpoint before approval (both report and enforce modes)
    const delegationReport = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/change-orders/delegation-check',
      { issueIds: ['iss_2', 'iss_1'] }
    )
    expect(delegationReport.status).toBe(200)
    expect((delegationReport.body.data as { authorized: boolean }).authorized).toBe(false)

    const delegationEnforced = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/change-orders/delegation-check',
      { issueIds: ['iss_2'], enforce: true }
    )
    expect(delegationEnforced.status).toBe(422)
    expect((delegationEnforced.body.error as { code: string }).code).toBe(
      'projects/customers-change-order-unapproved'
    )

    const issueDelegationGet = await request(
      app,
      'GET',
      '/v1/organizations/org_a/x/customers/issues/iss_3/delegation-authorization'
    )
    expect(issueDelegationGet.status).toBe(200)
    expect((issueDelegationGet.body.data as { authorized: boolean }).authorized).toBe(false)

    // Attach quote via route
    const quoteRouteRes = await request(
      app,
      'POST',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}/quote`,
      {
        currency: 'USD',
        lines: [{ description: 'CSV export + SAML', quantity: 1, unitAmount: '180000' }],
      }
    )
    expect(quoteRouteRes.status).toBe(201)

    // Transition to sent, record Approval matching updated CO hash, then approve & promote
    await request(
      app,
      'POST',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}/transition`,
      { status: 'sent' }
    )
    const currentRow = state.changeOrders.find((c) => c.id === changeOrderId)!
    const currentHash = serializeChangeOrder({
      ...currentRow,
      issues: state.changeOrderIssues.filter((i) => i.changeOrderId === changeOrderId),
      clientRequests: [],
    }).subjectHash

    state.approvals.push({
      id: 'apr_http_co',
      tenantId: 'ten_a',
      subjectType: 'change_order',
      subjectId: changeOrderId,
      subjectHash: currentHash,
      objectIdentity: null,
      kind: 'client',
      decision: 'conditional',
      exceptions: 'Ship without SCIM in v2',
      approverUserId: 'usr_client',
      approverContactId: null,
      method: 'in_person',
      evidenceFileId: null,
      requestedByUserId: 'usr_owner',
      requestedAt: toDbUnixSeconds(1_700_000_850),
      decidedAt: toDbUnixSeconds(1_700_000_900),
    })

    const approveRes = await request(
      app,
      'POST',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}/transition`,
      { status: 'approved' }
    )
    expect(approveRes.status).toBe(200)

    const delegationAfter = await request(
      app,
      'GET',
      '/v1/organizations/org_a/x/customers/issues/iss_3/delegation-authorization'
    )
    expect(delegationAfter.status).toBe(200)
    expect((delegationAfter.body.data as { authorized: boolean }).authorized).toBe(true)

    const promoteRouteRes = await request(
      app,
      'POST',
      `/v1/organizations/org_a/x/customers/change-orders/${changeOrderId}/promote-baseline`,
      {}
    )
    expect(promoteRouteRes.status).toBe(201)
    expect(
      (promoteRouteRes.body.data as { baseline: { sequence: number } }).baseline.sequence
    ).toBe(2)

    // Verify approved v1 baseline cannot be patched via HTTP route
    state.scopeBaselines[0].approvalId = 'apr_v1'
    const patchApprovedBaseline = await request(
      app,
      'PATCH',
      `/v1/organizations/org_a/x/customers/baselines/${baselineId}`,
      { exclusions: ['Mutate via HTTP'] }
    )
    expect(patchApprovedBaseline.status).toBe(409)
    expect((patchApprovedBaseline.body.error as { code: string }).code).toBe(
      'projects/customers-baseline-immutable'
    )

    expect(requireModules).toHaveBeenCalledWith('customers')
    expect(authorizeProjectsScope).toHaveBeenCalled()

    // Verify module gate and auth scope rejections
    const blockedGate = createSeededFixture({
      gate: () => (_req, res) => {
        res.status(403).json({
          data: null,
          error: { code: 'projects/module-disabled', httpStatus: 403 },
        })
      },
    })
    const gatedRes = await request(
      blockedGate.app,
      'GET',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/baselines'
    )
    expect(gatedRes.status).toBe(403)

    const unauthorizedApp = createSeededFixture({
      authorizeScope: async () => ({ ok: false, reason: 'unauthorized' }),
    })
    const unauthRes = await request(
      unauthorizedApp.app,
      'GET',
      '/v1/organizations/org_a/x/customers/engagements/eng_1/baselines'
    )
    expect(unauthRes.status).toBe(401)
  })
})

function createSeededPrismaForCheck(
  state: FakeDbState
): BaselinesIssueCheckPrisma {
  return {
    changeOrderIssue: {
      findMany: async (args?: { where?: Record<string, unknown> }) =>
        state.changeOrderIssues.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ),
    },
    changeOrder: {
      findMany: async (args?: { where?: Record<string, unknown> }) =>
        state.changeOrders.filter((row) =>
          matchesWhere(row as unknown as Record<string, unknown>, args?.where)
        ),
    },
  } as unknown as BaselinesIssueCheckPrisma
}
