import http from 'node:http'
import express from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CustomersRouterHelpers } from '../kernel/host.js'
import { toDbUnixSeconds } from '../kernel/timestamps.js'
import {
  assertIssuesAuthorizedForDelegation,
  checkIssuesDelegationAuthorization,
  computeGuidanceChecksum,
  createCustomersApiRouter,
  CustomersDomainError,
  ESTIMATOR_GUIDANCE_CHECKSUM,
  ESTIMATOR_GUIDANCE_PROMPT,
  getCustomersAiGuidance,
  hashChangeOrderSubject,
  hashScopeBaselineSnapshot,
  hashScopeBaselineSubject,
  TRIAGE_GUIDANCE_CHECKSUM,
  TRIAGE_GUIDANCE_PROMPT,
  type ApprovalDto,
  type ChangeOrderDto,
  type ClientRequestDto,
  type CustomersAiRunner,
  type CustomersBillingCustomer,
  type CustomersCrm,
  type CustomersCrmCustomer,
  type CustomersCrmNote,
  type CustomersCrmRequest,
  type DelegationAuthorizationResult,
  type EngagementDto,
  type PromoteChangeOrderResult,
  type ScopeBaselineDto,
  type ScopeBaselineSnapshot,
  type TriageContextResult,
} from '../extension.js'
import { createFakeBilling, createFakePrisma } from './test-helpers.js'

const ORG_ID = 'org_acme'
const TENANT_ID = 'ten_acme'
const OTHER_ORG_ID = 'org_other'
const OTHER_TENANT_ID = 'ten_other'
const PROJECT_ID = 'prj_portal'
const CUSTOMER_ID = 'cus_acme'
const CONTACT_ID = 'cnt_ada'
const ISSUE_REQ_1 = 'iss_req_1'
const ISSUE_REQ_2 = 'iss_req_2'
const ISSUE_CO_1 = 'iss_co_saml'
const ISSUE_UNRELATED = 'iss_unrelated'
const CRM_REQ_ID = 'crm_req_six_months'
const CRM_CUS_ID = 'crm_cus_acme'

const FORBIDDEN_CLOUD_FIELDS = [
  'amount',
  'amountMinor',
  'unitAmount',
  'unitPrice',
  'subtotal',
  'subtotalMinor',
  'total',
  'totalMinor',
  'tax',
  'taxMinor',
  'discount',
  'discountMinor',
  'version',
  'schemaVersion',
] as const

type JsonResponse<T> = {
  data: T | null
  error: {
    code: string
    message: string
    param?: string
    description?: string
    details?: Record<string, unknown>
  } | null
}

function unixAt(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000)
}

function assertNoForbiddenCloudFields(value: unknown, label: string): void {
  if (value === null || value === undefined || typeof value !== 'object') {
    return
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoForbiddenCloudFields(value[i], `${label}[${i}]`)
    }
    return
  }
  const record = value as Record<string, unknown>
  for (const [key, nested] of Object.entries(record)) {
    if ((FORBIDDEN_CLOUD_FIELDS as readonly string[]).includes(key)) {
      throw new Error(`Forbidden Cloud field "${key}" found at ${label}.${key}`)
    }
    assertNoForbiddenCloudFields(nested, `${label}.${key}`)
  }
}

function createFakeCrmFixture(): {
  crm: CustomersCrm
  calls: { requestsRetrieve: number; notesList: number }
} {
  const crmRequest: CustomersCrmRequest = {
    object: 'request',
    id: CRM_REQ_ID,
    tenantId: TENANT_ID,
    customerId: CRM_CUS_ID,
    number: 412,
    subject: 'Add Enterprise SAML SSO login',
    status: 'OPEN',
    channel: 'EMAIL',
    requesterUserId: null,
    requesterContactId: CONTACT_ID,
    createdAt: unixAt('2026-08-15T09:50:00Z'),
    updatedAt: unixAt('2026-08-15T09:55:00Z'),
  }

  const crmNotes: CustomersCrmNote[] = [
    {
      object: 'request_note',
      id: 'crm_note_1',
      tenantId: TENANT_ID,
      requestId: CRM_REQ_ID,
      body: 'Our security team requires SAML 2.0 Okta SSO in the portal.',
      authorId: CONTACT_ID,
      internal: false,
      visibility: 'PUBLIC',
      kind: 'COMMENT',
    },
  ]

  const crmCustomer: CustomersCrmCustomer = {
    object: 'customer_profile',
    profile: {
      id: CRM_CUS_ID,
      tenantId: TENANT_ID,
      billingCustomerId: CUSTOMER_ID,
      status: 'ACTIVE',
    },
    customer: {
      id: CUSTOMER_ID,
      name: 'Acme Corporation',
    },
  }

  const calls = { requestsRetrieve: 0, notesList: 0 }

  const crm: CustomersCrm = {
    requests: {
      async retrieve(organizationId, id) {
        calls.requestsRetrieve += 1
        if (organizationId === ORG_ID && id === CRM_REQ_ID) {
          return { data: crmRequest, error: null }
        }
        return {
          data: null,
          error: {
            code: 'crm/request-not-found',
            message: `CRM request ${id} not found`,
            status: 404,
          },
        }
      },
    },
    requestNotes: {
      async list(organizationId, requestId) {
        calls.notesList += 1
        if (organizationId === ORG_ID && requestId === CRM_REQ_ID) {
          return {
            data: {
              object: 'list',
              data: crmNotes,
              has_more: false,
              total_count: crmNotes.length,
              url: `/requests/${requestId}/notes`,
            },
            error: null,
          }
        }
        return {
          data: {
            object: 'list',
            data: [],
            has_more: false,
            total_count: 0,
            url: `/requests/${requestId}/notes`,
          },
          error: null,
        }
      },
    },
    customers: {
      async retrieve(organizationId, id) {
        if (organizationId === ORG_ID && id === CRM_CUS_ID) {
          return { data: crmCustomer, error: null }
        }
        return {
          data: null,
          error: {
            code: 'crm/customer-not-found',
            message: `CRM customer ${id} not found`,
            status: 404,
          },
        }
      },
    },
  }

  return { crm, calls }
}

