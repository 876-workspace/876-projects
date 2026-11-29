import type { RequestOptions, Result } from '../../types.js'
import { z } from 'zod'
import { CONTACT_CAPABILITIES } from './contact-access.js'
// Phase 07 addition: portal changelog
import {
  engagementChangelogResponseSchema,
  type EngagementChangelogResponse,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

const capability = z.enum(CONTACT_CAPABILITIES)
const nullableNumber = z.number().nullable()

const pendingApprovalSchema = z
  .object({
    id: z.string(),
    subjectHash: z.string(),
    requestedAt: z.number(),
    requiredCapabilities: z.array(capability),
    canDecide: z.boolean(),
  })
  .nullable()
export type PortalPendingApproval = NonNullable<z.infer<typeof pendingApprovalSchema>>

export const portalSessionSchema = z.object({
  sessionToken: z.string(),
  expiresAt: z.number(),
  contactId: z.string(),
  billingCustomerId: z.string(),
})
export type PortalSession = z.infer<typeof portalSessionSchema>

const engagementSummarySchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string(),
  capabilities: z.array(capability),
})
export type PortalEngagementSummary = z.infer<typeof engagementSummarySchema>

const meSchema = z.object({
  contactId: z.string(),
  engagements: z.array(engagementSummarySchema),
})

const engagementSchema = engagementSummarySchema.extend({
  object: z.literal('portal.engagement'),
  type: z.string(),
  status: z.string(),
  startsAt: nullableNumber,
  targetEndAt: nullableNumber,
})
export type PortalEngagement = z.infer<typeof engagementSchema>

const baselineSchema = z
  .object({
    object: z.literal('portal.scope-baseline'),
    id: z.string(),
    sequence: z.number(),
    approved: z.boolean(),
    createdAt: z.number(),
    requirements: z.array(z.object({ title: z.string(), acceptance: z.array(z.string()) })),
    deliverables: z.array(z.object({ name: z.string() })),
    exclusions: z.array(z.string()),
    assumptions: z.array(z.string()),
    pendingApproval: pendingApprovalSchema,
  })
  .nullable()
export type PortalBaseline = NonNullable<z.infer<typeof baselineSchema>>

const changeOrderSchema = z.object({
  object: z.literal('portal.change-order'),
  id: z.string(),
  key: z.string(),
  title: z.string(),
  status: z.string(),
  scheduleImpact: z.string(),
  scopeChanges: z.array(
    z.object({ kind: z.string(), title: z.string().nullable(), acceptance: z.array(z.string()) })
  ),
  risks: z.array(z.string()),
  dependenciesOnClient: z.array(z.string()),
  hasQuote: z.boolean(),
  pendingApproval: pendingApprovalSchema,
})
export type PortalChangeOrder = z.infer<typeof changeOrderSchema>

const deliverableSchema = z.object({
  object: z.literal('portal.deliverable'),
  id: z.string(),
  name: z.string(),
  description: z.string(),
  status: z.string(),
  targetAt: nullableNumber,
  previewUrl: z.string().nullable(),
  pendingApproval: pendingApprovalSchema,
})
export type PortalDeliverable = z.infer<typeof deliverableSchema>

const requestSchema = z.object({
  object: z.literal('portal.request'),
  id: z.string(),
  number: z.number(),
  subject: z.string().nullable(),
  body: z.string().nullable(),
  classification: z.string(),
  status: z.string(),
  createdAt: z.number(),
})
export type PortalRequest = z.infer<typeof requestSchema>

const documentSchema = z.object({
  object: z.literal('portal.document'),
  id: z.string(),
  title: z.string(),
  docType: z.string(),
  status: z.string(),
  subjectType: z.string(),
  updatedAt: z.number(),
})
export type PortalDocument = z.infer<typeof documentSchema>

const invoiceSchema = z.object({
  object: z.literal('portal.invoice'),
  id: z.string(),
  number: z.string(),
  status: z.string(),
  currency: z.string(),
  subject: z.string().nullable(),
  issueAt: nullableNumber,
  dueAt: nullableNumber,
  paidAt: nullableNumber,
  totalAmount: z.string(),
  amountDue: z.string(),
  amountPaid: z.string(),
})
export type PortalInvoice = z.infer<typeof invoiceSchema>

