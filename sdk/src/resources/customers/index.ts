import { createAgreementsResource } from './agreements.js'
import { createApprovalsResource } from './approvals.js'
import { createScopeBaselinesResource } from './baselines.js'
import { createChangeOrdersResource } from './change-orders.js'
import { createChangelogResource } from './changelog.js'
import { createClientRequestsResource } from './client-requests.js'
import { createContactAccessResource } from './contact-access.js'
import { createContactPortalResource } from './contact-portal.js'
import { createCustomersResource } from './customers.js'
import { createDeliverablesResource } from './deliverables.js'
import { createDocumentRegisterResource } from './document-register.js'
import { createEngagementsResource } from './engagements.js'
import { createHandoverResource } from './handover.js'
import { createRenewalsResource } from './renewals.js'
import type { Runtime } from '../../runtime.js'

export function createCustomerResources(runtime: Runtime) {
  return {
    agreements: createAgreementsResource(runtime),
    approvals: createApprovalsResource(runtime),
    scopeBaselines: createScopeBaselinesResource(runtime),
    changeOrders: createChangeOrdersResource(runtime),
    changelog: createChangelogResource(runtime),
    clientRequests: createClientRequestsResource(runtime),
    contactAccess: createContactAccessResource(runtime),
    contactPortal: createContactPortalResource(runtime),
    customers: createCustomersResource(runtime),
    deliverables: createDeliverablesResource(runtime),
    documentRegister: createDocumentRegisterResource(runtime),
    engagements: createEngagementsResource(runtime),
    handover: createHandoverResource(runtime),
    renewals: createRenewalsResource(runtime),
  }
}