function createFakeBillingCustomer(): CustomersBillingCustomer {
  return {
    object: 'customer',
    id: CUSTOMER_ID,
    customerType: 'CORE_ORGANIZATION',
    customerKind: 'BUSINESS',
    organizationId: ORG_ID,
    userId: null,
    externalReference: null,
    name: 'Acme Corporation',
    companyName: 'Acme Corporation',
    email: 'ops@acme.test',
    phone: null,
    workPhone: null,
    defaultCurrency: 'USD',
    status: 'ACTIVE',
    primaryContact: {
      object: 'contact',
      id: CONTACT_ID,
      userId: null,
      salutation: null,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@acme.test',
      workPhone: null,
      mobilePhone: null,
      isPrimary: true,
    },
  }
}

async function createLoopbackServer(app: express.Express): Promise<{
  baseUrl: string
  close: () => Promise<void>
}> {
  const server = http.createServer(app)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind HTTP loopback port')
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err)
          } else {
            resolve()
          }
        })
      }),
  }
}

async function apiRequest<T>(
  baseUrl: string,
  method: string,
  routePath: string,
  body?: unknown,
  options?: {
    headers?: Record<string, string>
  }
): Promise<{ status: number; json: JsonResponse<T> }> {
  const headers: Record<string, string> = {
    ...(options?.headers ?? {}),
  }
  if (body !== undefined && !headers['content-type']) {
    headers['content-type'] = 'application/json'
  }
  const response = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = (await response.json()) as JsonResponse<T>
  return { status: response.status, json }
}

