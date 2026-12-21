import type {
  CustomerProjectLink,
  Engagement,
  EngagementProject,
} from '../../db/generated/prisma/client.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js'
import type { ApprovalDto } from './approvals.serializers.js'
import type {
  CustomersBillingCustomer,
  CustomersBillingCustomerContact,
} from './billing.js'
import type {
  CustomerProjectRole,
  EngagementProjectRole,
  EngagementStatus,
  EngagementType,
} from './customers.schemas.js'
import type { HostProject } from './host-reads.js'

export type CustomerProjectSummary = {
  id: string
  key: string
  name: string
}

export type BillingContactRefDto = {
  id: string
  userId: string | null
  salutation: string | null
  firstName: string | null
  lastName: string | null
  email: string | null
  workPhone: string | null
  mobilePhone: string | null
  isPrimary: boolean
}

export type CustomerBillingRefDto = {
  id: string
  name: string
  organizationName: string | null
  email: string | null
  phone: string | null
  status: string
  customerType: string
  customerKind: string | null
  defaultCurrency: string | null
  primaryContact: BillingContactRefDto | null
}

export type CustomerSummaryDto = {
  object: 'projects.customer'
  id: string
  customerType: string
  customerKind: string | null
  name: string
  organizationName: string | null
  email: string | null
  phone: string | null
  workPhone: string | null
  status: string
  defaultCurrency: string | null
  primaryContact: BillingContactRefDto | null
  projectLinkCount: number
  engagementCount: number
  activeEngagementCount: number
}

export type CustomerProjectLinkDto = {
  object: 'projects.customer-project-link'
  id: string
  tenantId: string
  projectId: string
  billingCustomerId: string
  role: CustomerProjectRole
  isPrimary: boolean
  customer: CustomerBillingRefDto | null
  project: CustomerProjectSummary | null
  createdAt: number
}

export type EngagementProjectDto = {
  object: 'projects.engagement-project'
  tenantId: string
  engagementId: string
  projectId: string
  role: EngagementProjectRole
  project: CustomerProjectSummary | null
  createdAt: number
}

export type EngagementDto = {
  object: 'projects.engagement'
  id: string
  tenantId: string
  number: number
  key: string
  billingCustomerId: string
  billingProjectId: string | null
  name: string
  type: EngagementType
  status: EngagementStatus
  ownerUserId: string
  primaryContactId: string | null
  startsAt: number | null
  targetEndAt: number | null
  completedAt: number | null
  warrantyEndsAt: number | null
  coverageNotes: string | null
  customer: CustomerBillingRefDto | null
  projects: EngagementProjectDto[]
  createdAt: number
  updatedAt: number
}

export type CustomerDetailDto = CustomerSummaryDto & {
  projectLinks: CustomerProjectLinkDto[]
  engagements: EngagementDto[]
}

export type CustomerTenantCounts = {
  projectLinkCount: number
  engagementCount: number
  activeEngagementCount: number
}

function serializeContact(
  contact: CustomersBillingCustomerContact | null | undefined
): BillingContactRefDto | null {
  if (!contact) return null
  return {
    id: contact.id,
    userId: contact.userId ?? null,
    salutation: contact.salutation ?? null,
    firstName: contact.firstName ?? null,
    lastName: contact.lastName ?? null,
    email: contact.email ?? null,
    workPhone: contact.workPhone ?? null,
    mobilePhone: contact.mobilePhone ?? null,
    isPrimary: contact.isPrimary,
  }
}

export function serializeCustomerRef(
  customer: CustomersBillingCustomer | null | undefined
): CustomerBillingRefDto | null {
  if (!customer) return null
  return {
    id: customer.id,
    name: customer.name,
    organizationName: customer.organizationName ?? null,
    email: customer.email ?? null,
    phone: customer.phone ?? null,
    status: customer.status,
    customerType: customer.customerType,
    customerKind: customer.customerKind ?? null,
    defaultCurrency: customer.defaultCurrency ?? null,
    primaryContact: serializeContact(customer.primaryContact),
  }
}

export function serializeCustomerSummary(
  customer: CustomersBillingCustomer,
  counts: CustomerTenantCounts = {
    projectLinkCount: 0,
    engagementCount: 0,
    activeEngagementCount: 0,
  }
): CustomerSummaryDto {
  return {
    object: 'projects.customer',
    id: customer.id,
    customerType: customer.customerType,
    customerKind: customer.customerKind ?? null,
    name: customer.name,
    organizationName: customer.organizationName ?? null,
    email: customer.email ?? null,
    phone: customer.phone ?? null,
    workPhone: customer.workPhone ?? null,
    status: customer.status,
    defaultCurrency: customer.defaultCurrency ?? null,
    primaryContact: serializeContact(customer.primaryContact),
    projectLinkCount: counts.projectLinkCount,
    engagementCount: counts.engagementCount,
    activeEngagementCount: counts.activeEngagementCount,
  }
}

