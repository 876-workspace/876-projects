import { describe, expect, it, vi } from 'vitest'

import {
  createCustomersService,
  type CustomersTransitionGates,
} from '../customers.service.js'
import { ensureRequirementWorkItemType } from '../requirement-seed.js'
import {
  createFakeBilling,
  createFakePrisma,
  FakePrismaUniqueError,
} from './test-helpers.js'

function setupMultiTenantFixture(gates?: CustomersTransitionGates) {
  const db = createFakePrisma({
    tenants: [
      { id: 'ten_a', organizationId: 'org_a' },
      { id: 'ten_b', organizationId: 'org_b' },
    ],
    projects: [
      {
        id: 'prj_a1',
        tenantId: 'ten_a',
        name: 'Web Storefront',
        key: 'WEB',
        archivedAt: null,
      },
      {
        id: 'prj_a2',
        tenantId: 'ten_a',
        name: 'Mobile App',
        key: 'MOB',
        archivedAt: null,
      },
      {
        id: 'prj_b1',
        tenantId: 'ten_b',
        name: 'Tenant B Core',
        key: 'TBC',
        archivedAt: null,
      },
    ],
  })

  const billingMock = createFakeBilling({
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
          email: 'billing@acme.test',
          phone: '+1-555-0100',
          workPhone: null,
          defaultCurrency: 'EUR',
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
        {
          object: 'customer',
          id: 'cus_beta',
          customerType: 'EXTERNAL',
          customerKind: 'BUSINESS',
          organizationId: null,
          userId: null,
          externalReference: null,
          name: 'Beta Partners',
          organizationName: 'Beta Partners',
          email: 'ap@beta.test',
          phone: null,
          workPhone: null,
          defaultCurrency: 'USD',
          status: 'ACTIVE',
          primaryContact: null,
        },
      ],
      org_b: [
        {
          object: 'customer',
          id: 'cus_tenant_b',
          customerType: 'EXTERNAL',
          customerKind: 'BUSINESS',
          organizationId: null,
          userId: null,
          externalReference: null,
          name: 'Tenant B Client',
          organizationName: 'Tenant B Client',
          email: 'client@b.test',
          phone: null,
          workPhone: null,
          defaultCurrency: 'GBP',
          status: 'ACTIVE',
          primaryContact: null,
        },
      ],
    },
  })

  const service = createCustomersService({
    billing: billingMock.billing,
    prisma: db.prisma,
    gates,
  })

  return { db, billingMock, service }
}

