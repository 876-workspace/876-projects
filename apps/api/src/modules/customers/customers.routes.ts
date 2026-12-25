import express, { type RequestHandler, type Router } from 'express'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { routeResourceList } from '../list-views/resource-list.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccess,
  requireProjectAccessVia,
} from '../software/project-access.js'
import { sendProjectsError } from './kernel/result.js'

import type { PrismaClient } from '../../db/generated/prisma/client.js'
import type { CustomersRouterHelpers } from './kernel/host.js'
import { createRequireManageScope } from './route-auth.js'
import { mountApprovalRoutes } from './approvals.routes.js'
import { createApprovalsService } from './approvals.service.js'
import { mountAgreementRoutes } from './agreements.routes.js'
import { createAgreementsService } from './agreements.service.js'
import { mountDeliverableRoutes } from './deliverables.routes.js'
import { createDeliverablesService } from './deliverables.service.js'
import { createDocumentRegisterService } from './document-register.service.js'
import { mountDocumentRegisterRoutes } from './document-register.routes.js'
import type { CustomersStorageProvider } from './storage.js'
import { mountBaselineAndChangeOrderRoutes } from './baselines.routes.js'
import { createBaselinesService } from './baselines.service.js'
import type { CustomersBilling } from './billing.js'
import { mountChangelogRoutes } from './changelog.routes.js'
import { createChangelogService } from './changelog.service.js'
import type { CustomersCrm } from './crm.js'
import { mountContactAccessRoutes } from './contact-access.routes.js'
import { createContactAccessService } from './contact-access.service.js'
import {
  createContactSessionService,
  type CustomersContactMailer,
} from './contact-session.service.js'
import { customerDirectoryList } from './customer-directory-list.js'
import {
  agreementList,
  approvalList,
  clientRequestList,
  customerDocumentList,
  engagementList,
} from './customer-lists.js'
import { createCustomersController } from './customers.controller.js'
import {
  createCustomersService,
  type CustomersTransitionGates,
} from './customers.service.js'
import { mountHandoverRoutes } from './handover.routes.js'
import { createHandoverService } from './handover.service.js'
import { mountRenewalsRoutes } from './renewals.routes.js'
import { renewalList } from './renewal-list.js'
import { createRenewalsService } from './renewals.service.js'
import { mountClientRequestRoutes } from './requests.routes.js'
import { createClientRequestsService } from './requests.service.js'
import { mountTriageRoutes } from './triage.routes.js'
import {
  createTriageService,
  type CustomersAiRunner,
} from './triage.service.js'

export type CustomersRouterDependencies = {
  billing: CustomersBilling
  prisma?: PrismaClient
  gates?: CustomersTransitionGates
  crm?: CustomersCrm
  ai?: CustomersAiRunner
  storage?: CustomersStorageProvider
  mailer?: CustomersContactMailer
}