export function serializeProjectSummary(
  project: HostProject | null | undefined
): CustomerProjectSummary | null {
  if (!project) return null
  return {
    id: project.id,
    key: project.key,
    name: project.name,
  }
}

export function serializeCustomerProjectLink(
  row: CustomerProjectLink,
  context: {
    customer?: CustomersBillingCustomer | null
    project?: HostProject | null
  } = {}
): CustomerProjectLinkDto {
  return {
    object: 'projects.customer-project-link',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    billingCustomerId: row.billingCustomerId,
    role: row.role as CustomerProjectRole,
    isPrimary: row.isPrimary,
    customer: serializeCustomerRef(context.customer),
    project: serializeProjectSummary(context.project),
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

export function serializeEngagementProject(
  row: EngagementProject,
  project?: HostProject | null
): EngagementProjectDto {
  return {
    object: 'projects.engagement-project',
    tenantId: row.tenantId,
    engagementId: row.engagementId,
    projectId: row.projectId,
    role: row.role as EngagementProjectRole,
    project: serializeProjectSummary(project),
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

export function serializeEngagement(
  row: Engagement & { projects: EngagementProject[] },
  context: {
    customer?: CustomersBillingCustomer | null
    projectsMap?: Map<string, HostProject>
  } = {}
): EngagementDto {
  return {
    object: 'projects.engagement',
    id: row.id,
    tenantId: row.tenantId,
    number: row.number,
    key: `ENG-${row.number}`,
    billingCustomerId: row.billingCustomerId,
    billingProjectId: row.billingProjectId,
    name: row.name,
    type: row.type as EngagementType,
    status: row.status as EngagementStatus,
    ownerUserId: row.ownerUserId,
    primaryContactId: row.primaryContactId,
    startsAt: nullableFromDbUnixSeconds(row.startsAt),
    targetEndAt: nullableFromDbUnixSeconds(row.targetEndAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    warrantyEndsAt: nullableFromDbUnixSeconds(row.warrantyEndsAt),
    coverageNotes: row.coverageNotes,
    customer: serializeCustomerRef(context.customer),
    projects: row.projects.map((link) =>
      serializeEngagementProject(link, context.projectsMap?.get(link.projectId))
    ),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export type CloseReadinessBlockingCode =
  | 'pending_requests'
  | 'unaccepted_deliverables'
  | 'incomplete_handover'
  | 'invalid_status'

export type CloseReadinessBlockingReasonDto = {
  code: CloseReadinessBlockingCode
  message: string
  count: number
}

export type CloseReadinessPendingRequestDto = {
  id: string
  number: number
  subject: string | null
  classification: string
}

export type CloseReadinessDeliverableDto = {
  id: string
  name: string
  status: string
}

export type CloseReadinessHandoverItemDto = {
  id: string
  category: string
  title: string
  status: string
}

export type EngagementCloseReadinessDto = {
  object: 'projects.engagement-close-readiness'
  engagementId: string
  currentStatus: EngagementStatus
  canClose: boolean
  blockingReasons: CloseReadinessBlockingReasonDto[]
  pendingRequests: CloseReadinessPendingRequestDto[]
  unacceptedDeliverables: CloseReadinessDeliverableDto[]
  incompleteRequiredHandoverItems: CloseReadinessHandoverItemDto[]
  handoverApproval: ApprovalDto | null
}

export function serializeEngagementCloseReadiness(input: {
  engagementId: string
  currentStatus: EngagementStatus
  blockingReasons: CloseReadinessBlockingReasonDto[]
  pendingRequests: CloseReadinessPendingRequestDto[]
  unacceptedDeliverables: CloseReadinessDeliverableDto[]
  incompleteRequiredHandoverItems: CloseReadinessHandoverItemDto[]
  handoverApproval: ApprovalDto | null
}): EngagementCloseReadinessDto {
  return {
    object: 'projects.engagement-close-readiness',
    engagementId: input.engagementId,
    currentStatus: input.currentStatus,
    canClose: input.blockingReasons.length === 0,
    blockingReasons: input.blockingReasons,
    pendingRequests: input.pendingRequests,
    unacceptedDeliverables: input.unacceptedDeliverables,
    incompleteRequiredHandoverItems: input.incompleteRequiredHandoverItems,
    handoverApproval: input.handoverApproval,
  }
}
