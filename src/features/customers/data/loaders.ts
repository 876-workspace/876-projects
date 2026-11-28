import type { ClientError } from '@876/projects'
import type {
  AgreementDto,
  DeliverableDto,
  DocumentEntryDto,
  ListDocumentEntriesInput,
  ApprovalDto,
  ChangeOrderDto,
  ClientRequestDetailDto,
  ClientRequestDto,
  CustomerDetailDto,
  CustomerProjectLinkDto,
  CustomerProjectSummary,
  ContactAccessDto,
  CustomerSummaryDto,
  DelegationAuthorizationResult,
  EngagementChangelogResponse,
  EngagementCloseReadinessResponse,
  EngagementDto,
  EstimatorContextResult,
  GetEngagementChangelogInput,
  HandoverChecklistResponse,
  ListApprovalsInput,
  ListChangeOrdersInput,
  ListClientRequestsInput,
  ListContactAccessInput,
  ListCustomersInput,
  ListEngagementRenewalsInput,
  ListEngagementRequestsInput,
  ListEngagementsInput,
  ListRenewalsInput,
  ListScopeBaselinesInput,
  RenewalReminderDraft,
  ScopeBaselineDto,
  TriageContextResult,
} from '@876/projects/customers'
import type { HostedWebContext } from './context.js'

const GENERIC_FAILURE = 'The data could not be loaded.'

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as Pick<ClientError, 'message'>).message
    if (typeof message === 'string' && message) return message
  }
  return GENERIC_FAILURE
}

export type CustomersLoaded<T> =
  | { status: 'ok'; data: T }
  | { status: 'error'; message: string; code?: string }

export function customerErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && code) return code
  }
  return undefined
}

export function customerErrorMessage(error: unknown): string {
  const base = errorMessage(error)
  if (error && typeof error === 'object' && 'description' in error) {
    const description = (error as { description?: unknown }).description
    if (
      typeof description === 'string' &&
      description.trim() &&
      description.trim() !== base
    ) {
      return `${base}: ${description.trim()}`
    }
  }
  return base
}

function failCustomer(error: unknown): CustomersLoaded<never> {
  const code = customerErrorCode(error)
  return {
    status: 'error',
    message: customerErrorMessage(error),
    ...(code ? { code } : {}),
  }
}

async function guardCustomer<T>(
  run: () => Promise<CustomersLoaded<T>>
): Promise<CustomersLoaded<T>> {
  try {
    return await run()
  } catch (error) {
    return failCustomer(error)
  }
}