describe('Phase 03 MVP E2E: six-months-later scenario & invariants', () => {
  const cleanupCallbacks: Array<() => Promise<void> | void> = []

  afterEach(async () => {
    vi.useRealTimers()
    while (cleanupCallbacks.length > 0) {
      const fn = cleanupCallbacks.pop()
      if (fn) {
        await fn()
      }
    }
  })

  it('matches triage.md and estimator.md guidance texts verbatim', () => {
    // SHA-256 of 876:plans/client-delivery/guidance/{triage,estimator}.md at migration.
    expect(computeGuidanceChecksum(TRIAGE_GUIDANCE_PROMPT)).toBe(
      'sha256:6b8f45dceebb3e025b13dcdef0bea7b20849d11a21529e74fb9cf9df3cd42b1e'
    )
    expect(computeGuidanceChecksum(ESTIMATOR_GUIDANCE_PROMPT)).toBe(
      'sha256:efd5bd097ba9d05ef04e2ad6471e22b06a8b6027b185dbbfcd24f0e66154bfc6'
    )
    expect(TRIAGE_GUIDANCE_CHECKSUM).toBe(
      computeGuidanceChecksum(TRIAGE_GUIDANCE_PROMPT)
    )
    expect(ESTIMATOR_GUIDANCE_CHECKSUM).toBe(
      computeGuidanceChecksum(ESTIMATOR_GUIDANCE_PROMPT)
    )
    expect(getCustomersAiGuidance('triage').prompt).toBe(TRIAGE_GUIDANCE_PROMPT)
    expect(getCustomersAiGuidance('estimator').prompt).toBe(
      ESTIMATOR_GUIDANCE_PROMPT
    )
  })

  it('completes inquiry -> baseline -> delivery -> +180d CRM intake -> AI triage/estimate -> hash guard -> approved CO -> promoted baseline while preserving original baseline', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const day0 = new Date('2026-01-10T10:00:00Z')
    const deliveryDate = new Date('2026-02-10T10:00:00Z')
    const warrantyEndUnix = unixAt('2026-05-11T10:00:00Z')
    const sixMonthsLater = new Date('2026-08-15T10:00:00Z')
    vi.setSystemTime(day0)

    const t0Db = toDbUnixSeconds(unixAt('2026-01-10T09:00:00Z'))

    const { prisma, state } = createFakePrisma({
      tenants: [
        { id: TENANT_ID, organizationId: ORG_ID },
        { id: OTHER_TENANT_ID, organizationId: OTHER_ORG_ID },
      ],
      projects: [
        {
          id: PROJECT_ID,
          tenantId: TENANT_ID,
          name: 'Customer Portal',
          key: 'PORTAL',
          archivedAt: null,
        },
      ],
      issues: [
        {
          id: ISSUE_REQ_1,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          number: 1,
          identifier: 'PORTAL-1',
          title: 'Email magic-link authentication',
          description: null,
          summary: null,
          status: 'todo',
          workflowStateId: 'ws_todo',
          typeKey: 'requirement',
          workItemTypeId: null,
          workKind: null,
          parentIssueId: null,
          goalId: null,
          releaseId: null,
          clientVisible: true,
          canceledAt: null,
          archivedAt: null,
          deletedAt: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
        {
          id: ISSUE_REQ_2,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          number: 2,
          identifier: 'PORTAL-2',
          title: 'Invoice download center',
          description: null,
          summary: null,
          status: 'todo',
          workflowStateId: 'ws_todo',
          typeKey: 'requirement',
          workItemTypeId: null,
          workKind: null,
          parentIssueId: null,
          goalId: null,
          releaseId: null,
          clientVisible: true,
          canceledAt: null,
          archivedAt: null,
          deletedAt: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
        {
          id: ISSUE_CO_1,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          number: 3,
          identifier: 'PORTAL-3',
          title: 'Implement Enterprise SAML 2.0 SSO & SCIM',
          description: null,
          summary: null,
          status: 'todo',
          workflowStateId: 'ws_todo',
          typeKey: 'task',
          workItemTypeId: null,
          workKind: null,
          parentIssueId: null,
          goalId: null,
          releaseId: null,
          clientVisible: true,
          canceledAt: null,
          archivedAt: null,
          deletedAt: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
        {
          id: ISSUE_UNRELATED,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          number: 4,
          identifier: 'PORTAL-4',
          title: 'Polish footer typography',
          description: null,
          summary: null,
          status: 'todo',
          workflowStateId: 'ws_todo',
          typeKey: 'task',
          workItemTypeId: null,
          workKind: null,
          parentIssueId: null,
          goalId: null,
          releaseId: null,
          clientVisible: false,
          canceledAt: null,
          archivedAt: null,
          deletedAt: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
      ],
      issueAcceptanceCriteria: [
        {
          id: 'iac_1',
          tenantId: TENANT_ID,
          issueId: ISSUE_REQ_1,
          description:
            'User signs in via single-use email link within 15 minutes',
          position: 1,
          status: 'pending',
          verifiedAt: null,
          verifiedByUserId: null,
          verifiedByExecutionId: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
        {
          id: 'iac_2',
          tenantId: TENANT_ID,
          issueId: ISSUE_REQ_2,
          description: 'Customer downloads PDF invoice history',
          position: 1,
          status: 'pending',
          verifiedAt: null,
          verifiedByUserId: null,
          verifiedByExecutionId: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
        {
          id: 'iac_3',
          tenantId: TENANT_ID,
          issueId: ISSUE_CO_1,
          description: 'Accepts Okta IdP SAML metadata XML and maps org roles',
          position: 1,
          status: 'pending',
          verifiedAt: null,
          verifiedByUserId: null,
          verifiedByExecutionId: null,
          createdAt: t0Db,
          updatedAt: t0Db,
        },
      ],
    })

    const billingFixture = createFakeBilling({
      customersByOrg: {
        [ORG_ID]: [createFakeBillingCustomer()],
      },
    })
    const crmFixture = createFakeCrmFixture()

    let aiInjectBadEstimatorOutput = false
    const aiPromptsSeen: Array<{
      kind: 'triage' | 'estimator'
      prompt: string
    }> = []
    const ai: CustomersAiRunner = {
      async assessClientRequest(params) {
        aiPromptsSeen.push({ kind: 'triage', prompt: params.prompt })
        return {
          classification: 'feature',
          recommendedDisposition: 'change_order',
          reasoning:
            'Baseline #1 explicitly excludes Enterprise SSO SAML and acceptance criteria for PORTAL-1 only cover email magic-link auth. Furthermore, the 90-day warranty window has expired.',
          matchedRequirementIds: [ISSUE_REQ_1],
          openQuestions: [
            'Should JIT user provisioning create portal contacts automatically on first SAML assertion?',
          ],
          confidence: 'high',
        }
      },
      async draftChangeOrderImpact(params) {
        aiPromptsSeen.push({ kind: 'estimator', prompt: params.prompt })
        if (aiInjectBadEstimatorOutput) {
          return {
            scopeChanges: [
              {
                kind: 'added',
                title: 'Enterprise SAML 2.0 SSO',
                acceptance: ['Okta IdP login works'],
              },
            ],
            scheduleImpact: 'Adds 2 weeks beyond original target date.',
            effortEstimate: {
              low: 16,
              high: 24,
              unit: 'hours',
            },
            risks: ['IdP metadata rotation downtime'],
            dependenciesOnClient: ['Okta sandbox IdP metadata URL'],
            openQuestions: ['Require SCIM deprovisioning?'],
            unitAmount: 350000,
          }
        }
        return {
          scopeChanges: [
            {
              kind: 'added',
              title: 'Enterprise SAML 2.0 SSO',
              acceptance: [
                'Accepts Okta IdP SAML metadata XML and maps org roles',
              ],
            },
          ],
          scheduleImpact: 'Adds 2 weeks to delivery milestone.',
          effortEstimate: {
            low: 16,
            high: 24,
            unit: 'hours',
            assumptions:
              'Client supplies Okta SAML metadata within 3 business days.',
          },
          risks: ['Clock skew on client IdP assertions'],
          dependenciesOnClient: [
            'Okta test tenant credentials and metadata XML',
          ],
          openQuestions: [
            'Is IdP-initiated SSO required in addition to SP-initiated?',
          ],
        }
      },
    }

    const requireModules = vi.fn(
      (..._modules: string[]): express.RequestHandler =>
        (_req, _res, next) =>
          next()
    )
    const authorizeProjectsScope = vi.fn(async () => ({ ok: true as const }))
    const helpers: CustomersRouterHelpers = {
      requireInternalKey: (_req, _res, next) => next(),
      authorizeProjectsScope,
      createRouter: () => express.Router({ mergeParams: true }),
      requireModules,
    }

    const routerExtension = createCustomersApiRouter({
      billing: billingFixture.billing,
      prisma,
      crm: crmFixture.crm,
      ai,
    })

    const app = express()
    app.use(
      '/v1/organizations/:organizationId/x/customers',
      routerExtension.create(helpers)
    )
    const server = await createLoopbackServer(app)
    cleanupCallbacks.push(server.close)

    const api = `/v1/organizations/${ORG_ID}/x/customers`

    // 1. Bootstrap requirement WorkItemType (idempotent)
    const boot1 = await apiRequest<{
      tenantId: string
      requirementWorkItemType: { key: string; created: boolean }
    }>(server.baseUrl, 'POST', `${api}/bootstrap`)
    expect(boot1.status).toBe(200)
    expect(boot1.json.data?.requirementWorkItemType.key).toBe('requirement')
    expect(boot1.json.data?.requirementWorkItemType.created).toBe(true)

    const boot2 = await apiRequest<{
      requirementWorkItemType: { created: boolean }
    }>(server.baseUrl, 'POST', `${api}/bootstrap`)
    expect(boot2.status).toBe(200)
    expect(boot2.json.data?.requirementWorkItemType.created).toBe(false)

    // 2. Link Customer to Project & create Engagement ENG-1
    const linkRes = await apiRequest(
      server.baseUrl,
      'POST',
      `${api}/projects/${PROJECT_ID}/customers`,
      { billingCustomerId: CUSTOMER_ID, role: 'primary' }
    )
    expect(linkRes.status).toBe(201)

    const engCreate = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements`,
      {
        billingCustomerId: CUSTOMER_ID,
        name: 'Acme Customer Portal Delivery',
        type: 'build',
        ownerUserId: 'usr_owner',
        primaryContactId: CONTACT_ID,
        targetEndAt: unixAt('2026-02-15T10:00:00Z'),
        warrantyEndsAt: warrantyEndUnix,
        coverageNotes: '90-day defect warranty post-delivery.',
        projects: [{ projectId: PROJECT_ID, role: 'primary' }],
      }
    )
    expect(engCreate.status).toBe(201)
    const engagement1 = engCreate.json.data!
    expect(engagement1.key).toBe('ENG-1')
    expect(engagement1.status).toBe('inquiry')
    expect(engagement1.billingProjectId).toBeNull()

    // 3. inquiry -> discovery -> proposed (creates BillingProject in @876/billing) -> agreed
    const discRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'discovery' }
    )
    expect(discRes.status).toBe(200)

    const propRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'proposed', billingBasis: 'fixed', currency: 'USD' }
    )
    expect(propRes.status).toBe(200)
    const billingProjectId = propRes.json.data!.billingProjectId!
    expect(billingProjectId).toMatch(/^bprj_/)
    expect(billingFixture.createdBillingProjects).toHaveLength(1)
    expect(billingFixture.createdBillingProjects[0].project.customerId).toBe(
      CUSTOMER_ID
    )

    const agreedRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'agreed' }
    )
    expect(agreedRes.status).toBe(200)

    // 4. §5.3 Rule: Engagement -> active MUST fail before an approved ScopeBaseline exists
    const activeBlocked = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'active' }
    )
    expect(activeBlocked.status).toBe(422)
    expect(activeBlocked.json.error?.code).toBe(
      'projects/customers-baseline-required'
    )

    // 5. Create ScopeBaseline #1 referencing requirement Issues + Billing Quote
    const initialQuoteId = 'qt_initial_portal'
    const existingQuotes = billingFixture.quotesByOrg.get(ORG_ID) ?? []
    billingFixture.quotesByOrg.set(ORG_ID, [
      ...existingQuotes,
      {
        object: 'quote',
        id: initialQuoteId,
        customerId: CUSTOMER_ID,
        billingProjectId,
        currency: 'USD',
        status: 'ACCEPTED',
        lines: [
          {
            description: 'Customer Portal v1 fixed build',
            quantity: 1,
            unitAmount: 2500000,
          },
        ],
      },
    ])

    const b1Create = await apiRequest<ScopeBaselineDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/baselines`,
      {
        requirementIssueIds: [ISSUE_REQ_1, ISSUE_REQ_2],
        deliverables: [{ id: 'dlv_portal_v1', name: 'Customer Portal v1' }],
        exclusions: ['Enterprise SSO SAML'],
        assumptions: ['Single brand theme'],
        quoteId: initialQuoteId,
      }
    )
    expect(b1Create.status).toBe(201)
    const baseline1 = b1Create.json.data!
    expect(baseline1.sequence).toBe(1)
    expect(baseline1.approvalId).toBeNull()
    expect(baseline1.snapshot.requirements).toHaveLength(2)
    expect(baseline1.snapshot.requirements[0].acceptance).toEqual([
      'User signs in via single-use email link within 15 minutes',
    ])
    expect(baseline1.snapshot.priceReference.quoteId).toBe(initialQuoteId)
    expect(baseline1.contentHash).toBe(
      hashScopeBaselineSnapshot(baseline1.snapshot)
    )
    expect(baseline1.subjectHash).toBe(
      hashScopeBaselineSubject({
        engagementId: engagement1.id,
        sequence: 1,
        contentHash: baseline1.contentHash,
      })
    )

    const baseline1SnapshotFrozen: ScopeBaselineSnapshot = structuredClone(
      baseline1.snapshot
    )
    const baseline1ContentHashFrozen = baseline1.contentHash
    const baseline1SubjectHashFrozen = baseline1.subjectHash

    // 6. Create Approval for ScopeBaseline #1 & verify D08 guards
    const apr1Create = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals`,
      {
        subjectType: 'scope_baseline',
        subjectId: baseline1.id,
        kind: 'client',
        approverContactId: CONTACT_ID,
      },
      {
        headers: { 'x-actor-user-id': 'usr_alice' },
      }
    )
    expect(apr1Create.status).toBe(201)
    const baseline1Approval = apr1Create.json.data!
    expect(baseline1Approval.decision).toBe('pending')

    // D08: Agent cannot decide approval
    const agentApproveRes = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals/${baseline1Approval.id}/decide`,
      {
        decision: 'approved',
        method: 'upload',
        approverContactId: CONTACT_ID,
      },
      {
        headers: {
          'x-actor-user-id': 'usr_alice',
          'x-issue-actor-type': 'agent',
        },
      }
    )
    expect(agentApproveRes.status).toBe(403)
    expect(agentApproveRes.json.error?.code).toBe(
      'projects/customers-approval-not-allowed'
    )

    // Pre-Phase 05: Portal self-approval rejected
    const portalApproveRes = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals/${baseline1Approval.id}/decide`,
      {
        decision: 'approved',
        method: 'portal',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_alice' } }
    )
    expect(portalApproveRes.status).toBe(403)
    expect(portalApproveRes.json.error?.code).toBe(
      'projects/customers-approval-not-allowed'
    )

    // Pending approval still does NOT unblock Engagement -> active
    const stillBlockedActive = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'active' }
    )
    expect(stillBlockedActive.status).toBe(422)
    expect(stillBlockedActive.json.error?.code).toBe(
      'projects/customers-baseline-required'
    )

    // Internal human records uploaded signed baseline approval
    const apr1Decide = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals/${baseline1Approval.id}/decide`,
      {
        decision: 'approved',
        method: 'upload',
        evidenceFileId: 'fil_signed_sow_v1',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_alice' } }
    )
    expect(apr1Decide.status).toBe(200)
    expect(apr1Decide.json.data?.decision).toBe('approved')

    // Approved ScopeBaseline is immutable (D07)
    const mutateB1Res = await apiRequest<ScopeBaselineDto>(
      server.baseUrl,
      'PATCH',
      `${api}/baselines/${baseline1.id}`,
      { exclusions: ['Tampered exclusion'] }
    )
    expect(mutateB1Res.status).toBe(409)
    expect(mutateB1Res.json.error?.code).toBe(
      'projects/customers-baseline-immutable'
    )

    // 7. Engagement -> active -> delivered -> aftercare
    const activeRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'active' }
    )
    expect(activeRes.status).toBe(200)
    expect(activeRes.json.data?.startsAt).not.toBeNull()

    vi.setSystemTime(deliveryDate)

    const deliveredRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'delivered' }
    )
    expect(deliveredRes.status).toBe(200)
    expect(deliveredRes.json.data?.completedAt).toBe(
      unixAt('2026-02-10T10:00:00Z')
    )

    const aftercareRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'aftercare' }
    )
    expect(aftercareRes.status).toBe(200)

    // 8. SIX MONTHS LATER (past warrantyEndsAt): CRM ClientRequest intake & idempotency
    vi.setSystemTime(sixMonthsLater)

    const intake1 = await apiRequest<ClientRequestDto>(
      server.baseUrl,
      'POST',
      `${api}/requests/intake-crm`,
      {
        crmRequestId: CRM_REQ_ID,
        engagementId: engagement1.id,
        projectId: PROJECT_ID,
      }
    )
    expect(intake1.status).toBe(201)
    const clientRequest = intake1.json.data!
    expect(clientRequest.crmRequestId).toBe(CRM_REQ_ID)
    expect(clientRequest.disposition).toBe('pending')
    expect(clientRequest.subject).toBeNull()
    expect(clientRequest.body).toBeNull()
    expect(clientRequest.crmRequest?.subject).toBe(
      'Add Enterprise SAML SSO login'
    )

    // Idempotent replay returns 200 and same record without duplicate
    const intake2 = await apiRequest<ClientRequestDto>(
      server.baseUrl,
      'POST',
      `${api}/requests/intake-crm`,
      {
        crmRequestId: CRM_REQ_ID,
        engagementId: engagement1.id,
        projectId: PROJECT_ID,
      }
    )
    expect(intake2.status).toBe(200)
    expect(intake2.json.data?.id).toBe(clientRequest.id)
    expect(state.clientRequests).toHaveLength(1)

    // §5.3 Rule: Engagement -> closed MUST fail while a pending ClientRequest exists
    const closeBlocked = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'closed' }
    )
    expect(closeBlocked.status).toBe(422)
    expect(closeBlocked.json.error?.code).toBe(
      'projects/customers-pending-requests'
    )

    // 9. Triage Context + AI Triage Run (D08: AI writes aiAssessment ONLY, disposition stays pending)
    const triageCtx = await apiRequest<TriageContextResult>(
      server.baseUrl,
      'GET',
      `${api}/requests/${clientRequest.id}/triage-context`
    )
    expect(triageCtx.status).toBe(200)
    expect(triageCtx.json.data?.prompt).toBe(TRIAGE_GUIDANCE_PROMPT)
    expect(
      triageCtx.json.data?.context.latestApprovedBaseline?.snapshot.exclusions
    ).toContain('Enterprise SSO SAML')
    expect(triageCtx.json.data?.context.request.crmThreadStatus).toBe(
      'available'
    )
    expect(triageCtx.json.data?.context.request.notes).toHaveLength(1)
    expect(triageCtx.json.data?.context.warrantyWindow?.withinWarranty).toBe(
      false
    )

    const approvalCountBeforeAi = state.approvals.length
    const triageRun = await apiRequest<{
      request: ClientRequestDto
      assessment: { recommendedDisposition: string }
    }>(server.baseUrl, 'POST', `${api}/requests/${clientRequest.id}/triage`, {})
    expect(triageRun.status).toBe(200)
    expect(triageRun.json.data?.assessment.recommendedDisposition).toBe(
      'change_order'
    )
    expect(triageRun.json.data?.request.disposition).toBe('pending')
    expect(triageRun.json.data?.request.decidedByUserId).toBeNull()
    expect(triageRun.json.data?.request.decidedAt).toBeNull()
    expect(state.approvals).toHaveLength(approvalCountBeforeAi)

    // D08: Agent caller cannot decide ClientRequest disposition
    const agentDispositionRes = await apiRequest<ClientRequestDto>(
      server.baseUrl,
      'POST',
      `${api}/requests/${clientRequest.id}/disposition`,
      { disposition: 'change_order' },
      {
        headers: {
          'x-actor-user-id': 'usr_bob',
          'x-issue-actor-type': 'agent',
        },
      }
    )
    expect(agentDispositionRes.status).toBe(403)
    expect(agentDispositionRes.json.error?.code).toBe('projects/forbidden')

    // Human decides disposition = 'change_order'
    const humanDispositionRes = await apiRequest<ClientRequestDto>(
      server.baseUrl,
      'POST',
      `${api}/requests/${clientRequest.id}/disposition`,
      { disposition: 'change_order' },
      { headers: { 'x-user-id': 'usr_bob' } }
    )
    expect(humanDispositionRes.status).toBe(200)
    expect(humanDispositionRes.json.data?.disposition).toBe('change_order')
    expect(humanDispositionRes.json.data?.decidedByUserId).toBe('usr_bob')

    // 10. Create ChangeOrder linked to ClientRequest + Issue ISSUE_CO_1
    const coCreate = await apiRequest<ChangeOrderDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/change-orders`,
      {
        fromBaselineId: baseline1.id,
        title: 'CO-1: Add Enterprise SAML SSO',
        clientRequestIds: [clientRequest.id],
        issueIds: [ISSUE_CO_1],
      }
    )
    expect(coCreate.status).toBe(201)
    const co1 = coCreate.json.data!
    expect(co1.key).toBe('CO-1')
    expect(co1.status).toBe('draft')

    // 11. AI Estimator rejects forbidden money fields & drafts non-monetary impact
    aiInjectBadEstimatorOutput = true
    const badEstimate = await apiRequest<unknown>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/${co1.id}/estimate`,
      {}
    )
    expect(badEstimate.status).toBe(502)
    expect(badEstimate.json.error?.code).toBe(
      'projects/customers-ai-invalid-output'
    )

    aiInjectBadEstimatorOutput = false
    const estRun = await apiRequest<{
      changeOrder: ChangeOrderDto
      promptChecksum: string
    }>(server.baseUrl, 'POST', `${api}/change-orders/${co1.id}/estimate`, {})
    expect(estRun.status).toBe(200)
    expect(estRun.json.data?.promptChecksum).toBe(ESTIMATOR_GUIDANCE_CHECKSUM)
    expect(estRun.json.data?.changeOrder.status).toBe('assessed')
    expect(estRun.json.data?.changeOrder.quoteId).toBeNull()
    expect(estRun.json.data?.changeOrder.impact.effortEstimate).toEqual({
      low: 16,
      high: 24,
      unit: 'hours',
      assumptions: 'Client supplies Okta SAML metadata within 3 business days.',
    })
    expect(aiPromptsSeen).toEqual([
      { kind: 'triage', prompt: TRIAGE_GUIDANCE_PROMPT },
      { kind: 'estimator', prompt: ESTIMATOR_GUIDANCE_PROMPT },
      { kind: 'estimator', prompt: ESTIMATOR_GUIDANCE_PROMPT },
    ])

    // 12. §5.3 / D07: Unapproved ChangeOrder blocks agent delegation of linked Issue ONLY
    const checkMixed = await apiRequest<DelegationAuthorizationResult>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/delegation-check`,
      { issueIds: [ISSUE_CO_1, ISSUE_UNRELATED] }
    )
    expect(checkMixed.status).toBe(200)
    expect(checkMixed.json.data?.authorized).toBe(false)
    expect(checkMixed.json.data?.blockedBy).toHaveLength(1)
    expect(checkMixed.json.data?.blockedBy[0].issueId).toBe(ISSUE_CO_1)

    const singleBlocked = await apiRequest<DelegationAuthorizationResult>(
      server.baseUrl,
      'GET',
      `${api}/issues/${ISSUE_CO_1}/delegation-authorization`
    )
    expect(singleBlocked.status).toBe(200)
    expect(singleBlocked.json.data?.authorized).toBe(false)

    const singleAllowed = await apiRequest<DelegationAuthorizationResult>(
      server.baseUrl,
      'GET',
      `${api}/issues/${ISSUE_UNRELATED}/delegation-authorization`
    )
    expect(singleAllowed.status).toBe(200)
    expect(singleAllowed.json.data?.authorized).toBe(true)

    const enforcedDelegation = await apiRequest<DelegationAuthorizationResult>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/delegation-check`,
      { issueIds: [ISSUE_CO_1], enforce: true }
    )
    expect(enforcedDelegation.status).toBe(422)
    expect(enforcedDelegation.json.error?.code).toBe(
      'projects/customers-change-order-unapproved'
    )

    await expect(
      assertIssuesAuthorizedForDelegation(TENANT_ID, [ISSUE_CO_1], { prisma })
    ).rejects.toMatchObject({
      code: 'projects/customers-change-order-unapproved',
    } satisfies Partial<CustomersDomainError>)

    // 13. Create Billing Quote on ChangeOrder (money lives in @876/billing, Cloud keeps quoteId only)
    const quoteRes = await apiRequest<{
      changeOrder: ChangeOrderDto
      quote: { id: string; billingProjectId: string | null }
    }>(server.baseUrl, 'POST', `${api}/change-orders/${co1.id}/quote`, {
      currency: 'USD',
      notes: 'Enterprise SAML SSO change order quote',
      lines: [
        {
          description: 'Implement Enterprise SAML 2.0 SSO & SCIM',
          quantity: 1,
          unitAmount: 350000,
        },
      ],
    })
    expect(quoteRes.status).toBe(201)
    const coQuote = quoteRes.json.data!.quote
    expect(coQuote.billingProjectId).toBe(billingProjectId)
    expect(quoteRes.json.data?.changeOrder.quoteId).toBe(coQuote.id)
    expect(billingFixture.createdBillingQuotes).toHaveLength(1)
    expect(billingFixture.createdBillingQuotes[0].params.billingProjectId).toBe(
      billingProjectId
    )
    assertNoForbiddenCloudFields(
      quoteRes.json.data?.changeOrder,
      'changeOrderAfterQuote'
    )

    // 14. Approval.subjectHash mismatch MUST be rejected after ChangeOrder mutation
    const coApr1Create = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals`,
      {
        subjectType: 'change_order',
        subjectId: co1.id,
        kind: 'client',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_bob' } }
    )
    expect(coApr1Create.status).toBe(201)
    const staleApproval = coApr1Create.json.data!

    const mutateCoRes = await apiRequest<ChangeOrderDto>(
      server.baseUrl,
      'PATCH',
      `${api}/change-orders/${co1.id}`,
      { title: 'CO-1: Add Enterprise SAML SSO + SCIM Provisioning' }
    )
    expect(mutateCoRes.status).toBe(200)
    const updatedCo1 = mutateCoRes.json.data!
    expect(updatedCo1.subjectHash).not.toBe(staleApproval.subjectHash)
    expect(updatedCo1.subjectHash).toBe(
      hashChangeOrderSubject({
        engagementId: engagement1.id,
        fromBaselineId: baseline1.id,
        title: updatedCo1.title,
        impact: updatedCo1.impact,
        quoteId: updatedCo1.quoteId,
        issueIds: updatedCo1.issueIds,
      })
    )

    const mismatchDecide = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals/${staleApproval.id}/decide`,
      {
        decision: 'approved',
        method: 'email',
        evidenceFileId: 'fil_co_stale',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_bob' } }
    )
    expect(mismatchDecide.status).toBe(409)
    expect(mismatchDecide.json.error?.code).toBe(
      'projects/customers-approval-hash-mismatch'
    )

    // Delegation remains blocked while ChangeOrder is still unapproved
    const stillBlockedIssue = await checkIssuesDelegationAuthorization(
      TENANT_ID,
      [ISSUE_CO_1],
      { prisma }
    )
    expect(stillBlockedIssue.authorized).toBe(false)

    // 15. Re-issue Approval against updated subjectHash & approve internally
    const coSentRes = await apiRequest<ChangeOrderDto>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/${co1.id}/transition`,
      { status: 'sent' }
    )
    expect(coSentRes.status).toBe(200)

    const coApr2Create = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals`,
      {
        subjectType: 'change_order',
        subjectId: co1.id,
        kind: 'client',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_bob' } }
    )
    expect(coApr2Create.status).toBe(201)
    const freshApproval = coApr2Create.json.data!
    expect(freshApproval.subjectHash).toBe(updatedCo1.subjectHash)

    const freshDecide = await apiRequest<ApprovalDto>(
      server.baseUrl,
      'POST',
      `${api}/approvals/${freshApproval.id}/decide`,
      {
        decision: 'approved',
        method: 'email',
        evidenceFileId: 'fil_co_signed_email',
        approverContactId: CONTACT_ID,
      },
      { headers: { 'x-actor-user-id': 'usr_bob' } }
    )
    expect(freshDecide.status).toBe(200)
    expect(freshDecide.json.data?.decision).toBe('approved')

    const coAfterApproval = await apiRequest<ChangeOrderDto>(
      server.baseUrl,
      'GET',
      `${api}/change-orders/${co1.id}`
    )
    expect(coAfterApproval.status).toBe(200)
    expect(coAfterApproval.json.data?.status).toBe('approved')

    // 16. Issue delegation is NOW authorized
    const unblockedDelegation = await apiRequest<DelegationAuthorizationResult>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/delegation-check`,
      { issueIds: [ISSUE_CO_1, ISSUE_UNRELATED], enforce: true }
    )
    expect(unblockedDelegation.status).toBe(200)
    expect(unblockedDelegation.json.data?.authorized).toBe(true)
    expect(unblockedDelegation.json.data?.blockedBy).toEqual([])

    const directAuth = await assertIssuesAuthorizedForDelegation(
      TENANT_ID,
      [ISSUE_CO_1],
      { prisma }
    )
    expect(directAuth.authorized).toBe(true)

    // 17. Promote ChangeOrder -> ScopeBaseline #2 while ScopeBaseline #1 remains untouched
    const promoteRes = await apiRequest<PromoteChangeOrderResult>(
      server.baseUrl,
      'POST',
      `${api}/change-orders/${co1.id}/promote-baseline`,
      { linkChangeOrderApproval: true }
    )
    expect(promoteRes.status).toBe(201)
    const baseline2 = promoteRes.json.data!.baseline
    expect(baseline2.sequence).toBe(2)
    expect(baseline2.approvalId).toBe(freshApproval.id)
    expect(baseline2.snapshot.priceReference.quoteId).toBe(coQuote.id)
    expect(baseline2.snapshot.requirements.map((r) => r.issueId)).toEqual([
      ISSUE_REQ_1,
      ISSUE_REQ_2,
      ISSUE_CO_1,
    ])
    expect(promoteRes.json.data?.changeOrder.toBaselineId).toBe(baseline2.id)

    // Verify original ScopeBaseline #1 snapshot & hashes are 100% preserved
    const b1Check = await apiRequest<ScopeBaselineDto>(
      server.baseUrl,
      'GET',
      `${api}/baselines/${baseline1.id}`
    )
    expect(b1Check.status).toBe(200)
    expect(b1Check.json.data?.sequence).toBe(1)
    expect(b1Check.json.data?.approvalId).toBe(baseline1Approval.id)
    expect(b1Check.json.data?.contentHash).toBe(baseline1ContentHashFrozen)
    expect(b1Check.json.data?.subjectHash).toBe(baseline1SubjectHashFrozen)
    expect(b1Check.json.data?.snapshot).toEqual(baseline1SnapshotFrozen)

    // 18. Engagement -> closed now succeeds (no pending ClientRequests remain)
    const closeRes = await apiRequest<EngagementDto>(
      server.baseUrl,
      'POST',
      `${api}/engagements/${engagement1.id}/transition`,
      { status: 'closed' }
    )
    expect(closeRes.status).toBe(200)
    expect(closeRes.json.data?.status).toBe('closed')

    // 19. Verify Cloud persistence contains zero money/version fields
    assertNoForbiddenCloudFields(
      {
        engagements: state.engagements,
        clientRequests: state.clientRequests,
        scopeBaselines: state.scopeBaselines,
        changeOrders: state.changeOrders,
        approvals: state.approvals,
      },
      'cloudState'
    )
  })
})