const approvalResultSchema = z.object({
  object: z.literal('portal.approval'),
  id: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  decision: z.string(),
  decidedAt: nullableNumber,
})
export type PortalApprovalResult = z.infer<typeof approvalResultSchema>

export type SubmitPortalRequestInput = {
  subject: string
  body: string
  classification?: string
}
export type DecidePortalApprovalInput = {
  decision: 'approved' | 'rejected' | 'conditional'
  subjectHash: string
  exceptions?: string
}

const root = (org: string) => `/portal/organizations/${encodeURIComponent(org)}/x/customers`
const engagement = (org: string, id: string) => `${root(org)}/engagements/${encodeURIComponent(id)}`
const SESSION_HEADER = 'x-contact-session'

/**
 * Client contact portal (`client.extensions.contactPortal`). The host calls it
 * with its own service credential and forwards the contact's session token;
 * nothing here identifies a user.
 */
export function createContactPortalResource(runtime: ProjectsRuntime) {
  const get = <T>(org: string, session: string, path: string, schema: z.ZodType<T>, options: RequestOptions) =>
    request(runtime, { method: 'GET', path, headers: { [SESSION_HEADER]: session }, signal: options.signal }, schema)
  return {
    verifyLink(org: string, token: string, options: RequestOptions = {}): Promise<Result<PortalSession>> {
      return request(runtime, { method: 'POST', path: `${root(org)}/session/verify`, body: { token }, signal: options.signal }, portalSessionSchema)
    },
    endSession(org: string, session: string, options: RequestOptions = {}): Promise<Result<{ ended: boolean }>> {
      return request(
        runtime,
        { method: 'POST', path: `${root(org)}/session/end`, body: {}, headers: { [SESSION_HEADER]: session }, signal: options.signal },
        z.object({ ended: z.boolean() })
      )
    },
    me(org: string, session: string, options: RequestOptions = {}) {
      return get(org, session, `${root(org)}/me`, meSchema, options)
    },
    engagement(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, engagement(org, id), engagementSchema, options)
    },
    baseline(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/baseline`, baselineSchema, options)
    },
    changeOrders(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/change-orders`, z.array(changeOrderSchema), options)
    },
    deliverables(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/deliverables`, z.array(deliverableSchema), options)
    },
    requests(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/requests`, z.array(requestSchema), options)
    },
    submitRequest(
      org: string,
      session: string,
      id: string,
      input: SubmitPortalRequestInput,
      options: RequestOptions = {}
    ): Promise<Result<PortalRequest>> {
      return request(
        runtime,
        { method: 'POST', path: `${engagement(org, id)}/requests`, body: input, headers: { [SESSION_HEADER]: session }, signal: options.signal },
        requestSchema
      )
    },
    documents(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/documents`, z.array(documentSchema), options)
    },
    invoices(org: string, session: string, id: string, options: RequestOptions = {}) {
      return get(org, session, `${engagement(org, id)}/invoices`, z.array(invoiceSchema), options)
    },
    // Phase 07 addition: portal changelog
    changelog(
      org: string,
      session: string,
      id: string,
      options: RequestOptions = {}
    ): Promise<Result<EngagementChangelogResponse>> {
      return get(
        org,
        session,
        `${engagement(org, id)}/changelog`,
        engagementChangelogResponseSchema,
        options
      )
    },
    decide(
      org: string,
      session: string,
      approvalId: string,
      input: DecidePortalApprovalInput,
      options: RequestOptions = {}
    ): Promise<Result<PortalApprovalResult>> {
      return request(
        runtime,
        { method: 'POST', path: `${root(org)}/approvals/${encodeURIComponent(approvalId)}/decide`, body: input, headers: { [SESSION_HEADER]: session }, signal: options.signal },
        approvalResultSchema
      )
    },
  }
}