describe('Customers API service & repository', () => {
  it('supports one customer with two projects + two engagements, and one engagement spanning two projects', async () => {
    const { service, db } = setupMultiTenantFixture()

    const linkWeb = await service.linkProjectCustomer('org_a', 'prj_a1', {
      billingCustomerId: 'cus_acme',
      role: 'primary',
    })
    const linkMobile = await service.linkProjectCustomer('org_a', 'prj_a2', {
      billingCustomerId: 'cus_acme',
      role: 'sponsor',
    })
    expect(linkWeb.error).toBeNull()
    expect(linkWeb.data?.isPrimary).toBe(true)
    expect(linkMobile.error).toBeNull()
    expect(linkMobile.data?.isPrimary).toBe(false)

    // First engagement covers one project
    const eng1 = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Discovery & Architecture',
      type: 'discovery',
      ownerUserId: 'usr_lead',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(eng1.error).toBeNull()
    expect(eng1.data).toMatchObject({
      number: 1,
      key: 'ENG-1',
      status: 'inquiry',
    })

    // Second engagement spans BOTH prj_a1 and prj_a2
    const eng2 = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Omnichannel Rebuild',
      type: 'build',
      ownerUserId: 'usr_lead',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(eng2.error).toBeNull()
    expect(eng2.data?.number).toBe(2)
    expect(eng2.data?.key).toBe('ENG-2')

    const linkedSecondProject = await service.linkEngagementProject(
      'org_a',
      eng2.data!.id,
      { projectId: 'prj_a2', role: 'affected' }
    )
    expect(linkedSecondProject.error).toBeNull()
    expect(linkedSecondProject.data).toMatchObject({
      projectId: 'prj_a2',
      role: 'affected',
    })

    // Query engagements filtered by either project returns the spanning engagement
    const byMobile = await service.listEngagements('org_a', {
      projectId: 'prj_a2',
      limit: 50,
      offset: 0,
    })
    expect(byMobile.error).toBeNull()
    expect(byMobile.data?.items).toHaveLength(1)
    expect(byMobile.data?.items[0].id).toBe(eng2.data!.id)
    expect(byMobile.data?.items[0].projects.map((p) => p.projectId)).toEqual([
      'prj_a1',
      'prj_a2',
    ])

    // Customer detail combines live Billing data + 2 project links + 2 engagements
    const customerDetail = await service.getCustomer('org_a', 'cus_acme')
    expect(customerDetail.error).toBeNull()
    expect(customerDetail.data).toMatchObject({
      id: 'cus_acme',
      name: 'Acme Corporation',
      projectLinkCount: 2,
      engagementCount: 2,
      activeEngagementCount: 0,
    })
    expect(customerDetail.data?.projectLinks).toHaveLength(2)
    expect(customerDetail.data?.engagements).toHaveLength(2)

    // Verify no customer PII or money persisted on Projects DB models
    const storedEng = db.state.engagements[0]
    expect(storedEng).not.toHaveProperty('name', 'Acme Corporation')
    expect(storedEng).not.toHaveProperty('email')
    expect(storedEng).not.toHaveProperty('fixedFeeMinor')
  })

  it('enforces single primary customer per (tenantId, projectId) with 409 conflict', async () => {
    const { service, db } = setupMultiTenantFixture()

    const primary1 = await service.linkProjectCustomer('org_a', 'prj_a1', {
      billingCustomerId: 'cus_acme',
      role: 'primary',
    })
    expect(primary1.error).toBeNull()

    // Duplicate primary for same project rejected
    const primary2 = await service.linkProjectCustomer('org_a', 'prj_a1', {
      billingCustomerId: 'cus_beta',
      isPrimary: true,
    })
    expect(primary2.data).toBeNull()
    expect(primary2.error?.code).toBe('projects/customers-primary-conflict')
    expect(primary2.error?.httpStatus).toBe(409)

    // Secondary sponsor link succeeds
    const sponsor = await service.linkProjectCustomer('org_a', 'prj_a1', {
      billingCustomerId: 'cus_beta',
      role: 'sponsor',
    })
    expect(sponsor.error).toBeNull()
    expect(sponsor.data?.isPrimary).toBe(false)

    // Promoting sponsor while primary exists returns 409 primary conflict
    const promoteConflict = await service.updateProjectCustomerLink(
      'org_a',
      'prj_a1',
      sponsor.data!.id,
      { isPrimary: true }
    )
    expect(promoteConflict.data).toBeNull()
    expect(promoteConflict.error?.code).toBe('projects/customers-primary-conflict')

    // Removing primary lets sponsor be promoted to primary
    const removed = await service.unlinkProjectCustomer(
      'org_a',
      'prj_a1',
      primary1.data!.id
    )
    expect(removed.error).toBeNull()

    const promoted = await service.updateProjectCustomerLink(
      'org_a',
      'prj_a1',
      sponsor.data!.id,
      { role: 'primary' }
    )
    expect(promoted.error).toBeNull()
    expect(promoted.data?.isPrimary).toBe(true)

    // Simulate concurrent DB unique index failure P2002 on partial primary index
    vi.spyOn(db.prisma.customerProjectLink, 'create').mockRejectedValueOnce(
      new FakePrismaUniqueError(
        'duplicate key value violates unique constraint "projects_customer_project_links_one_primary_idx"',
        ['tenant_id', 'project_id']
      )
    )
    const raceConflict = await service.linkProjectCustomer('org_a', 'prj_a2', {
      billingCustomerId: 'cus_acme',
      role: 'primary',
    })
    expect(raceConflict.data).toBeNull()
    expect(raceConflict.error?.code).toBe('projects/customers-primary-conflict')
  })

  it('enforces strict tenant isolation across reads, links, engagements, and mutations', async () => {
    const { service } = setupMultiTenantFixture()

    const linkA = await service.linkProjectCustomer('org_a', 'prj_a1', {
      billingCustomerId: 'cus_acme',
      role: 'primary',
    })
    const engA = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Tenant A Engagement',
      type: 'build',
      ownerUserId: 'usr_a',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    const engB = await service.createEngagement('org_b', {
      billingCustomerId: 'cus_tenant_b',
      name: 'Tenant B Engagement',
      type: 'build',
      ownerUserId: 'usr_b',
      projects: [{ projectId: 'prj_b1', role: 'primary' }],
    })

    // Tenant B restarts its own ENG-1 sequence cleanly
    expect(engA.data?.key).toBe('ENG-1')
    expect(engB.data?.key).toBe('ENG-1')

    // Tenant B cannot inspect, link, update, or delete Tenant A's project or links
    const foreignProjectList = await service.listProjectCustomers(
      'org_b',
      'prj_a1'
    )
    expect(foreignProjectList.error?.code).toBe(
      'projects/customers-project-not-found'
    )

    const foreignLinkAttempt = await service.linkProjectCustomer(
      'org_b',
      'prj_a1',
      {
        billingCustomerId: 'cus_tenant_b',
        role: 'primary',
      }
    )
    expect(foreignLinkAttempt.error?.code).toBe(
      'projects/customers-project-not-found'
    )

    const foreignUpdateLink = await service.updateProjectCustomerLink(
      'org_b',
      'prj_b1',
      linkA.data!.id,
      { role: 'sponsor', isPrimary: false }
    )
    expect(foreignUpdateLink.error?.code).toBe(
      'projects/customers-link-not-found'
    )

    const foreignDeleteLink = await service.unlinkProjectCustomer(
      'org_b',
      'prj_b1',
      linkA.data!.id
    )
    expect(foreignDeleteLink.error?.code).toBe(
      'projects/customers-link-not-found'
    )

    // Tenant B cannot read, update, or transition Tenant A's engagement
    const foreignEngRead = await service.getEngagement('org_b', engA.data!.id)
    expect(foreignEngRead.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )

    const foreignEngUpdate = await service.updateEngagement(
      'org_b',
      engA.data!.id,
      { name: 'Hijacked' }
    )
    expect(foreignEngUpdate.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )

    const foreignEngTransition = await service.transitionEngagement(
      'org_b',
      engA.data!.id,
      { status: 'discovery' }
    )
    expect(foreignEngTransition.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )

    // Tenant B cannot link Tenant A's project into Tenant B's engagement
    const foreignEngProjectLink = await service.linkEngagementProject(
      'org_b',
      engB.data!.id,
      { projectId: 'prj_a1', role: 'affected' }
    )
    expect(foreignEngProjectLink.error?.code).toBe(
      'projects/customers-project-not-found'
    )

    // Tenant B customer links list never leaks Tenant A rows
    const linksB = await service.listCustomerLinks('org_b', {
      limit: 50,
      offset: 0,
    })
    expect(linksB.error).toBeNull()
    expect(linksB.data?.items).toEqual([])
  })

  it('enforces §5.3 transitions, BillingProject creation on proposed+, baseline gate on active, and pending requests gate on closed', async () => {
    let approvedBaseline = false
    let pendingRequests = true

    const hasApprovedScopeBaseline = vi.fn(async () => approvedBaseline)
    const hasPendingClientRequests = vi.fn(async () => pendingRequests)

    const { service, billingMock } = setupMultiTenantFixture({
      hasApprovedScopeBaseline,
      hasPendingClientRequests,
    })

    // Reject creating directly in active without approved baseline
    const directActive = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Direct Active Attempt',
      type: 'build',
      status: 'active',
      ownerUserId: 'usr_a',
    })
    expect(directActive.error?.code).toBe('projects/customers-baseline-required')

    const created = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Enterprise Rollout',
      type: 'build',
      ownerUserId: 'usr_a',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(created.error).toBeNull()
    const engagementId = created.data!.id
    expect(created.data?.billingProjectId).toBeNull()

    // Invalid jump inquiry -> active blocked
    const jumpToActive = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'active' }
    )
    expect(jumpToActive.error?.code).toBe('projects/customers-invalid-transition')

    // inquiry -> discovery succeeds without BillingProject
    const discovery = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'discovery' }
    )
    expect(discovery.error).toBeNull()
    expect(discovery.data?.status).toBe('discovery')
    expect(discovery.data?.billingProjectId).toBeNull()

    // discovery -> proposed ensures BillingProject created in Billing with customer currency (EUR)
    const proposed = await service.transitionEngagement('org_a', engagementId, {
      status: 'proposed',
      billingBasis: 'fixed',
    })
    expect(proposed.error).toBeNull()
    expect(proposed.data?.status).toBe('proposed')
    expect(proposed.data?.billingProjectId).toBe('bprj_1')
    expect(billingMock.createdBillingProjects).toHaveLength(1)
    expect(billingMock.createdBillingProjects[0].project).toMatchObject({
      customerId: 'cus_acme',
      billingBasis: 'fixed',
      currency: 'EUR',
      status: 'active',
    })

    // proposed -> agreed keeps existing BillingProject
    const agreed = await service.transitionEngagement('org_a', engagementId, {
      status: 'agreed',
    })
    expect(agreed.error).toBeNull()
    expect(agreed.data?.billingProjectId).toBe('bprj_1')
    expect(billingMock.createdBillingProjects).toHaveLength(1)

    // agreed -> active blocked while ScopeBaseline is NOT approved
    const blockedActive = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'active' }
    )
    expect(blockedActive.error?.code).toBe(
      'projects/customers-baseline-required'
    )
    expect(hasApprovedScopeBaseline).toHaveBeenCalledWith('ten_a', engagementId)

    // Approve baseline -> active succeeds and sets startsAt
    approvedBaseline = true
    const activated = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'active' }
    )
    expect(activated.error).toBeNull()
    expect(activated.data?.status).toBe('active')
    expect(typeof activated.data?.startsAt).toBe('number')

    // active -> delivered
    const delivered = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'delivered' }
    )
    expect(delivered.error).toBeNull()
    expect(delivered.data?.status).toBe('delivered')
    expect(typeof delivered.data?.completedAt).toBe('number')

    // delivered -> aftercare -> closed blocked while pending requests exist
    const aftercare = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'aftercare' }
    )
    expect(aftercare.error).toBeNull()

    const blockedClose = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'closed' }
    )
    expect(blockedClose.error?.code).toBe(
      'projects/customers-pending-requests'
    )
    expect(hasPendingClientRequests).toHaveBeenCalledWith('ten_a', engagementId)

    // Resolve pending requests -> closed succeeds
    pendingRequests = false
    const closed = await service.transitionEngagement('org_a', engagementId, {
      status: 'closed',
    })
    expect(closed.error).toBeNull()
    expect(closed.data?.status).toBe('closed')

    // Closed cannot reopen cleanly
    const reopen = await service.transitionEngagement('org_a', engagementId, {
      status: 'active',
    })
    expect(reopen.error?.code).toBe('projects/customers-invalid-transition')
  })

  it('rejects active transitions by default when no §5.3 baseline gate is wired', async () => {
    const { service } = setupMultiTenantFixture()
    const created = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Default Gate Check',
      type: 'consulting',
      status: 'proposed',
      ownerUserId: 'usr_a',
    })
    expect(created.error).toBeNull()

    await service.transitionEngagement('org_a', created.data!.id, {
      status: 'agreed',
    })
    const activeAttempt = await service.transitionEngagement(
      'org_a',
      created.data!.id,
      { status: 'active' }
    )
    expect(activeAttempt.error?.code).toBe(
      'projects/customers-baseline-required'
    )
    expect(activeAttempt.error?.httpStatus).toBe(422)
  })

  it('idempotently seeds the requirement work item type (Phase 02d)', async () => {
    const { db, service } = setupMultiTenantFixture({
      hasApprovedScopeBaseline: async () => false,
      hasPendingClientRequests: async () => false,
    })

    // Seed an existing preset type at position 3 so requirement takes position 4
    db.state.workItemTypes.push({
      id: 'wit_feature',
      tenantId: 'ten_a',
      key: 'feature',
      name: 'Feature',
      iconKey: 'layers',
      color: '#7c3aed',
      hierarchyLevel: 2,
      description: null,
      isDefault: false,
      position: 3,
      archivedAt: null,
      createdAt: 1700000000n,
      updatedAt: 1700000000n,
    })

    const first = await service.bootstrap('org_a')
    expect(first.error).toBeNull()
    expect(first.data?.requirementWorkItemType).toMatchObject({
      object: 'projects.work-item-type',
      tenantId: 'ten_a',
      key: 'requirement',
      name: 'Requirement',
      isDefault: false,
      hierarchyLevel: 1,
      position: 4,
      created: true,
    })
    expect(first.data?.requirementWorkItemType.id).toMatch(/^wit_/)

    // Second run is idempotent and does not duplicate
    const second = await ensureRequirementWorkItemType('ten_a', {
      prisma: db.prisma,
    })
    expect(second.created).toBe(false)
    expect(second.id).toBe(first.data!.requirementWorkItemType.id)
    expect(
      db.state.workItemTypes.filter(
        (w) => w.tenantId === 'ten_a' && w.key === 'requirement'
      )
    ).toHaveLength(1)

    // Tenant B gets its own requirement work item type independently
    const tenantB = await ensureRequirementWorkItemType('ten_b', {
      prisma: db.prisma,
    })
    expect(tenantB.created).toBe(true)
    expect(tenantB.tenantId).toBe('ten_b')
    expect(tenantB.position).toBe(0)

    // Archived requirement type gets unarchived on bootstrap
    db.state.workItemTypes[1].archivedAt = 1700000100n
    const restored = await ensureRequirementWorkItemType('ten_a', {
      prisma: db.prisma,
    })
    expect(restored.created).toBe(false)
    expect(db.state.workItemTypes[1].archivedAt).toBeNull()

    // Concurrent P2002 on create recovers by reading existing winner row
    const dbRace = createFakePrisma({
      tenants: [{ id: 'ten_race', organizationId: 'org_race' }],
    })
    const winnerRow = {
      id: 'wit_winner',
      tenantId: 'ten_race',
      key: 'requirement',
      name: 'Requirement',
      iconKey: 'file-check',
      color: '#0d9488',
      hierarchyLevel: 1,
      description: 'Winner row',
      isDefault: false,
      position: 0,
      archivedAt: null,
      createdAt: 1700000000n,
      updatedAt: 1700000000n,
    }
    vi.spyOn(dbRace.prisma.workItemType, 'findUnique')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(winnerRow)
    vi.spyOn(dbRace.prisma.workItemType, 'create').mockRejectedValueOnce(
      new FakePrismaUniqueError('unique violation', ['tenant_id', 'key'])
    )
    const raced = await ensureRequirementWorkItemType('ten_race', {
      prisma: dbRace.prisma,
    })
    expect(raced.created).toBe(false)
    expect(raced.id).toBe('wit_winner')
  })

  it('validates explicit BillingProject ownership & uniqueness, engagement project conflicts, on_hold guards, and Billing outages', async () => {
    const { db, billingMock, service } = setupMultiTenantFixture({
      hasApprovedScopeBaseline: async () => false,
      hasPendingClientRequests: async () => false,
    })

    billingMock.projectsByOrg.set('org_a', [
      {
        object: 'billing-project',
        id: 'bprj_acme_existing',
        customerId: 'cus_acme',
        name: 'Existing Acme BP',
        description: null,
        status: 'active',
        billingBasis: 'hourly',
        currency: 'EUR',
        projectsProjectId: null,
      },
      {
        object: 'billing-project',
        id: 'bprj_beta_other',
        customerId: 'cus_beta',
        name: 'Beta BP',
        description: null,
        status: 'active',
        billingBasis: 'hourly',
        currency: 'USD',
        projectsProjectId: null,
      },
    ])

    // Reject linking BillingProject owned by wrong customer
    const wrongCustomerBp = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      billingProjectId: 'bprj_beta_other',
      name: 'Mismatched Billing Project',
      type: 'build',
      status: 'proposed',
      ownerUserId: 'usr_a',
    })
    expect(wrongCustomerBp.error?.code).toBe(
      'projects/customers-billing-project-conflict'
    )

    // Linking valid BillingProject succeeds on first engagement
    const validBp = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      billingProjectId: 'bprj_acme_existing',
      name: 'Valid Existing BP',
      type: 'build',
      status: 'proposed',
      ownerUserId: 'usr_a',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(validBp.error).toBeNull()
    expect(validBp.data?.billingProjectId).toBe('bprj_acme_existing')

    // Reusing same BillingProject on a second engagement returns 409 conflict
    const reusedBp = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      billingProjectId: 'bprj_acme_existing',
      name: 'Duplicate Billing Project',
      type: 'build',
      status: 'proposed',
      ownerUserId: 'usr_a',
    })
    expect(reusedBp.error?.code).toBe(
      'projects/customers-billing-project-conflict'
    )

    // Duplicate project link + unlink on engagement
    const dupProj = await service.linkEngagementProject(
      'org_a',
      validBp.data!.id,
      { projectId: 'prj_a1', role: 'affected' }
    )
    expect(dupProj.error?.code).toBe(
      'projects/customers-engagement-project-conflict'
    )
    const unlinked = await service.unlinkEngagementProject(
      'org_a',
      validBp.data!.id,
      'prj_a1'
    )
    expect(unlinked.error).toBeNull()
    const missingUnlink = await service.unlinkEngagementProject(
      'org_a',
      validBp.data!.id,
      'prj_a1'
    )
    expect(missingUnlink.error?.code).toBe(
      'projects/customers-engagement-project-not-found'
    )

    // on_hold resume still enforces active baseline gate
    await service.transitionEngagement('org_a', validBp.data!.id, {
      status: 'on_hold',
    })
    const resumeActive = await service.transitionEngagement(
      'org_a',
      validBp.data!.id,
      { status: 'active' }
    )
    expect(resumeActive.error?.code).toBe(
      'projects/customers-baseline-required'
    )

    // Billing outage returns 502 projects/billing-unavailable cleanly
    const brokenService = createCustomersService({
      prisma: db.prisma,
      billing: {
        createClient() {
          return {
            customers: {
              async list() {
                return {
                  data: null,
                  error: { code: 'upstream_timeout', message: 'Billing timeout' },
                }
              },
              async retrieve() {
                return {
                  data: null,
                  error: { code: 'upstream_timeout', message: 'Billing timeout' },
                }
              },
            },
          }
        },
      },
    })
    const unavailable = await brokenService.listCustomers('org_a', {
      limit: 50,
    })
    expect(unavailable.error?.code).toBe('projects/billing-unavailable')
    expect(unavailable.error?.httpStatus).toBe(502)

    const localOnly = createCustomersService({
      prisma: db.prisma,
      billing: { createClient: () => ({}) },
    })
    const unconfigured = await localOnly.listCustomers('org_a', { limit: 50 })
    expect(unconfigured.error).toBeNull()
    expect(unconfigured.data).toEqual({
      items: [],
      hasMore: false,
      totalCount: 0,
    })
  })

  it('enforces deliverable acceptance and required handover gates on delivered -> aftercare -> closed and direct close without Billing writes', async () => {
    const { db, billingMock, service } = setupMultiTenantFixture({
      hasApprovedScopeBaseline: async () => true,
    })

    // Engagement 1: goes delivered -> aftercare -> closed with pending requests,
    // unaccepted deliverables across all non-accepted statuses, and handover items
    const created = await service.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Acceptance Gate Rollout',
      type: 'build',
      status: 'proposed',
      ownerUserId: 'usr_a',
      projects: [{ projectId: 'prj_a1', role: 'primary' }],
    })
    expect(created.error).toBeNull()
    const engagementId = created.data!.id

    expect(
      (await service.transitionEngagement('org_a', engagementId, { status: 'agreed' })).error
    ).toBeNull()
    expect(
      (await service.transitionEngagement('org_a', engagementId, { status: 'active' })).error
    ).toBeNull()
    expect(
      (await service.transitionEngagement('org_a', engagementId, { status: 'delivered' })).error
    ).toBeNull()

    // Before moving to aftercare, inspect close-readiness while delivered & check invalid_status when closed later
    db.state.clientRequests.push({
      id: 'req_open_1',
      tenantId: 'ten_a',
      number: 1,
      billingCustomerId: 'cus_acme',
      crmRequestId: null,
      subject: 'Button alignment tweak',
      body: 'Please align checkout CTA',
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

    db.state.deliverables.push(
      {
        id: 'dlv_1',
        tenantId: 'ten_a',
        engagementId,
        projectId: 'prj_a1',
        goalId: null,
        releaseId: null,
        name: 'Checkout UI',
        description: 'Deliverable 1',
        status: 'planned',
        targetAt: null,
        acceptanceApprovalId: null,
        previewUrl: null,
        createdAt: 10n,
        updatedAt: 10n,
      },
      {
        id: 'dlv_2',
        tenantId: 'ten_a',
        engagementId,
        projectId: 'prj_a1',
        goalId: null,
        releaseId: null,
        name: 'API Integration',
        description: 'Deliverable 2',
        status: 'in_progress',
        targetAt: null,
        acceptanceApprovalId: null,
        previewUrl: null,
        createdAt: 20n,
        updatedAt: 20n,
      },
      {
        id: 'dlv_3',
        tenantId: 'ten_a',
        engagementId,
        projectId: 'prj_a1',
        goalId: null,
        releaseId: null,
        name: 'Webhook Docs',
        description: 'Deliverable 3',
        status: 'ready_for_review',
        targetAt: null,
        acceptanceApprovalId: null,
        previewUrl: null,
        createdAt: 30n,
        updatedAt: 30n,
      },
      {
        id: 'dlv_4',
        tenantId: 'ten_a',
        engagementId,
        projectId: 'prj_a1',
        goalId: null,
        releaseId: null,
        name: 'Mobile QA',
        description: 'Deliverable 4',
        status: 'rejected',
        targetAt: null,
        acceptanceApprovalId: null,
        previewUrl: null,
        createdAt: 40n,
        updatedAt: 40n,
      }
    )

    db.state.handoverChecklistItems.push(
      {
        id: 'hvc_req_1',
        tenantId: 'ten_a',
        engagementId,
        category: 'repo_transfer',
        title: 'Repository ownership transferred',
        status: 'pending',
        required: true,
        vaultPointer: null,
        documentationUrl: null,
        projectsDocId: null,
        storageFileId: null,
        notes: null,
        completedByUserId: null,
        completedAt: null,
        revision: 0,
        createdAt: 10n,
        updatedAt: 10n,
      },
      {
        id: 'hvc_opt_pending',
        tenantId: 'ten_a',
        engagementId,
        category: 'analytics',
        title: 'Optional analytics dashboard tour',
        status: 'pending',
        required: false,
        vaultPointer: null,
        documentationUrl: null,
        projectsDocId: null,
        storageFileId: null,
        notes: null,
        completedByUserId: null,
        completedAt: null,
        revision: 0,
        createdAt: 20n,
        updatedAt: 20n,
      },
      {
        id: 'hvc_req_na',
        tenantId: 'ten_a',
        engagementId,
        category: 'dns',
        title: 'DNS managed externally',
        status: 'not_applicable',
        required: true,
        vaultPointer: null,
        documentationUrl: null,
        projectsDocId: null,
        storageFileId: null,
        notes: null,
        completedByUserId: 'usr_a',
        completedAt: 25n,
        revision: 0,
        createdAt: 25n,
        updatedAt: 25n,
      }
    )

    db.state.approvals.push({
      id: 'apr_handover_1',
      tenantId: 'ten_a',
      subjectType: 'handover',
      subjectId: engagementId,
      subjectHash: 'sha256_handover_1',
      objectIdentity: null,
      kind: 'client',
      decision: 'pending',
      exceptions: null,
      approverUserId: null,
      approverContactId: 'cnt_acme',
      method: null,
      evidenceFileId: null,
      requestedByUserId: 'usr_a',
      requestedAt: 500n,
      decidedAt: null,
    })

    // Cross-tenant check
    const crossTenantReadiness = await service.getEngagementCloseReadiness(
      'org_b',
      engagementId
    )
    expect(crossTenantReadiness.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )

    // Move delivered -> aftercare
    const toAftercare = await service.transitionEngagement('org_a', engagementId, {
      status: 'aftercare',
    })
    expect(toAftercare.error).toBeNull()

    const initialReadiness = await service.getEngagementCloseReadiness(
      'org_a',
      engagementId
    )
    expect(initialReadiness.error).toBeNull()
    expect(initialReadiness.data).toMatchObject({
      object: 'projects.engagement-close-readiness',
      engagementId,
      currentStatus: 'aftercare',
      canClose: false,
      blockingReasons: [
        { code: 'pending_requests', count: 1 },
        { code: 'unaccepted_deliverables', count: 4 },
        { code: 'incomplete_handover', count: 1 },
      ],
      pendingRequests: [
        {
          id: 'req_open_1',
          number: 1,
          subject: 'Button alignment tweak',
          classification: 'defect',
        },
      ],
      unacceptedDeliverables: [
        { id: 'dlv_1', name: 'Checkout UI', status: 'planned' },
        { id: 'dlv_2', name: 'API Integration', status: 'in_progress' },
        { id: 'dlv_3', name: 'Webhook Docs', status: 'ready_for_review' },
        { id: 'dlv_4', name: 'Mobile QA', status: 'rejected' },
      ],
      incompleteRequiredHandoverItems: [
        {
          id: 'hvc_req_1',
          category: 'repo_transfer',
          title: 'Repository ownership transferred',
          status: 'pending',
        },
      ],
      handoverApproval: {
        id: 'apr_handover_1',
        subjectType: 'handover',
        subjectId: engagementId,
        decision: 'pending',
      },
    })

    // 1. Blocked on pending request
    const blockedByReq = await service.transitionEngagement('org_a', engagementId, {
      status: 'closed',
    })
    expect(blockedByReq.error?.code).toBe('projects/customers-pending-requests')

    // Resolve pending request -> now blocked on unaccepted deliverables (via both transition & PATCH)
    db.state.clientRequests[0].disposition = 'in_scope'
    const blockedByDlv = await service.transitionEngagement('org_a', engagementId, {
      status: 'closed',
    })
    expect(blockedByDlv.error?.code).toBe(
      'projects/customers-unaccepted-deliverables'
    )
    expect(blockedByDlv.error?.details?.unacceptedDeliverables).toHaveLength(4)

    const blockedPatchDlv = await service.updateEngagement('org_a', engagementId, {
      status: 'closed',
    })
    expect(blockedPatchDlv.error?.code).toBe(
      'projects/customers-unaccepted-deliverables'
    )

    // Accept all 4 deliverables -> now blocked only on incomplete required handover item
    for (const row of db.state.deliverables) {
      row.status = 'accepted'
    }
    const blockedByHandover = await service.transitionEngagement(
      'org_a',
      engagementId,
      { status: 'closed' }
    )
    expect(blockedByHandover.error?.code).toBe(
      'projects/customers-handover-incomplete'
    )
    expect(
      blockedByHandover.error?.details?.incompleteRequiredHandoverItems
    ).toEqual([
      {
        id: 'hvc_req_1',
        category: 'repo_transfer',
        title: 'Repository ownership transferred',
        status: 'pending',
      },
    ])

    // Complete required handover item (optional pending item stays pending) -> ready to close!
    db.state.handoverChecklistItems[0].status = 'completed'
    const readyToClose = await service.getEngagementCloseReadiness(
      'org_a',
      engagementId
    )
    expect(readyToClose.error).toBeNull()
    expect(readyToClose.data).toMatchObject({
      canClose: true,
      blockingReasons: [],
      pendingRequests: [],
      unacceptedDeliverables: [],
      incompleteRequiredHandoverItems: [],
    })

    // Record Billing call counts right before closing to verify zero Billing writes on close
    const billingProjectsBefore = billingMock.createdBillingProjects.length
    const billingQuotesBefore = billingMock.createdBillingQuotes.length
    const closed = await service.transitionEngagement('org_a', engagementId, {
      status: 'closed',
    })
    expect(closed.error).toBeNull()
    expect(closed.data?.status).toBe('closed')
    expect(billingMock.createdBillingProjects).toHaveLength(
      billingProjectsBefore
    )
    expect(billingMock.createdBillingQuotes).toHaveLength(billingQuotesBefore)

    // Closed engagement now reports invalid_status on close-readiness
    const afterCloseReadiness = await service.getEngagementCloseReadiness(
      'org_a',
      engagementId
    )
    expect(afterCloseReadiness.error).toBeNull()
    expect(afterCloseReadiness.data?.canClose).toBe(false)
    expect(afterCloseReadiness.data?.blockingReasons).toEqual([
      expect.objectContaining({ code: 'invalid_status', count: 1 }),
    ])

    // Engagement 2: direct delivered -> closed with 0 deliverables and 0 handover items,
    // asserting ZERO Billing project/quote creation via createBillingProject/quotes spies
    const billingCreateProjectSpy = vi.fn()
    const billingCreateQuoteSpy = vi.fn()
    const baseCreateClient = billingMock.billing.createClient.bind(
      billingMock.billing
    )
    const spiedService = createCustomersService({
      prisma: db.prisma,
      gates: { hasApprovedScopeBaseline: async () => true },
      billing: {
        createClient() {
          const client = baseCreateClient()
          const baseBillingProjects = client.billingProjects!
          const baseQuotes = client.quotes!
          return {
            customers: client.customers,
            billingProjects: {
              retrieve: baseBillingProjects.retrieve,
              async create(organizationId, params) {
                billingCreateProjectSpy(organizationId, params)
                return baseBillingProjects.create(organizationId, params)
              },
            },
            quotes: {
              list: baseQuotes.list,
              retrieve: baseQuotes.retrieve,
              async create(organizationId, params, options) {
                billingCreateQuoteSpy(organizationId, params, options)
                return baseQuotes.create(organizationId, params, options)
              },
              send: baseQuotes.send,
            },
          }
        },
      },
    })

    const eng2 = await spiedService.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Direct Close Engagement',
      type: 'consulting',
      status: 'proposed',
      ownerUserId: 'usr_a',
    })
    expect(eng2.error).toBeNull()
    const eng2Id = eng2.data!.id

    // Reset spy counts after proposed/agreed/active/delivered so we assert strictly on close
    await spiedService.transitionEngagement('org_a', eng2Id, { status: 'agreed' })
    await spiedService.transitionEngagement('org_a', eng2Id, { status: 'active' })
    await spiedService.transitionEngagement('org_a', eng2Id, {
      status: 'delivered',
    })
    billingCreateProjectSpy.mockClear()
    billingCreateQuoteSpy.mockClear()

    // While active/delivered close-readiness shows active->invalid_status only on active, empty on delivered
    const deliveredReadiness = await spiedService.getEngagementCloseReadiness(
      'org_a',
      eng2Id
    )
    expect(deliveredReadiness.data).toMatchObject({
      canClose: true,
      blockingReasons: [],
      handoverApproval: null,
    })

    const directClosed = await spiedService.transitionEngagement(
      'org_a',
      eng2Id,
      { status: 'closed' }
    )
    expect(directClosed.error).toBeNull()
    expect(directClosed.data?.status).toBe('closed')
    expect(billingCreateProjectSpy).not.toHaveBeenCalled()
    expect(billingCreateQuoteSpy).not.toHaveBeenCalled()

    // Custom injected gates for deliverables/handover also block closing
    let blockInjectedDeliverables = true
    const gatedService = createCustomersService({
      prisma: db.prisma,
      billing: billingMock.billing,
      gates: {
        hasApprovedScopeBaseline: async () => true,
        listUnacceptedDeliverables: async () =>
          blockInjectedDeliverables
            ? [{ id: 'dlv_custom', name: 'Injected Deliverable', status: 'in_progress' }]
            : [],
        listIncompleteRequiredHandoverItems: async () => [
          {
            id: 'hvc_custom',
            category: 'hosting',
            title: 'Injected Handover',
            status: 'pending',
          },
        ],
      },
    })
    const gatedEng = await gatedService.createEngagement('org_a', {
      billingCustomerId: 'cus_acme',
      name: 'Injected Gate Engagement',
      type: 'maintenance',
      status: 'proposed',
      ownerUserId: 'usr_a',
    })
    await gatedService.transitionEngagement('org_a', gatedEng.data!.id, {
      status: 'agreed',
    })
    await gatedService.transitionEngagement('org_a', gatedEng.data!.id, {
      status: 'active',
    })
    await gatedService.transitionEngagement('org_a', gatedEng.data!.id, {
      status: 'delivered',
    })
    const gatedClose = await gatedService.transitionEngagement(
      'org_a',
      gatedEng.data!.id,
      { status: 'closed' }
    )
    expect(gatedClose.error?.code).toBe(
      'projects/customers-unaccepted-deliverables'
    )

    blockInjectedDeliverables = false
    const gatedCloseHandover = await gatedService.transitionEngagement(
      'org_a',
      gatedEng.data!.id,
      { status: 'closed' }
    )
    expect(gatedCloseHandover.error?.code).toBe(
      'projects/customers-handover-incomplete'
    )
  })
})
