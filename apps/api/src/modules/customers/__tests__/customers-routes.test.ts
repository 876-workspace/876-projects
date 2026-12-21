import express from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { prisma as hostPrisma } from '../../../db/index.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import { createCustomersApiRouter } from '../extension.js'
import { createFakeBilling, createFakePrisma } from './test-helpers.js'

afterEach(() => {
  vi.restoreAllMocks()
})

function createHarness(options?: {
  gate?: (...modules: string[]) => express.RequestHandler
  authorizeScope?: CustomersRouterHelpers['authorizeProjectsScope']
  gates?: Parameters<typeof createCustomersApiRouter>[0]['gates']
  sessionPermissions?: string[]
  organizationRole?: 'admin' | 'member'
}) {
  const { prisma, state } = createFakePrisma({
    tenants: [{ id: 'ten_a', organizationId: 'org_a' }],
    projects: [
      {
        id: 'prj_a1',
        tenantId: 'ten_a',
        name: 'Portal Build',
        key: 'PORTAL',
        archivedAt: null,
      },
    ],
  })
  const { billing, createdBillingProjects, createdBillingQuotes } =
    createFakeBilling({
      customersByOrg: {
        org_a: [
          {
            object: 'customer',
            id: 'cus_acme',
            customerType: 'CORE_ORGANIZATION',
            customerKind: 'BUSINESS',
            organizationId: 'org_acme',
            userId: null,
            externalReference: null,
            name: 'Acme Corporation',
            organizationName: 'Acme Corporation',
            email: 'ops@acme.test',
            phone: null,
            workPhone: null,
            defaultCurrency: 'USD',
            status: 'ACTIVE',
            primaryContact: {
              object: 'contact',
              id: 'cnt_acme',
              userId: null,
              salutation: null,
              firstName: 'Ada',
              lastName: 'Lovelace',
              email: 'ada@acme.test',
              workPhone: null,
              mobilePhone: null,
              isPrimary: true,
            },
          },
        ],
      },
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

  const extension = createCustomersApiRouter({
    billing,
    prisma,
    gates: options?.gates,
  })
  const app = express()
  if (options?.sessionPermissions) {
    app.use((_req, res, next) => {
      res.locals.session = {
        userId: 'usr_reader',
        organizationId: 'org_a',
        membershipId: 'mem_reader',
        memberType: 'member',
        organizationRole: options.organizationRole ?? 'admin',
        permissions: options.sessionPermissions,
      }
      next()
    })
  }
  app.use(
    '/v1/organizations/:organizationId/x/customers',
    extension.create(helpers)
  )

  return {
    app,
    state,
    requireModules,
    authorizeProjectsScope,
    createdBillingProjects,
    createdBillingQuotes,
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

describe('Customers API router & module gates', () => {
  it('denies engagement creation when a linked project grants read access only', async () => {
    const { app, state } = createHarness({
      sessionPermissions: ['projects.view', 'projects.edit'],
      organizationRole: 'member',
    })
    vi.spyOn(hostPrisma.tenant, 'findUnique').mockResolvedValue({
      id: 'ten_a',
    } as never)
    vi.spyOn(hostPrisma.project, 'findFirst').mockResolvedValue({
      id: 'prj_a1',
      tenantId: 'ten_a',
      visibility: 'private',
    } as never)
    vi.spyOn(hostPrisma.projectMember, 'findMany').mockResolvedValue([
      { role: 'viewer' } as never,
    ])

    const response = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/engagements',
      {
        billingCustomerId: 'cus_acme',
        name: 'Portal launch',
        ownerUserId: 'usr_reader',
        projects: [{ projectId: 'prj_a1' }],
      }
    )

    expect(response.status, JSON.stringify(response.body)).toBe(403)
    expect(response.body).toMatchObject({
      data: null,
      error: { code: 'projects/forbidden' },
    })
    expect(state.engagements).toEqual([])
  })

  it('denies engagement creation when any linked project is outside the tenant', async () => {
    const { app, state } = createHarness({
      sessionPermissions: ['projects.view', 'projects.edit'],
    })
    vi.spyOn(hostPrisma.tenant, 'findUnique').mockResolvedValue({
      id: 'ten_a',
    } as never)
    const findProject = vi
      .spyOn(hostPrisma.project, 'findFirst')
      .mockResolvedValueOnce({
        id: 'prj_a1',
        tenantId: 'ten_a',
        visibility: 'organization',
      } as never)
      .mockResolvedValueOnce(null)
    vi.spyOn(hostPrisma.project, 'findUnique').mockResolvedValue(null)

    const response = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/engagements',
      {
        billingCustomerId: 'cus_acme',
        name: 'Portal launch',
        ownerUserId: 'usr_reader',
        projects: [{ projectId: 'prj_a1' }, { projectId: 'prj_other_tenant' }],
      }
    )

    expect(response.status, JSON.stringify(response.body)).toBe(404)
    expect(response.body).toMatchObject({
      data: null,
      error: { code: 'projects/project-not-found' },
    })
    expect(findProject).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'ten_a', id: 'prj_other_tenant' },
      })
    )
    expect(state.engagements).toEqual([])
  })

  it('denies an approval write from an attested read-only user', async () => {
    const { app } = createHarness({ sessionPermissions: ['projects.view'] })
    const result = await request(
      app,
      'POST',
      '/v1/organizations/org_a/x/customers/approvals',
      {}
    )
    expect(result.status).toBe(403)
    expect(result.body).toMatchObject({ error: { code: 'projects/forbidden' } })
  })
  it('gates every route with helpers.requireModules("customers")', async () => {
    const { app, requireModules } = createHarness({
      gate:
        (...modules) =>
        (_req, res) => {
          res.status(403).json({
            data: null,
            error: {
              code: 'projects/module-disabled',
              message: 'This module is not enabled for the organization.',
              details: { modules },
            },
          })
        },
    })

    expect(requireModules).toHaveBeenCalledWith('customers')
    const base = '/v1/organizations/org_a/x/customers'

    const routes: Array<[string, string]> = [
      ['POST', '/bootstrap'],
      ['GET', '/customers'],
      ['GET', '/customers/cus_acme'],
      ['GET', '/customer-links'],
      ['GET', '/projects/prj_a1/customers'],
      ['POST', '/projects/prj_a1/customers'],
      ['PATCH', '/projects/prj_a1/customers/cpl_1'],
      ['DELETE', '/projects/prj_a1/customers/cpl_1'],
      ['GET', '/engagements'],
      ['POST', '/engagements'],
      ['GET', '/engagements/eng_1'],
      ['PATCH', '/engagements/eng_1'],
      ['POST', '/engagements/eng_1/transition'],
      ['GET', '/engagements/eng_1/close-readiness'],
      ['GET', '/engagements/eng_1/handover'],
      ['POST', '/engagements/eng_1/handover/initialize'],
      ['POST', '/engagements/eng_1/handover/items'],
      ['PATCH', '/handover/items/hvc_1'],
      ['DELETE', '/handover/items/hvc_1'],
      ['GET', '/renewals'],
      ['GET', '/engagements/eng_1/renewals'],
      ['GET', '/engagements/eng_1/changelog'],
      ['GET', '/engagements/eng_1/projects'],
      ['POST', '/engagements/eng_1/projects'],
      ['DELETE', '/engagements/eng_1/projects/prj_a1'],
      ['GET', '/deliverables'],
      ['GET', '/engagements/eng_1/deliverables'],
      ['POST', '/engagements/eng_1/deliverables'],
      ['GET', '/deliverables/dlv_1'],
      ['PATCH', '/deliverables/dlv_1'],
      ['POST', '/deliverables/dlv_1/transition'],
      ['GET', '/document-register'],
      ['POST', '/document-register'],
      ['GET', '/document-register/dre_1'],
      ['PATCH', '/document-register/dre_1'],
      ['DELETE', '/document-register/dre_1'],
    ]

    for (const [method, path] of routes) {
      const response = await request(app, method, base + path)
      expect(response.status).toBe(403)
      expect(response.body).toMatchObject({
        data: null,
        error: {
          code: 'projects/module-disabled',
          details: { modules: ['customers'] },
        },
      })
    }
  })

  it('rejects requests when authorizeProjectsScope denies access', async () => {
    const { app: unauthApp } = createHarness({
      authorizeScope: async () => ({ ok: false, reason: 'unauthorized' }),
    })
    const res401 = await request(
      unauthApp,
      'GET',
      '/v1/organizations/org_a/x/customers/customers'
    )
    expect(res401.status).toBe(401)
    expect(res401.body).toMatchObject({
      data: null,
      error: { code: 'projects/unauthorized' },
    })

    const { app: forbiddenApp } = createHarness({
      authorizeScope: async () => ({ ok: false, reason: 'forbidden' }),
    })
    const res403 = await request(
      forbiddenApp,
      'GET',
      '/v1/organizations/org_a/x/customers/engagements'
    )
    expect(res403.status).toBe(403)
    expect(res403.body).toMatchObject({
      data: null,
      error: { code: 'projects/forbidden' },
    })
  })

  it('allows operator-read on GET reads and rejects operator-read on Customers write routes with 403', async () => {
    const { app: baseApp } = createHarness()
    const readOnlyApp = express()
    readOnlyApp.use((_req, res, next) => {
      res.locals.projectsAuth = { role: 'operator-read' }
      next()
    })
    readOnlyApp.use(baseApp)

    const base = '/v1/organizations/org_a/x/customers'
    const getEngagements = await request(
      readOnlyApp,
      'GET',
      `${base}/engagements`
    )
    expect(getEngagements.status).toBe(200)

    const getRequests = await request(readOnlyApp, 'GET', `${base}/requests`)
    expect(getRequests.status).toBe(200)

    const getChangeOrders = await request(
      readOnlyApp,
      'GET',
      `${base}/change-orders`
    )
    expect(getChangeOrders.status).toBe(200)

    const getRenewals = await request(readOnlyApp, 'GET', `${base}/renewals`)
    expect(getRenewals.status).toBe(200)

    const getCloseReadiness = await request(
      readOnlyApp,
      'GET',
      `${base}/engagements/eng_missing/close-readiness`
    )
    expect(getCloseReadiness.status).toBe(404)

    const writeRoutes: Array<[string, string, unknown]> = [
      ['POST', '/engagements', {}],
      ['POST', '/requests', {}],
      ['POST', '/engagements/eng_1/baselines', {}],
      ['POST', '/engagements/eng_1/change-orders', {}],
      ['POST', '/engagements/eng_1/handover/initialize', {}],
      ['POST', '/engagements/eng_1/handover/items', {}],
      ['PATCH', '/handover/items/hvc_1', {}],
      ['DELETE', '/handover/items/hvc_1', undefined],
    ]
    for (const [method, path, payload] of writeRoutes) {
      const writeRes = await request(
        readOnlyApp,
        method,
        `${base}${path}`,
        payload
      )
      expect(writeRes.status).toBe(403)
      expect(writeRes.body).toMatchObject({
        data: null,
        error: { code: 'projects/forbidden' },
      })
    }
  })

  it('does not expose routes outside /v1/organizations/:organizationId/x/customers', async () => {
    const { app } = createHarness()
    const res = await request(app, 'GET', '/v1/organizations/org_a/customers')
    expect(res.status).toBe(404)
  })

  it('serves end-to-end HTTP customer link, engagement, and bootstrap calls', async () => {
    const { app, state } = createHarness()
    const base = '/v1/organizations/org_a/x/customers'

    const boot = await request(app, 'POST', `${base}/bootstrap`)
    expect(boot.status).toBe(200)
    expect(boot.body).toMatchObject({
      data: {
        object: 'projects.customers-bootstrap',
        tenantId: 'ten_a',
        requirementWorkItemType: {
          key: 'requirement',
          name: 'Requirement',
          created: true,
        },
      },
      error: null,
    })

    const createdLink = await request(
      app,
      'POST',
      `${base}/projects/prj_a1/customers`,
      {
        billingCustomerId: 'cus_acme',
        role: 'primary',
      }
    )
    expect(createdLink.status).toBe(201)
    expect(createdLink.body).toMatchObject({
      data: {
        object: 'projects.customer-project-link',
        billingCustomerId: 'cus_acme',
        projectId: 'prj_a1',
        role: 'primary',
        isPrimary: true,
        customer: { name: 'Acme Corporation' },
      },
      error: null,
    })

    const createdEngagement = await request(
      app,
      'POST',
      `${base}/engagements`,
      {
        billingCustomerId: 'cus_acme',
        name: 'Customer Portal Launch',
        type: 'build',
        ownerUserId: 'usr_owner',
        projects: [{ projectId: 'prj_a1', role: 'primary' }],
      }
    )
    expect(createdEngagement.status).toBe(201)
    expect(createdEngagement.body).toMatchObject({
      data: {
        object: 'projects.engagement',
        number: 1,
        key: 'ENG-1',
        status: 'inquiry',
        name: 'Customer Portal Launch',
        billingCustomerId: 'cus_acme',
      },
      error: null,
    })

    const invalidJump = await request(
      app,
      'POST',
      `${base}/engagements/${state.engagements[0].id}/transition`,
      { status: 'active' }
    )
    expect(invalidJump.status).toBe(422)
    expect(invalidJump.body).toMatchObject({
      data: null,
      error: { code: 'projects/customers-invalid-transition' },
    })

    const badBody = await request(app, 'POST', `${base}/engagements`, {
      name: '',
      billingCustomerId: 'cus_acme',
      ownerUserId: 'usr_owner',
    })
    expect(badBody.status).toBe(400)
    expect(badBody.body).toMatchObject({
      data: null,
      error: { code: 'projects/invalid-request' },
    })
  })

  it('serves close-readiness, mounted handover/renewals/changelog routes, and enforces close gates over HTTP without Billing writes', async () => {
    const { app, state, createdBillingProjects, createdBillingQuotes } =
      createHarness({
        gates: { hasApprovedScopeBaseline: async () => true },
      })
    const base = '/v1/organizations/org_a/x/customers'

    const created = await request(app, 'POST', `${base}/engagements`, {
      billingCustomerId: 'cus_acme',
      name: 'HTTP Close Flow',
      type: 'build',
      status: 'proposed',
      ownerUserId: 'usr_owner',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(created.status).toBe(201)
    const engagementId = (created.body.data as { id: string }).id

    await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      {
        status: 'agreed',
      }
    )
    await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      {
        status: 'active',
      }
    )

    const activeReadiness = await request(
      app,
      'GET',
      `${base}/engagements/${engagementId}/close-readiness`
    )
    expect(activeReadiness.status).toBe(200)
    expect(activeReadiness.body).toMatchObject({
      data: {
        object: 'projects.engagement-close-readiness',
        engagementId,
        currentStatus: 'active',
        canClose: false,
        blockingReasons: [{ code: 'invalid_status', count: 1 }],
      },
      error: null,
    })

    // Deliver engagement and seed one pending request, one unaccepted deliverable,
    // and one required handover item initialized via mounted handover route
    await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      {
        status: 'delivered',
      }
    )
    await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      {
        status: 'aftercare',
      }
    )

    state.clientRequests.push({
      id: 'req_http_1',
      tenantId: 'ten_a',
      number: 1,
      billingCustomerId: 'cus_acme',
      crmRequestId: null,
      subject: 'Late tweak',
      body: 'Need check',
      requesterContactId: null,
      engagementId,
      projectId: 'prj_a1',
      classification: 'defect',
      disposition: 'pending',
      duplicateOfId: null,
      changeOrderId: null,
      aiAssessment: null,
      decidedByUserId: null,
      decidedAt: null,
      createdAt: 100n,
      updatedAt: 100n,
    })

    const createdDeliverable = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/deliverables`,
      {
        projectId: 'prj_a1',
        name: 'Final Bundle',
        description: 'Built bundle',
      }
    )
    expect(createdDeliverable.status).toBe(201)
    const deliverableId = (createdDeliverable.body.data as { id: string }).id

    const createdHandover = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/handover/items`,
      {
        category: 'repo_transfer',
        title: 'Transfer GitHub Org',
        required: true,
      }
    )
    expect(createdHandover.status).toBe(201)
    const handoverItemId = (createdHandover.body.data as { id: string }).id

    const blockedReadiness = await request(
      app,
      'GET',
      `${base}/engagements/${engagementId}/close-readiness`
    )
    expect(blockedReadiness.status).toBe(200)
    expect(blockedReadiness.body).toMatchObject({
      data: {
        currentStatus: 'aftercare',
        canClose: false,
        blockingReasons: [
          { code: 'pending_requests', count: 1 },
          { code: 'unaccepted_deliverables', count: 1 },
          { code: 'incomplete_handover', count: 1 },
        ],
      },
      error: null,
    })

    // Close fails with pending requests first, then on unaccepted deliverable, then on incomplete handover
    const blockedByRequest = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      { status: 'closed' }
    )
    expect(blockedByRequest.status).toBe(422)
    expect(blockedByRequest.body).toMatchObject({
      data: null,
      error: {
        code: 'projects/customers-pending-requests',
      },
    })

    state.clientRequests[0].disposition = 'in_scope'
    const blockedByDlv = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      { status: 'closed' }
    )
    expect(blockedByDlv.status).toBe(422)
    expect(blockedByDlv.body).toMatchObject({
      data: null,
      error: {
        code: 'projects/customers-unaccepted-deliverables',
      },
    })

    await request(
      app,
      'POST',
      `${base}/deliverables/${deliverableId}/transition`,
      {
        status: 'in_progress',
      }
    )
    await request(
      app,
      'POST',
      `${base}/deliverables/${deliverableId}/transition`,
      {
        status: 'ready_for_review',
      }
    )
    const directAccept = await request(
      app,
      'POST',
      `${base}/deliverables/${deliverableId}/transition`,
      {
        status: 'accepted',
      }
    )
    expect(directAccept.status).toBe(422)
    expect(directAccept.body).toMatchObject({
      data: null,
      error: {
        code: 'projects/customers-deliverable-approval-required',
      },
    })
    // Record deliverable acceptance on state (normally completed via Approval decision)
    state.deliverables[0].status = 'accepted'

    const blockedByHandover = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      { status: 'closed' }
    )
    expect(blockedByHandover.status).toBe(422)
    expect(blockedByHandover.body).toMatchObject({
      data: null,
      error: {
        code: 'projects/customers-handover-incomplete',
      },
    })

    const completedHandover = await request(
      app,
      'PATCH',
      `${base}/handover/items/${handoverItemId}`,
      { status: 'completed' }
    )
    expect(completedHandover.status).toBe(200)

    const readyCheck = await request(
      app,
      'GET',
      `${base}/engagements/${engagementId}/close-readiness`
    )
    expect(readyCheck.status).toBe(200)
    expect(readyCheck.body).toMatchObject({
      data: {
        canClose: true,
        blockingReasons: [],
      },
      error: null,
    })

    const billingProjectsBeforeClose = createdBillingProjects.length
    const billingQuotesBeforeClose = createdBillingQuotes.length
    const closedRes = await request(
      app,
      'POST',
      `${base}/engagements/${engagementId}/transition`,
      { status: 'closed' }
    )
    expect(closedRes.status).toBe(200)
    expect(closedRes.body).toMatchObject({
      data: { id: engagementId, status: 'closed' },
      error: null,
    })
    expect(createdBillingProjects).toHaveLength(billingProjectsBeforeClose)
    expect(createdBillingQuotes).toHaveLength(billingQuotesBeforeClose)

    const changelogRes = await request(
      app,
      'GET',
      `${base}/engagements/${engagementId}/changelog`
    )
    expect(changelogRes.status).toBe(200)

    const renewalsRes = await request(
      app,
      'GET',
      `${base}/engagements/${engagementId}/renewals`
    )
    expect(renewalsRes.status).toBe(200)
  })
})
