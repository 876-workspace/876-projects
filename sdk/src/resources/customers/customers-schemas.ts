import type { RequestOptions } from '../../types.js'
import { z } from 'zod'

export type ActorRequestOptions = RequestOptions & {
  actorUserId?: string
}

export function buildActorHeaders(
  options: ActorRequestOptions
): Record<string, string> | undefined {
  return options.actorUserId
    ? { 'x-actor-user-id': options.actorUserId }
    : undefined
}

export const CUSTOMER_PROJECT_ROLES = [
  'primary',
  'sponsor',
  'partner',
  'stakeholder',
] as const

export type CustomerProjectRole = (typeof CUSTOMER_PROJECT_ROLES)[number]

export const ENGAGEMENT_TYPES = [
  'build',
  'enhancement',
  'maintenance',
  'consulting',
  'discovery',
  'support',
] as const

export type EngagementType = (typeof ENGAGEMENT_TYPES)[number]

export const ENGAGEMENT_STATUSES = [
  'inquiry',
  'discovery',
  'proposed',
  'agreed',
  'active',
  'delivered',
  'aftercare',
  'closed',
  'cancelled',
  'on_hold',
] as const

export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number]

export const ENGAGEMENT_PROJECT_ROLES = ['primary', 'affected'] as const

export type EngagementProjectRole = (typeof ENGAGEMENT_PROJECT_ROLES)[number]

export const BILLING_BASES = [
  'non-billable',
  'fixed',
  'hourly',
  'daily',
] as const

export type BillingBasis = (typeof BILLING_BASES)[number]

export const customerProjectRoleSchema = z.enum(CUSTOMER_PROJECT_ROLES)
export const engagementTypeSchema = z.enum(ENGAGEMENT_TYPES)
export const engagementStatusSchema = z.enum(ENGAGEMENT_STATUSES)
export const engagementProjectRoleSchema = z.enum(ENGAGEMENT_PROJECT_ROLES)

export const customerProjectSummarySchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
})

export type CustomerProjectSummary = z.infer<typeof customerProjectSummarySchema>

export const billingContactRefSchema = z.object({
  id: z.string(),
  userId: z.string().nullable(),
  salutation: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  workPhone: z.string().nullable(),
  mobilePhone: z.string().nullable(),
  isPrimary: z.boolean(),
})

export type BillingContactRefDto = z.infer<typeof billingContactRefSchema>

export const customerBillingRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  organizationName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.string(),
  customerType: z.string(),
  customerKind: z.string().nullable(),
  defaultCurrency: z.string().nullable(),
  primaryContact: billingContactRefSchema.nullable(),
})

export type CustomerBillingRefDto = z.infer<typeof customerBillingRefSchema>

export const customerSummarySchema = z.object({
  object: z.literal('projects.customer'),
  id: z.string(),
  customerType: z.string(),
  customerKind: z.string().nullable(),
  name: z.string(),
  organizationName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  workPhone: z.string().nullable(),
  status: z.string(),
  defaultCurrency: z.string().nullable(),
  primaryContact: billingContactRefSchema.nullable(),
  projectLinkCount: z.number(),
  engagementCount: z.number(),
  activeEngagementCount: z.number(),
})

export type CustomerSummaryDto = z.infer<typeof customerSummarySchema>