export function createCustomersRouter(
  helpers: CustomersRouterHelpers,
  deps: CustomersRouterDependencies
): Router {
  const router = helpers.createRouter()
  const gate = helpers.requireModules('customers')
  const readProject = requireProjectAccess('read')
  const writeProject = requireProjectAccess('write')
  const writeLinkedProject = requireProjectAccessVia(async (req) =>
    typeof req.body?.projectId === 'string' ? req.body.projectId : null
  )
  const readQueriedProject = requireProjectAccessVia(async (req) =>
    typeof req.query.projectId === 'string' ? req.query.projectId : null
  )
  const readProjectFilter: RequestHandler = (req, res, next) =>
    req.query.projectId === undefined
      ? next()
      : readQueriedProject(req, res, next)
  const requireReadScope = createRequireManageScope(
    helpers.authorizeProjectsScope,
    'read'
  )
  const requireWriteScope = createRequireManageScope(
    helpers.authorizeProjectsScope,
    'write'
  )
  const service = createCustomersService({
    billing: deps.billing,
    prisma: deps.prisma,
    gates: deps.gates,
  })
  const controller = createCustomersController(service)
  const requestsService = createClientRequestsService({
    billing: deps.billing,
    prisma: deps.prisma,
    crm: deps.crm,
  })
  const baselinesService = createBaselinesService({
    billing: deps.billing,
    prisma: deps.prisma,
  })
  const approvalsService = createApprovalsService({
    prisma: deps.prisma,
    storage: deps.storage,
  })
  const triageService = createTriageService({
    prisma: deps.prisma,
    billing: deps.billing,
    crm: deps.crm,
    ai: deps.ai,
  })
  const handoverService = createHandoverService({
    prisma: deps.prisma,
    storage: deps.storage,
  })
  const renewalsService = createRenewalsService({
    prisma: deps.prisma,
    billing: deps.billing,
  })
  const changelogService = createChangelogService({
    prisma: deps.prisma,
  })

  router.use(express.json())
  router.use((req, res, next) => {
    const principal = getSessionPrincipal(res)
    const permission =
      req.method === 'GET' || req.method === 'HEAD'
        ? 'projects.view'
        : 'projects.edit'
    if (principal && !principal.permissions.includes(permission))
      return sendProjectsError(res, 'projects/forbidden')
    next()
  })

  router.post('/bootstrap', requireWriteScope, gate, controller.bootstrap)

  const readList = [requireReadScope, gate, attachOrganizationProjectScope()]
  const lists = { billing: deps.billing, prisma: deps.prisma }
  routeResourceList(
    router,
    '/customers',
    readList,
    customerDirectoryList(lists),
    controller.listCustomers
  )
  router.get(
    '/customers/:customerId',
    requireReadScope,
    gate,
    controller.getCustomer
  )

  router.get(
    '/customer-links',
    requireReadScope,
    gate,
    readProjectFilter,
    controller.listCustomerLinks
  )
  router.get(
    '/projects/:projectId/customers',
    requireReadScope,
    gate,
    readProject,
    controller.listProjectCustomers
  )
  router.post(
    '/projects/:projectId/customers',
    requireWriteScope,
    gate,
    writeProject,
    controller.linkProjectCustomer
  )
  router.patch(
    '/projects/:projectId/customers/:linkId',
    requireWriteScope,
    gate,
    writeProject,
    controller.updateProjectCustomerLink
  )
  router.delete(
    '/projects/:projectId/customers/:linkId',
    requireWriteScope,
    gate,
    writeProject,
    controller.unlinkProjectCustomer
  )

  routeResourceList(
    router,
    '/engagements',
    [...readList, readProjectFilter],
    engagementList(lists),
    controller.listEngagements
  )
  router.post(
    '/engagements',
    requireWriteScope,
    gate,
    controller.createEngagement
  )
  router.get(
    '/engagements/:engagementId',
    requireReadScope,
    gate,
    controller.getEngagement
  )
  router.patch(
    '/engagements/:engagementId',
    requireWriteScope,
    gate,
    controller.updateEngagement
  )
  router.post(
    '/engagements/:engagementId/transition',
    requireWriteScope,
    gate,
    controller.transitionEngagement
  )
  router.get(
    '/engagements/:engagementId/close-readiness',
    requireReadScope,
    gate,
    controller.getEngagementCloseReadiness
  )
  router.get(
    '/engagements/:engagementId/projects',
    requireReadScope,
    gate,
    controller.listEngagementProjects
  )
  router.post(
    '/engagements/:engagementId/projects',
    requireWriteScope,
    gate,
    writeLinkedProject,
    controller.linkEngagementProject
  )
  router.delete(
    '/engagements/:engagementId/projects/:projectId',
    requireWriteScope,
    gate,
    writeProject,
    controller.unlinkEngagementProject
  )

  // Each serves the requests that name a view, ahead of the older list.
  const older: RequestHandler = (_req, _res, next) => next()
  const views = {
    '/requests': clientRequestList(lists),
    '/approvals': approvalList(lists),
    '/agreements': agreementList(lists),
    '/document-register': customerDocumentList(lists),
    '/renewals': renewalList(lists),
  }
  for (const [path, handlers] of Object.entries(views))
    routeResourceList(router, path, readList, handlers, older)

  mountClientRequestRoutes(router, helpers, requestsService)
  mountBaselineAndChangeOrderRoutes(router, helpers, baselinesService)
  mountApprovalRoutes(router, helpers, approvalsService)
  mountAgreementRoutes(router, helpers, createAgreementsService(deps))
  mountDeliverableRoutes(
    router,
    helpers,
    createDeliverablesService({ prisma: deps.prisma, storage: deps.storage })
  )
  mountDocumentRegisterRoutes(
    router,
    helpers,
    createDocumentRegisterService({ prisma: deps.prisma })
  )
  mountTriageRoutes(router, helpers, triageService)
  mountHandoverRoutes(router, helpers, handoverService)
  mountRenewalsRoutes(router, helpers, renewalsService)
  mountChangelogRoutes(router, helpers, changelogService)
  mountContactAccessRoutes(
    router,
    helpers,
    createContactAccessService({
      billing: deps.billing,
      prisma: deps.prisma,
      sessions: createContactSessionService({
        billing: deps.billing,
        prisma: deps.prisma,
        mailer: deps.mailer,
      }),
    })
  )

  return router
}