export function loadCustomers(
  ctx: HostedWebContext,
  query?: ListCustomersInput
): Promise<CustomersLoaded<CustomerSummaryDto[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.customers.list(ctx.organizationId, query)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadCustomerDetail(
  ctx: HostedWebContext,
  customerId: string
): Promise<CustomersLoaded<CustomerDetailDto>> {
  return guardCustomer(async () => {
    const res = await ctx.client.customers.get(ctx.organizationId, customerId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadEngagements(
  ctx: HostedWebContext,
  query?: ListEngagementsInput
): Promise<CustomersLoaded<EngagementDto[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.engagements.list(ctx.organizationId, query)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadEngagementDetail(
  ctx: HostedWebContext,
  engagementId: string
): Promise<CustomersLoaded<EngagementDto>> {
  return guardCustomer(async () => {
    const res = await ctx.client.engagements.get(
      ctx.organizationId,
      engagementId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadProjectCustomers(
  ctx: HostedWebContext,
  projectId: string
): Promise<CustomersLoaded<CustomerProjectLinkDto[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.customers.listProjectCustomers(
      ctx.organizationId,
      projectId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export async function loadProjectOptions(
  ctx: HostedWebContext
): Promise<CustomerProjectSummary[]> {
  if (!ctx.client.projects) return []
  try {
    const res = await ctx.client.projects.list(ctx.organizationId, {
      limit: 100,
    })
    if (res.error) return []
    return res.data.data.map((project) => ({
      id: project.id,
      key: project.key,
      name: project.name,
    }))
  } catch {
    return []
  }
}

export function loadRequests(
  ctx: HostedWebContext,
  query?: ListClientRequestsInput
): Promise<CustomersLoaded<ClientRequestDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.clientRequests.list(ctx.organizationId, query)
        : await ctx.client.clientRequests.list(ctx.organizationId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadEngagementRequests(
  ctx: HostedWebContext,
  engagementId: string,
  query?: ListEngagementRequestsInput
): Promise<CustomersLoaded<ClientRequestDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.clientRequests.listForEngagement(
            ctx.organizationId,
            engagementId,
            query
          )
        : await ctx.client.clientRequests.listForEngagement(
            ctx.organizationId,
            engagementId
          )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadRequestDetail(
  ctx: HostedWebContext,
  requestId: string
): Promise<CustomersLoaded<ClientRequestDetailDto>> {
  return guardCustomer(async () => {
    const res = await ctx.client.clientRequests.retrieve(
      ctx.organizationId,
      requestId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadRequestTriageContext(
  ctx: HostedWebContext,
  requestId: string
): Promise<CustomersLoaded<TriageContextResult>> {
  return guardCustomer(async () => {
    const res = await ctx.client.clientRequests.getTriageContext(
      ctx.organizationId,
      requestId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadEngagementBaselines(
  ctx: HostedWebContext,
  engagementId: string,
  query?: ListScopeBaselinesInput
): Promise<CustomersLoaded<ScopeBaselineDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.scopeBaselines.list(
            ctx.organizationId,
            engagementId,
            query
          )
        : await ctx.client.scopeBaselines.list(ctx.organizationId, engagementId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadChangeOrders(
  ctx: HostedWebContext,
  query?: ListChangeOrdersInput
): Promise<CustomersLoaded<ChangeOrderDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.changeOrders.list(ctx.organizationId, query)
        : await ctx.client.changeOrders.list(ctx.organizationId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadEngagementChangeOrders(
  ctx: HostedWebContext,
  engagementId: string,
  query?: Omit<ListChangeOrdersInput, 'engagementId'>
): Promise<CustomersLoaded<ChangeOrderDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.changeOrders.listForEngagement(
            ctx.organizationId,
            engagementId,
            query
          )
        : await ctx.client.changeOrders.listForEngagement(
            ctx.organizationId,
            engagementId
          )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadChangeOrderDetail(
  ctx: HostedWebContext,
  changeOrderId: string
): Promise<CustomersLoaded<ChangeOrderDto>> {
  return guardCustomer(async () => {
    const res = await ctx.client.changeOrders.retrieve(
      ctx.organizationId,
      changeOrderId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadChangeOrderEstimateContext(
  ctx: HostedWebContext,
  changeOrderId: string
): Promise<CustomersLoaded<EstimatorContextResult>> {
  return guardCustomer(async () => {
    const res = await ctx.client.changeOrders.getEstimateContext(
      ctx.organizationId,
      changeOrderId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function checkIssuesDelegation(
  ctx: HostedWebContext,
  issueIds: readonly string[]
): Promise<CustomersLoaded<DelegationAuthorizationResult>> {
  if (issueIds.length === 0) {
    return Promise.resolve({
      status: 'ok',
      data: {
        object: 'projects.delegation-authorization',
        authorized: true,
        checkedIssueIds: [],
        blockedBy: [],
      },
    })
  }
  return guardCustomer(async () => {
    const res = await ctx.client.changeOrders.checkIssuesDelegation(
      ctx.organizationId,
      { issueIds: [...issueIds] }
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadApprovals(
  ctx: HostedWebContext,
  query?: ListApprovalsInput
): Promise<CustomersLoaded<ApprovalDto[]>> {
  return guardCustomer(async () => {
    const res =
      query !== undefined
        ? await ctx.client.approvals.list(ctx.organizationId, query)
        : await ctx.client.approvals.list(ctx.organizationId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadAgreements(
  ctx: HostedWebContext
): Promise<CustomersLoaded<AgreementDto[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.agreements.list(ctx.organizationId)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadDocumentEntries(
  ctx: HostedWebContext,
  query: ListDocumentEntriesInput
): Promise<CustomersLoaded<DocumentEntryDto[]>> {
  return guardCustomer(async () => {
    const items: DocumentEntryDto[] = []
    while (true) {
      const res = await ctx.client.documentRegister.list(ctx.organizationId, {
        ...query,
        limit: 200,
        offset: items.length,
      })
      if (res.error) return failCustomer(res.error)
      items.push(...res.data.data)
      if (!res.data.has_more) return { status: 'ok', data: items }
      if (!res.data.data.length)
        return {
          status: 'error',
          message: 'Documents could not be loaded completely.',
        }
    }
  })
}

export function loadEngagementDeliverables(
  ctx: HostedWebContext,
  engagementId: string
): Promise<CustomersLoaded<DeliverableDto[]>> {
  return guardCustomer(async () => {
    const items: DeliverableDto[] = []
    while (true) {
      const res = await ctx.client.deliverables.listForEngagement(
        ctx.organizationId,
        engagementId,
        { limit: 200, offset: items.length }
      )
      if (res.error) return failCustomer(res.error)
      items.push(...res.data.data)
      if (!res.data.has_more) return { status: 'ok', data: items }
      if (res.data.data.length === 0)
        return {
          status: 'error',
          message: 'Deliverables could not be loaded completely.',
        }
    }
  })
}

export function loadContactAccess(
  ctx: HostedWebContext,
  query: ListContactAccessInput = {}
): Promise<CustomersLoaded<ContactAccessDto[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.contactAccess.list(ctx.organizationId, {
      includeRevoked: true,
      ...query,
    })
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadHandoverChecklist(
  ctx: HostedWebContext,
  engagementId: string
): Promise<CustomersLoaded<HandoverChecklistResponse>> {
  return guardCustomer(async () => {
    const res = await ctx.client.handover.getChecklist(
      ctx.organizationId,
      engagementId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadEngagementCloseReadiness(
  ctx: HostedWebContext,
  engagementId: string
): Promise<CustomersLoaded<EngagementCloseReadinessResponse>> {
  return guardCustomer(async () => {
    const res = await ctx.client.engagements.getCloseReadiness(
      ctx.organizationId,
      engagementId
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}

export function loadRenewals(
  ctx: HostedWebContext,
  query: ListRenewalsInput = {}
): Promise<CustomersLoaded<RenewalReminderDraft[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.renewals.list(ctx.organizationId, query)
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadEngagementRenewals(
  ctx: HostedWebContext,
  engagementId: string,
  query: ListEngagementRenewalsInput = {}
): Promise<CustomersLoaded<RenewalReminderDraft[]>> {
  return guardCustomer(async () => {
    const res = await ctx.client.renewals.listForEngagement(
      ctx.organizationId,
      engagementId,
      query
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadEngagementChangelog(
  ctx: HostedWebContext,
  engagementId: string,
  query: GetEngagementChangelogInput = {}
): Promise<CustomersLoaded<EngagementChangelogResponse>> {
  return guardCustomer(async () => {
    const res = await ctx.client.changelog.getForEngagement(
      ctx.organizationId,
      engagementId,
      query
    )
    return res.error
      ? failCustomer(res.error)
      : { status: 'ok', data: res.data }
  })
}