export const customerProjectLinkSchema = z.object({
  object: z.literal('projects.customer-project-link'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  billingCustomerId: z.string(),
  role: customerProjectRoleSchema,
  isPrimary: z.boolean(),
  customer: customerBillingRefSchema.nullable(),
  project: customerProjectSummarySchema.nullable(),
  createdAt: z.number(),
})

export type CustomerProjectLinkDto = z.infer<typeof customerProjectLinkSchema>

export const engagementProjectSchema = z.object({
  object: z.literal('projects.engagement-project'),
  tenantId: z.string(),
  engagementId: z.string(),
  projectId: z.string(),
  role: engagementProjectRoleSchema,
  project: customerProjectSummarySchema.nullable(),
  createdAt: z.number(),
})

export type EngagementProjectDto = z.infer<typeof engagementProjectSchema>

export const engagementSchema = z.object({
  object: z.literal('projects.engagement'),
  id: z.string(),
  tenantId: z.string(),
  number: z.number(),
  key: z.string(),
  billingCustomerId: z.string(),
  billingProjectId: z.string().nullable(),
  name: z.string(),
  type: engagementTypeSchema,
  status: engagementStatusSchema,
  ownerUserId: z.string(),
  primaryContactId: z.string().nullable(),
  startsAt: z.number().nullable(),
  targetEndAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  warrantyEndsAt: z.number().nullable(),
  coverageNotes: z.string().nullable(),
  customer: customerBillingRefSchema.nullable(),
  projects: z.array(engagementProjectSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type EngagementDto = z.infer<typeof engagementSchema>

export const customerDetailSchema = customerSummarySchema.extend({
  projectLinks: z.array(customerProjectLinkSchema),
  engagements: z.array(engagementSchema),
})

export type CustomerDetailDto = z.infer<typeof customerDetailSchema>

export const requirementWorkItemTypeSchema = z.object({
  object: z.literal('projects.work-item-type'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string(),
  color: z.string(),
  hierarchyLevel: z.number(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
  created: z.boolean(),
})

export type RequirementWorkItemTypeRecord = z.infer<
  typeof requirementWorkItemTypeSchema
>

export const customersBootstrapSchema = z.object({
  object: z.literal('projects.customers-bootstrap'),
  tenantId: z.string(),
  requirementWorkItemType: requirementWorkItemTypeSchema,
})

export type CustomersBootstrapResult = z.infer<typeof customersBootstrapSchema>

export const customerProjectUnlinkSchema = z.object({
  object: z.literal('projects.customer-project-link'),
  id: z.string(),
  projectId: z.string(),
  deleted: z.literal(true),
})

export type CustomerProjectUnlinkResult = z.infer<
  typeof customerProjectUnlinkSchema
>

export const engagementProjectUnlinkSchema = z.object({
  object: z.literal('projects.engagement-project'),
  engagementId: z.string(),
  projectId: z.string(),
  deleted: z.literal(true),
})

export type EngagementProjectUnlinkResult = z.infer<
  typeof engagementProjectUnlinkSchema
>

export function createListEnvelopeSchema<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    object: z.literal('list'),
    data: z.array(itemSchema),
    generatedAt: z.number().optional(),
    has_more: z.boolean(),
    total_count: z.number().nullable(),
    url: z.string(),
  })
}

export type CustomersListEnvelope<T> = {
  object: 'list'
  data: T[]
  generatedAt?: number
  has_more: boolean
  total_count: number | null
  url: string
}

export function customersModuleRoot(organizationId: string): string {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/x/customers`
}

export const CLIENT_REQUEST_CLASSIFICATIONS = [
  'defect',
  'feature',
  'change',
  'content',
  'support',
  'inquiry',
  'clarification',
] as const

export type ClientRequestClassification =
  (typeof CLIENT_REQUEST_CLASSIFICATIONS)[number]

export const CLIENT_REQUEST_DISPOSITIONS = [
  'pending',
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const

export type ClientRequestDisposition =
  (typeof CLIENT_REQUEST_DISPOSITIONS)[number]

export const DECIDED_CLIENT_REQUEST_DISPOSITIONS = [
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const

export type DecidedClientRequestDisposition =
  (typeof DECIDED_CLIENT_REQUEST_DISPOSITIONS)[number]

export const CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
  'approved',
  'declined',
  'withdrawn',
  'expired',
  'scheduled',
  'implemented',
  'closed',
] as const

export type ChangeOrderStatus = (typeof CHANGE_ORDER_STATUSES)[number]

export const APPROVED_CHANGE_ORDER_STATUSES = [
  'approved',
  'scheduled',
  'implemented',
  'closed',
] as const satisfies readonly ChangeOrderStatus[]

export const EDITABLE_CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
] as const satisfies readonly ChangeOrderStatus[]

export const SCOPE_CHANGE_KINDS = ['added', 'modified', 'removed'] as const

export type ScopeChangeKind = (typeof SCOPE_CHANGE_KINDS)[number]

export const APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
  'deliverable',
  'handover',
  'agreement',
] as const

export type ApprovalSubjectType = (typeof APPROVAL_SUBJECT_TYPES)[number]

export const PHASE03_APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
] as const

export type Phase03ApprovalSubjectType =
  (typeof PHASE03_APPROVAL_SUBJECT_TYPES)[number]

export const APPROVAL_KINDS = ['internal', 'client'] as const
export type ApprovalKind = (typeof APPROVAL_KINDS)[number]

export const APPROVAL_DECISIONS = [
  'pending',
  'approved',
  'rejected',
  'conditional',
] as const
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number]

export const APPROVAL_TERMINAL_DECISIONS = [
  'approved',
  'rejected',
  'conditional',
] as const
export type ApprovalTerminalDecision =
  (typeof APPROVAL_TERMINAL_DECISIONS)[number]

export const APPROVAL_METHODS = [
  'portal',
  'email',
  'upload',
  'in_person',
] as const
export type ApprovalMethod = (typeof APPROVAL_METHODS)[number]

export const AI_TRIAGE_CONFIDENCES = ['low', 'medium', 'high'] as const
export type AiTriageConfidence = (typeof AI_TRIAGE_CONFIDENCES)[number]

export const TRIAGE_REQUEST_TEXT_SOURCES = ['direct', 'crm'] as const
export type TriageRequestTextSource =
  (typeof TRIAGE_REQUEST_TEXT_SOURCES)[number]

export const TRIAGE_CRM_THREAD_STATUSES = [
  'not_linked',
  'available',
  'partial',
  'unavailable',
  'not_found',
] as const
export type TriageCrmThreadStatus = (typeof TRIAGE_CRM_THREAD_STATUSES)[number]

export type GuidanceChecksum = `sha256:${string}`

export const guidanceChecksumSchema = z
  .string()
  .refine(
    (value): value is GuidanceChecksum => value.startsWith('sha256:'),
    'Expected sha256: guidance checksum.'
  )

export const clientRequestClassificationSchema = z.enum(
  CLIENT_REQUEST_CLASSIFICATIONS
)
export const clientRequestDispositionSchema = z.enum(
  CLIENT_REQUEST_DISPOSITIONS
)
export const changeOrderStatusSchema = z.enum(CHANGE_ORDER_STATUSES)
export const scopeChangeKindSchema = z.enum(SCOPE_CHANGE_KINDS)
export const approvalSubjectTypeSchema = z.enum(APPROVAL_SUBJECT_TYPES)
export const approvalKindSchema = z.enum(APPROVAL_KINDS)
export const approvalDecisionSchema = z.enum(APPROVAL_DECISIONS)
export const approvalTerminalDecisionSchema = z.enum(
  APPROVAL_TERMINAL_DECISIONS
)
export const approvalMethodSchema = z.enum(APPROVAL_METHODS)
export const aiTriageConfidenceSchema = z.enum(AI_TRIAGE_CONFIDENCES)
export const triageRequestTextSourceSchema = z.enum(TRIAGE_REQUEST_TEXT_SOURCES)
export const triageCrmThreadStatusSchema = z.enum(TRIAGE_CRM_THREAD_STATUSES)

export interface CustomersCrmRequest {
  object?: 'request'
  id: string
  tenantId: string
  customerId: string
  number?: string | number | undefined
  subject: string
  categoryId?: string | null | undefined
  subcategoryId?: string | null | undefined
  status: string
  priorityId?: string | null | undefined
  channel: string
  teamId?: string | null | undefined
  assigneeId?: string | null | undefined
  ownerId?: string | null | undefined
  requesterUserId: string | null
  requesterContactId: string | null
  createdBy?: string | null | undefined
  relatedResourceType?: string | null | undefined
  relatedResourceId?: string | null | undefined
  sourceApp?: string | null | undefined
  resolvedAt?: string | number | null | undefined
  closedAt?: string | number | null | undefined
  createdAt?: string | number | undefined
  updatedAt?: string | number | undefined
}

export const customersCrmRequestSchema: z.ZodType<CustomersCrmRequest> =
  z.object({
    object: z.literal('request').optional(),
    id: z.string(),
    tenantId: z.string(),
    customerId: z.string(),
    number: z.union([z.string(), z.number()]).optional(),
    subject: z.string(),
    categoryId: z.string().nullable().optional(),
    subcategoryId: z.string().nullable().optional(),
    status: z.string(),
    priorityId: z.string().nullable().optional(),
    channel: z.string(),
    teamId: z.string().nullable().optional(),
    assigneeId: z.string().nullable().optional(),
    ownerId: z.string().nullable().optional(),
    requesterUserId: z.string().nullable(),
    requesterContactId: z.string().nullable(),
    createdBy: z.string().nullable().optional(),
    relatedResourceType: z.string().nullable().optional(),
    relatedResourceId: z.string().nullable().optional(),
    sourceApp: z.string().nullable().optional(),
    resolvedAt: z.union([z.string(), z.number()]).nullable().optional(),
    closedAt: z.union([z.string(), z.number()]).nullable().optional(),
    createdAt: z.union([z.string(), z.number()]).optional(),
    updatedAt: z.union([z.string(), z.number()]).optional(),
  })

export interface CustomersCrmNote {
  object?: 'request_note'
  id: string
  tenantId: string
  requestId: string
  body: string
  authorId: string
  internal: boolean
  visibility: string
  kind: string
  emailMessageId?: string | null | undefined
  emailDirection?: string | null | undefined
  emailFrom?: string | null | undefined
  emailTo?: string[] | null | undefined
  emailCc?: string[] | null | undefined
  emailSubject?: string | null | undefined
  editedAt?: string | number | null | undefined
  createdAt?: string | number | undefined
  updatedAt?: string | number | undefined
}

export const customersCrmNoteSchema: z.ZodType<CustomersCrmNote> = z.object({
  object: z.literal('request_note').optional(),
  id: z.string(),
  tenantId: z.string(),
  requestId: z.string(),
  body: z.string(),
  authorId: z.string(),
  internal: z.boolean(),
  visibility: z.string(),
  kind: z.string(),
  emailMessageId: z.string().nullable().optional(),
  emailDirection: z.string().nullable().optional(),
  emailFrom: z.string().nullable().optional(),
  emailTo: z.array(z.string()).nullable().optional(),
  emailCc: z.array(z.string()).nullable().optional(),
  emailSubject: z.string().nullable().optional(),
  editedAt: z.union([z.string(), z.number()]).nullable().optional(),
  createdAt: z.union([z.string(), z.number()]).optional(),
  updatedAt: z.union([z.string(), z.number()]).optional(),
})

export interface ClientRequestDto {
  object: 'client_request'
  id: string
  number: number
  billingCustomerId: string
  billingCustomer: CustomerBillingRefDto | null
  crmRequestId: string | null
  crmRequest: CustomersCrmRequest | null
  subject: string | null
  body: string | null
  requesterContactId: string | null
  engagementId: string | null
  projectId: string | null
  project: CustomerProjectSummary | null
  classification: ClientRequestClassification
  disposition: ClientRequestDisposition
  duplicateOfId: string | null
  changeOrderId: string | null
  aiAssessment: unknown
  decidedByUserId: string | null
  decidedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface ClientRequestDetailDto extends ClientRequestDto {
  crmNotes?: CustomersCrmNote[]
}

const clientRequestBaseSchema = z.object({
  object: z.literal('client_request'),
  id: z.string(),
  number: z.number(),
  billingCustomerId: z.string(),
  billingCustomer: customerBillingRefSchema.nullable(),
  crmRequestId: z.string().nullable(),
  crmRequest: customersCrmRequestSchema.nullable(),
  subject: z.string().nullable(),
  body: z.string().nullable(),
  requesterContactId: z.string().nullable(),
  engagementId: z.string().nullable(),
  projectId: z.string().nullable(),
  project: customerProjectSummarySchema.nullable(),
  classification: clientRequestClassificationSchema,
  disposition: clientRequestDispositionSchema,
  duplicateOfId: z.string().nullable(),
  changeOrderId: z.string().nullable(),
  aiAssessment: z.unknown(),
  decidedByUserId: z.string().nullable(),
  decidedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const clientRequestSchema: z.ZodType<ClientRequestDto> =
  clientRequestBaseSchema.transform(
    (data): ClientRequestDto => ({
      ...data,
      aiAssessment: data.aiAssessment ?? null,
    })
  )

export const clientRequestDetailSchema: z.ZodType<ClientRequestDetailDto> =
  clientRequestBaseSchema
    .extend({
      crmNotes: z.array(customersCrmNoteSchema).optional(),
    })
    .transform(
      (data): ClientRequestDetailDto => ({
        ...data,
        aiAssessment: data.aiAssessment ?? null,
      })
    )

export const scopeBaselineRequirementSnapshotSchema = z.object({
  issueId: z.string(),
  title: z.string(),
  acceptance: z.array(z.string()),
})

export type ScopeBaselineRequirementSnapshot = z.infer<
  typeof scopeBaselineRequirementSnapshotSchema
>

export const scopeBaselineDeliverableSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
})

export type ScopeBaselineDeliverableSnapshot = z.infer<
  typeof scopeBaselineDeliverableSnapshotSchema
>

export const scopeBaselinePriceReferenceSchema = z.object({
  quoteId: z.string().nullable(),
})

export const scopeBaselineSnapshotSchema = z.object({
  requirements: z.array(scopeBaselineRequirementSnapshotSchema),
  deliverables: z.array(scopeBaselineDeliverableSnapshotSchema),
  exclusions: z.array(z.string()),
  assumptions: z.array(z.string()),
  priceReference: scopeBaselinePriceReferenceSchema,
})

export type ScopeBaselineSnapshot = z.infer<typeof scopeBaselineSnapshotSchema>

export const scopeBaselineSchema = z.object({
  object: z.literal('projects.scope-baseline'),
  id: z.string(),
  tenantId: z.string(),
  engagementId: z.string(),
  sequence: z.number(),
  snapshot: scopeBaselineSnapshotSchema,
  contentHash: z.string(),
  subjectHash: z.string(),
  approvalId: z.string().nullable(),
  createdAt: z.number(),
})

export type ScopeBaselineDto = z.infer<typeof scopeBaselineSchema>

export const changeOrderScopeChangeItemSchema = z.object({
  kind: scopeChangeKindSchema,
  requirementId: z.string().optional(),
  title: z.string().optional(),
  acceptance: z.array(z.string()),
})

export const changeOrderEffortEstimateSchema = z.object({
  low: z.number(),
  high: z.number(),
  unit: z.literal('hours'),
  assumptions: z.string().optional(),
})

export const changeOrderImpactSchema = z.object({
  scopeChanges: z.array(changeOrderScopeChangeItemSchema),
  scheduleImpact: z.string(),
  effortEstimate: changeOrderEffortEstimateSchema.nullable(),
  risks: z.array(z.string()),
  dependenciesOnClient: z.array(z.string()),
  openQuestions: z.array(z.string()),
})

export type ChangeOrderImpact = z.infer<typeof changeOrderImpactSchema>

export const changeOrderSchema = z.object({
  object: z.literal('projects.change-order'),
  id: z.string(),
  tenantId: z.string(),
  number: z.number(),
  key: z.string(),
  engagementId: z.string(),
  fromBaselineId: z.string(),
  toBaselineId: z.string().nullable(),
  title: z.string(),
  impact: changeOrderImpactSchema,
  status: changeOrderStatusSchema,
  quoteId: z.string().nullable(),
  subjectHash: z.string(),
  issueIds: z.array(z.string()),
  clientRequestIds: z.array(z.string()),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type ChangeOrderDto = z.infer<typeof changeOrderSchema>

export const customersBillingQuoteSchema = z
  .object({
    object: z.literal('quote'),
    id: z.string(),
  })
  .loose()

export type CustomersBillingQuote = z.infer<
  typeof customersBillingQuoteSchema
>

export const createChangeOrderQuoteResultSchema = z.object({
  object: z.literal('projects.change-order-quote'),
  changeOrder: changeOrderSchema,
  quote: customersBillingQuoteSchema,
})

export type CreateChangeOrderQuoteResult = z.infer<
  typeof createChangeOrderQuoteResultSchema
>

export const promoteChangeOrderResultSchema = z.object({
  object: z.literal('projects.promoted-baseline'),
  baseline: scopeBaselineSchema,
  changeOrder: changeOrderSchema,
})

export type PromoteChangeOrderResult = z.infer<
  typeof promoteChangeOrderResultSchema
>

export const delegationBlockerSchema = z.object({
  issueId: z.string(),
  changeOrderId: z.string(),
  changeOrderNumber: z.number(),
  key: z.string(),
  title: z.string(),
  status: changeOrderStatusSchema,
})

export type DelegationBlockerDto = z.infer<typeof delegationBlockerSchema>

export const delegationAuthorizationResultSchema = z.object({
  object: z.literal('projects.delegation-authorization'),
  authorized: z.boolean(),
  checkedIssueIds: z.array(z.string()),
  blockedBy: z.array(delegationBlockerSchema),
})

export type DelegationAuthorizationResult = z.infer<
  typeof delegationAuthorizationResultSchema
>

export interface ApprovalDto {
  id: string
  object: 'projects.approval'
  tenantId: string
  subjectType: ApprovalSubjectType
  subjectId: string
  subjectHash: string
  engagementId: string | null
  kind: ApprovalKind
  decision: ApprovalDecision
  exceptions: string | null
  approverUserId: string | null
  approverContactId: string | null
  method: ApprovalMethod | null
  evidenceFileId: string | null
  requestedByUserId: string
  requestedAt: number
  decidedAt: number | null
}

export const approvalSchema: z.ZodType<ApprovalDto> = z.object({
  id: z.string(),
  object: z.literal('projects.approval'),
  tenantId: z.string(),
  subjectType: approvalSubjectTypeSchema,
  subjectId: z.string(),
  subjectHash: z.string(),
  engagementId: z.string().nullable(),
  kind: approvalKindSchema,
  decision: approvalDecisionSchema,
  exceptions: z.string().nullable(),
  approverUserId: z.string().nullable(),
  approverContactId: z.string().nullable(),
  method: approvalMethodSchema.nullable(),
  evidenceFileId: z.string().nullable(),
  requestedByUserId: z.string(),
  requestedAt: z.number(),
  decidedAt: z.number().nullable(),
})

export const aiTriageAssessmentSchema = z.object({
  classification: clientRequestClassificationSchema,
  recommendedDisposition: clientRequestDispositionSchema,
  reasoning: z.string(),
  matchedRequirementIds: z.array(z.string()),
  openQuestions: z.array(z.string()),
  confidence: aiTriageConfidenceSchema,
})

export type AiTriageAssessment = z.infer<typeof aiTriageAssessmentSchema>

export const aiScopeChangeItemSchema = z.object({
  kind: scopeChangeKindSchema,
  requirementId: z.string().optional(),
  title: z.string().optional(),
  acceptance: z.array(z.string()),
})

export type AiScopeChangeItem = z.infer<typeof aiScopeChangeItemSchema>

export const aiEffortEstimateSchema = z.object({
  low: z.number(),
  high: z.number(),
  unit: z.literal('hours'),
  assumptions: z.string().optional(),
})

export type AiEffortEstimate = z.infer<typeof aiEffortEstimateSchema>

export const aiChangeOrderImpactDraftSchema = z.object({
  scopeChanges: z.array(aiScopeChangeItemSchema),
  scheduleImpact: z.string(),
  effortEstimate: aiEffortEstimateSchema.nullable(),
  risks: z.array(z.string()),
  dependenciesOnClient: z.array(z.string()),
  openQuestions: z.array(z.string()),
})

export type AiChangeOrderImpactDraft = z.infer<
  typeof aiChangeOrderImpactDraftSchema
>

export const triageRequestNoteItemSchema = z.object({
  id: z.string(),
  authorId: z.string(),
  kind: z.string(),
  visibility: z.string(),
  internal: z.boolean(),
  body: z.string(),
  emailSubject: z.string().nullable(),
  createdAt: z.union([z.string(), z.number()]).nullable(),
})

export type TriageRequestNoteItem = z.infer<typeof triageRequestNoteItemSchema>

export const triageBaselineContextSchema = z.object({
  id: z.string(),
  sequence: z.number(),
  contentHash: z.string(),
  approvalId: z.string().nullable(),
  snapshot: scopeBaselineSnapshotSchema,
  createdAt: z.number(),
})

export type TriageBaselineContext = z.infer<typeof triageBaselineContextSchema>

export const DELIVERABLE_STATUSES = [
  'planned',
  'in_progress',
  'ready_for_review',
  'accepted',
  'rejected',
] as const

export const triageDeliverableStatusSchema = z.enum(DELIVERABLE_STATUSES)

export const triageAgreementSummaryItemSchema = z.object({
  id: z.string(),
  number: z.number(),
  type: z.string(),
  title: z.string(),
  status: z.string(),
  effectiveAt: z.number().nullable(),
  expiresAt: z.number().nullable(),
})

export type TriageAgreementSummaryItem = z.infer<
  typeof triageAgreementSummaryItemSchema
>

export const triageAgreementSummarySchema = z.object({
  engagementId: z.string(),
  engagementNumber: z.number(),
  engagementKey: z.string(),
  engagementName: z.string(),
  engagementType: z.string(),
  engagementStatus: z.string(),
  coverageNotes: z.string().nullable(),
  agreements: z.array(triageAgreementSummaryItemSchema),
})

export type TriageAgreementSummary = z.infer<
  typeof triageAgreementSummarySchema
>

export const triageWarrantyWindowSchema = z.object({
  completedAt: z.number().nullable(),
  warrantyEndsAt: z.number().nullable(),
  withinWarranty: z.boolean().nullable(),
  evaluatedAt: z.number(),
  coverageNotes: z.string().nullable(),
})

export type TriageWarrantyWindow = z.infer<typeof triageWarrantyWindowSchema>

export const triageMatchedRequirementSchema = z.object({
  issueId: z.string(),
  title: z.string(),
  acceptance: z.array(z.string()),
})

export type TriageMatchedRequirement = z.infer<
  typeof triageMatchedRequirementSchema
>

export const triageAcceptedDeliverableSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: triageDeliverableStatusSchema,
  projectId: z.string(),
  goalId: z.string().nullable(),
  releaseId: z.string().nullable(),
  acceptanceApprovalId: z.string().nullable(),
  acceptanceDecision: approvalDecisionSchema.nullable(),
  acceptanceExceptions: z.string().nullable(),
  baselineCriteriaMet: z.boolean(),
  matchedRequirements: z.array(triageMatchedRequirementSchema),
})

export type TriageAcceptedDeliverable = z.infer<
  typeof triageAcceptedDeliverableSchema
>

export const triageDeliverableStatusEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  status: triageDeliverableStatusSchema,
  projectId: z.string(),
  goalId: z.string().nullable(),
  releaseId: z.string().nullable(),
  acceptanceApprovalId: z.string().nullable(),
  acceptanceDecision: approvalDecisionSchema.nullable(),
})

export type TriageDeliverableStatusEntry = z.infer<
  typeof triageDeliverableStatusEntrySchema
>

export const triageDeliverablesSummarySchema = z.object({
  total: z.number(),
  accepted: z.number(),
  rejected: z.number(),
  pending: z.number(),
  deliverables: z.array(triageDeliverableStatusEntrySchema),
})

export type TriageDeliverablesSummary = z.infer<
  typeof triageDeliverablesSummarySchema
>

export const triageContextSchema = z.object({
  request: z.object({
    id: z.string(),
    number: z.number(),
    billingCustomerId: z.string(),
    engagementId: z.string().nullable(),
    projectId: z.string().nullable(),
    classification: clientRequestClassificationSchema,
    disposition: clientRequestDispositionSchema,
    source: triageRequestTextSourceSchema,
    crmRequestId: z.string().nullable(),
    crmThreadStatus: triageCrmThreadStatusSchema,
    crmUnavailableReason: z.string().nullable(),
    subject: z.string().nullable(),
    body: z.string().nullable(),
    notes: z.array(triageRequestNoteItemSchema),
    createdAt: z.number(),
  }),
  latestApprovedBaseline: triageBaselineContextSchema.nullable(),
  agreementSummary: triageAgreementSummarySchema.nullable(),
  warrantyWindow: triageWarrantyWindowSchema.nullable(),
  acceptedDeliverables: z.array(triageAcceptedDeliverableSchema),
  deliverablesSummary: triageDeliverablesSummarySchema,
})

export type TriageContext = z.infer<typeof triageContextSchema>

export const triageContextResultSchema = z.object({
  object: z.literal('projects.triage-context'),
  requestId: z.string(),
  engagementId: z.string().nullable(),
  prompt: z.string(),
  promptChecksum: guidanceChecksumSchema,
  context: triageContextSchema,
})

export type TriageContextResult = z.infer<typeof triageContextResultSchema>

export const runTriageAssessmentResultSchema = z.object({
  object: z.literal('projects.client-request-triage'),
  request: clientRequestSchema,
  assessment: aiTriageAssessmentSchema,
  promptChecksum: guidanceChecksumSchema,
})

export type RunTriageAssessmentResult = z.infer<
  typeof runTriageAssessmentResultSchema
>

export const estimatorLinkedRequestItemSchema = z.object({
  id: z.string(),
  number: z.number(),
  classification: clientRequestClassificationSchema,
  disposition: clientRequestDispositionSchema,
  source: triageRequestTextSourceSchema,
  crmRequestId: z.string().nullable(),
  crmThreadStatus: triageCrmThreadStatusSchema,
  crmUnavailableReason: z.string().nullable(),
  subject: z.string().nullable(),
  body: z.string().nullable(),
  notes: z.array(triageRequestNoteItemSchema),
  aiAssessment: aiTriageAssessmentSchema.nullable(),
})

export type EstimatorLinkedRequestItem = z.infer<
  typeof estimatorLinkedRequestItemSchema
>

export const estimatorLinkedIssueItemSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  summary: z.string().nullable(),
  status: z.string(),
  typeKey: z.string(),
  acceptanceCriteria: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      position: z.number(),
      status: z.string(),
    })
  ),
})

export type EstimatorLinkedIssueItem = z.infer<
  typeof estimatorLinkedIssueItemSchema
>

export const estimatorOpenChangeOrderItemSchema = z.object({
  id: z.string(),
  number: z.number(),
  key: z.string(),
  title: z.string(),
  status: changeOrderStatusSchema,
  fromBaselineId: z.string(),
  impact: changeOrderImpactSchema,
  createdAt: z.number(),
})

export type EstimatorOpenChangeOrderItem = z.infer<
  typeof estimatorOpenChangeOrderItemSchema
>

export const estimatorContextSchema = z.object({
  changeOrder: z.object({
    id: z.string(),
    number: z.number(),
    key: z.string(),
    engagementId: z.string(),
    fromBaselineId: z.string(),
    title: z.string(),
    status: changeOrderStatusSchema,
    currentImpact: changeOrderImpactSchema,
    createdAt: z.number(),
  }),
  linkedRequests: z.array(estimatorLinkedRequestItemSchema),
  linkedIssues: z.array(estimatorLinkedIssueItemSchema),
  latestApprovedBaseline: triageBaselineContextSchema.nullable(),
  fromBaseline: triageBaselineContextSchema.nullable(),
  openChangeOrders: z.array(estimatorOpenChangeOrderItemSchema),
  schedule: z
    .object({
      engagementId: z.string(),
      engagementNumber: z.number(),
      engagementKey: z.string(),
      engagementName: z.string(),
      engagementStatus: z.string(),
      startsAt: z.number().nullable(),
      targetEndAt: z.number().nullable(),
      completedAt: z.number().nullable(),
      warrantyEndsAt: z.number().nullable(),
    })
    .nullable(),
})

export type EstimatorContext = z.infer<typeof estimatorContextSchema>

export const estimatorContextResultSchema = z.object({
  object: z.literal('projects.estimator-context'),
  changeOrderId: z.string(),
  engagementId: z.string(),
  prompt: z.string(),
  promptChecksum: guidanceChecksumSchema,
  context: estimatorContextSchema,
})

export type EstimatorContextResult = z.infer<typeof estimatorContextResultSchema>

export const runChangeOrderEstimateResultSchema = z.object({
  object: z.literal('projects.change-order-estimate'),
  changeOrder: changeOrderSchema,
  draft: aiChangeOrderImpactDraftSchema,
  promptChecksum: guidanceChecksumSchema,
})

export type RunChangeOrderEstimateResult = z.infer<
  typeof runChangeOrderEstimateResultSchema
>

export const HANDOVER_CHECKLIST_CATEGORIES = [
  'repo_transfer',
  'domain',
  'dns',
  'hosting',
  'analytics',
  'backups',
  'credentials',
  'documentation',
] as const

export type HandoverChecklistCategory =
  (typeof HANDOVER_CHECKLIST_CATEGORIES)[number]

export const HANDOVER_CHECKLIST_STATUSES = [
  'pending',
  'completed',
  'not_applicable',
] as const

export type HandoverChecklistStatus =
  (typeof HANDOVER_CHECKLIST_STATUSES)[number]

export const VAULT_POINTER_REGEX =
  /^vault:\/\/[a-z0-9][a-z0-9-]*\/[A-Za-z0-9._/-]{1,200}$/

export const SECRET_HEADER_OR_ASSIGNMENT_REGEX =
  /-----BEGIN (?:[A-Z ]* )?PRIVATE KEY-----|\b(?:password|token)\s*=/i

export const LONG_NO_SPACE_TOKEN_REGEX = /\S{121}/

export function isValidVaultPointer(value: string): boolean {
  return VAULT_POINTER_REGEX.test(value)
}

export function containsSecretShape(value: string): boolean {
  return (
    SECRET_HEADER_OR_ASSIGNMENT_REGEX.test(value) ||
    LONG_NO_SPACE_TOKEN_REGEX.test(value)
  )
}

export const handoverChecklistCategorySchema = z.enum(
  HANDOVER_CHECKLIST_CATEGORIES
)

export const handoverChecklistStatusSchema = z.enum(
  HANDOVER_CHECKLIST_STATUSES
)

const handoverIdFieldSchema = z.string().trim().min(1).max(191)

const handoverDocumentationUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value), {
    message: 'documentationUrl must use http or https',
  })

const handoverNormalizedNotesSchema = z
  .string()
  .trim()
  .max(5000)
  .transform((value) => (value.length === 0 ? null : value))

export const createHandoverItemInputSchema = z.strictObject({
  category: handoverChecklistCategorySchema,
  title: z.string().trim().min(1).max(200),
  status: handoverChecklistStatusSchema.optional(),
  required: z.boolean().optional(),
  vaultPointer: z.string().trim().nullable().optional(),
  documentationUrl: handoverDocumentationUrlSchema.nullable().optional(),
  projectsDocId: handoverIdFieldSchema.nullable().optional(),
  storageFileId: handoverIdFieldSchema.nullable().optional(),
  notes: handoverNormalizedNotesSchema.nullable().optional(),
})

export const updateHandoverItemInputSchema =
  createHandoverItemInputSchema.partial()

export const initializeHandoverChecklistSchema = z.strictObject({}).optional()

export type HandoverSecuritySubject = {
  category: string
  title: string
  notes?: string | null
  vaultPointer?: string | null
  documentationUrl?: string | null
  projectsDocId?: string | null
  storageFileId?: string | null
}

export type HandoverSecurityValidationResult =
  | { ok: true }
  | { ok: false; param: string; description: string }

/**
 * Enforces D19 vault pointer and secret-shape constraints on handover items.
 */
export function validateHandoverItemSecurity(
  input: HandoverSecuritySubject
): HandoverSecurityValidationResult {
  if (containsSecretShape(input.title)) {
    return {
      ok: false,
      param: 'title',
      description:
        'Handover item title must not contain private keys, password/token assignments, or long secret tokens.',
    }
  }

  if (input.notes != null && containsSecretShape(input.notes)) {
    return {
      ok: false,
      param: 'notes',
      description:
        'Handover item notes must not contain private keys, password/token assignments, or long secret tokens.',
    }
  }

  if (input.vaultPointer !== undefined && input.vaultPointer !== null) {
    if (!isValidVaultPointer(input.vaultPointer)) {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'vaultPointer must match ^vault://[a-z0-9][a-z0-9-]*/[A-Za-z0-9._/-]{1,200}$.',
      }
    }
    if (input.category !== 'credentials') {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'vaultPointer may only be set on items with category "credentials".',
      }
    }
  }

  if (input.category === 'credentials') {
    if (!input.vaultPointer || !isValidVaultPointer(input.vaultPointer)) {
      return {
        ok: false,
        param: 'vaultPointer',
        description:
          'Credential handover items require a valid vault:// pointer.',
      }
    }
    if (input.storageFileId != null) {
      return {
        ok: false,
        param: 'storageFileId',
        description:
          'Credential handover items must not reference a storageFileId.',
      }
    }
    if (input.projectsDocId != null) {
      return {
        ok: false,
        param: 'projectsDocId',
        description:
          'Credential handover items must not reference a projectsDocId.',
      }
    }
    if (input.documentationUrl != null) {
      return {
        ok: false,
        param: 'documentationUrl',
        description:
          'Credential handover items must not reference a documentationUrl.',
      }
    }
  }

  return { ok: true }
}

export const createHandoverItemSchema =
  createHandoverItemInputSchema.superRefine((data, ctx) => {
    const check = validateHandoverItemSecurity(data)
    if (!check.ok) {
      ctx.addIssue({
        code: 'custom',
        path: [check.param],
        message: check.description,
      })
    }
  })

export const updateHandoverItemSchema =
  updateHandoverItemInputSchema.superRefine((data, ctx) => {
    if (data.title !== undefined && containsSecretShape(data.title)) {
      ctx.addIssue({
        code: 'custom',
        path: ['title'],
        message:
          'Handover item title must not contain private keys, password/token assignments, or long secret tokens.',
      })
    }
    if (data.notes != null && containsSecretShape(data.notes)) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message:
          'Handover item notes must not contain private keys, password/token assignments, or long secret tokens.',
      })
    }
    if (data.vaultPointer !== undefined && data.vaultPointer !== null) {
      if (!isValidVaultPointer(data.vaultPointer)) {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'vaultPointer must match ^vault://[a-z0-9][a-z0-9-]*/[A-Za-z0-9._/-]{1,200}$.',
        })
      } else if (data.category !== undefined && data.category !== 'credentials') {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'vaultPointer may only be set on items with category "credentials".',
        })
      }
    }
    if (data.category === 'credentials') {
      if (
        data.vaultPointer === null ||
        (data.vaultPointer !== undefined &&
          !isValidVaultPointer(data.vaultPointer))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['vaultPointer'],
          message:
            'Credential handover items require a valid vault:// pointer.',
        })
      }
      if (data.storageFileId != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['storageFileId'],
          message:
            'Credential handover items must not reference a storageFileId.',
        })
      }
      if (data.projectsDocId != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['projectsDocId'],
          message:
            'Credential handover items must not reference a projectsDocId.',
        })
      }
      if (data.documentationUrl != null) {
        ctx.addIssue({
          code: 'custom',
          path: ['documentationUrl'],
          message:
            'Credential handover items must not reference a documentationUrl.',
        })
      }
    }
  })

export type CreateHandoverItemInput = z.infer<
  typeof createHandoverItemInputSchema
>
export type UpdateHandoverItemInput = z.infer<
  typeof updateHandoverItemInputSchema
>
export type InitializeHandoverChecklistInput = z.infer<
  typeof initializeHandoverChecklistSchema
>

export const handoverChecklistItemSchema = z.object({
  object: z.literal('projects.handover-checklist-item'),
  id: z.string(),
  tenantId: z.string(),
  engagementId: z.string(),
  category: handoverChecklistCategorySchema,
  title: z.string(),
  status: handoverChecklistStatusSchema,
  required: z.boolean(),
  vaultPointer: z.string().nullable(),
  documentationUrl: z.string().nullable(),
  projectsDocId: z.string().nullable(),
  storageFileId: z.string().nullable(),
  notes: z.string().nullable(),
  completedByUserId: z.string().nullable(),
  completedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type HandoverChecklistItem = z.infer<typeof handoverChecklistItemSchema>

export const handoverChecklistSummarySchema = z.object({
  total: z.number(),
  completed: z.number(),
  pending: z.number(),
  notApplicable: z.number(),
  requiredIncomplete: z.number(),
})

export type HandoverChecklistSummary = z.infer<
  typeof handoverChecklistSummarySchema
>

export const handoverChecklistResponseSchema = z.object({
  object: z.literal('projects.handover-checklist'),
  engagementId: z.string(),
  items: z.array(handoverChecklistItemSchema),
  handoverHash: z.string(),
  handoverApproval: approvalSchema.nullable(),
  summary: handoverChecklistSummarySchema,
})

export type HandoverChecklistResponse = z.infer<
  typeof handoverChecklistResponseSchema
>

export const deleteHandoverItemResultSchema = z.object({
  object: z.literal('projects.handover-checklist-item'),
  id: z.string(),
  deleted: z.literal(true),
})

export type DeleteHandoverItemResult = z.infer<
  typeof deleteHandoverItemResultSchema
>

export const CLOSE_READINESS_BLOCKING_CODES = [
  'pending_requests',
  'unaccepted_deliverables',
  'incomplete_handover',
  'invalid_status',
] as const

export type CloseReadinessBlockingCode =
  (typeof CLOSE_READINESS_BLOCKING_CODES)[number]

export const closeReadinessBlockingCodeSchema = z.enum(
  CLOSE_READINESS_BLOCKING_CODES
)

export const closeReadinessBlockingReasonSchema = z.object({
  code: closeReadinessBlockingCodeSchema,
  message: z.string(),
  count: z.number(),
})

export type CloseReadinessBlockingReason = z.infer<
  typeof closeReadinessBlockingReasonSchema
>

export const closeReadinessPendingRequestSchema = z.object({
  id: z.string(),
  number: z.number(),
  subject: z.string().nullable(),
  classification: z.string(),
})

export type CloseReadinessPendingRequest = z.infer<
  typeof closeReadinessPendingRequestSchema
>

export const closeReadinessDeliverableSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
})

export type CloseReadinessDeliverable = z.infer<
  typeof closeReadinessDeliverableSchema
>

export const closeReadinessHandoverItemSchema = z.object({
  id: z.string(),
  category: z.string(),
  title: z.string(),
  status: z.string(),
})

export type CloseReadinessHandoverItem = z.infer<
  typeof closeReadinessHandoverItemSchema
>

export const engagementCloseReadinessResponseSchema = z.object({
  object: z.literal('projects.engagement-close-readiness'),
  engagementId: z.string(),
  currentStatus: engagementStatusSchema,
  canClose: z.boolean(),
  blockingReasons: z.array(closeReadinessBlockingReasonSchema),
  pendingRequests: z.array(closeReadinessPendingRequestSchema),
  unacceptedDeliverables: z.array(closeReadinessDeliverableSchema),
  incompleteRequiredHandoverItems: z.array(closeReadinessHandoverItemSchema),
  handoverApproval: approvalSchema.nullable(),
})

export type EngagementCloseReadinessResponse = z.infer<
  typeof engagementCloseReadinessResponseSchema
>

export const RENEWAL_REMINDER_KINDS = [
  'agreement_expiry',
  'warranty_expiry',
] as const

export type RenewalReminderKind = (typeof RENEWAL_REMINDER_KINDS)[number]

export const renewalReminderKindSchema = z.enum(RENEWAL_REMINDER_KINDS)

export const renewalReminderDraftSchema = z.object({
  id: z.string(),
  kind: renewalReminderKindSchema,
  status: z.literal('draft'),
  autoSent: z.literal(false),
  requiresHumanReview: z.literal(true),
  billingCustomerId: z.string(),
  customerName: z.string().nullable(),
  engagementId: z.string().nullable(),
  engagementKey: z.string().nullable(),
  engagementName: z.string().nullable(),
  agreementId: z.string().nullable(),
  agreementNumber: z.number().nullable(),
  agreementTitle: z.string().nullable(),
  dueAt: z.number(),
  daysRemaining: z.number(),
  isExpired: z.boolean(),
  recipientContactId: z.string().nullable(),
  recipientName: z.string().nullable(),
  recipientEmail: z.string().nullable(),
  recipientUnavailable: z.boolean(),
  subject: z.string(),
  body: z.string(),
})

export type RenewalReminderDraft = z.infer<typeof renewalReminderDraftSchema>

export const renewalsListResponseSchema = createListEnvelopeSchema(
  renewalReminderDraftSchema
)

export type RenewalsListResponse = CustomersListEnvelope<RenewalReminderDraft>

export const clientChangelogGoalSchema = z.object({
  id: z.string(),
  name: z.string(),
})

export type ClientChangelogGoal = z.infer<typeof clientChangelogGoalSchema>

export const clientChangelogReleaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  releaseDate: z.number().nullable(),
  releasedAt: z.number().nullable(),
})

export type ClientChangelogRelease = z.infer<
  typeof clientChangelogReleaseSchema
>

export const clientChangelogIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
})

export type ClientChangelogIssue = z.infer<typeof clientChangelogIssueSchema>

export const clientChangelogEntrySchema = z.object({
  deliverableId: z.string(),
  name: z.string(),
  description: z.string(),
  projectId: z.string(),
  acceptedAt: z.number(),
  approvalDecision: approvalDecisionSchema.nullable(),
  approvalExceptions: z.string().nullable(),
  previewUrl: z.string().nullable(),
  goal: clientChangelogGoalSchema.nullable(),
  release: clientChangelogReleaseSchema.nullable(),
  issues: z.array(clientChangelogIssueSchema),
})

export type ClientChangelogEntry = z.infer<typeof clientChangelogEntrySchema>

export const engagementChangelogResponseSchema = z.object({
  object: z.literal('projects.engagement-changelog'),
  engagementId: z.string(),
  engagementKey: z.string(),
  engagementName: z.string(),
  generatedAt: z.number(),
  entries: z.array(clientChangelogEntrySchema),
  hasMore: z.boolean(),
  totalCount: z.number(),
})

export type EngagementChangelogResponse = z.infer<
  typeof engagementChangelogResponseSchema
>
