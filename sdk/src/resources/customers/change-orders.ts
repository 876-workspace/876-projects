import type { RequestOptions, Result } from '../../types.js'
import {
  changeOrderSchema,
  createChangeOrderQuoteResultSchema,
  createListEnvelopeSchema,
  customersModuleRoot,
  delegationAuthorizationResultSchema,
  estimatorContextResultSchema,
  promoteChangeOrderResultSchema,
  runChangeOrderEstimateResultSchema,
  type AiChangeOrderImpactDraft,
  type ChangeOrderDto,
  type ChangeOrderStatus,
  type CreateChangeOrderQuoteResult,
  type CustomersListEnvelope,
  type DelegationAuthorizationResult,
  type EstimatorContextResult,
  type PromoteChangeOrderResult,
  type RunChangeOrderEstimateResult,
  type ScopeBaselineDeliverableSnapshot,
  type ScopeBaselineRequirementSnapshot,
  type ScopeChangeKind,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ChangeOrderScopeChangeInputItem = {
  kind: ScopeChangeKind
  requirementId?: string
  title?: string
  acceptance?: string[]
}

export type ChangeOrderEffortEstimateInput = {
  low: number
  high: number
  unit?: 'hours'
  assumptions?: string
}

export type ChangeOrderImpactInput = {
  scopeChanges?: ChangeOrderScopeChangeInputItem[]
  scheduleImpact?: string
  effortEstimate?: ChangeOrderEffortEstimateInput | null
  risks?: string[]
  dependenciesOnClient?: string[]
  openQuestions?: string[]
}

export type ListChangeOrdersInput = {
  engagementId?: string
  status?: ChangeOrderStatus
  fromBaselineId?: string
  limit?: number
  offset?: number
}

export type CreateChangeOrderInput = {
  engagementId: string
  fromBaselineId: string
  title: string
  impact?: ChangeOrderImpactInput
  issueIds?: string[]
  clientRequestIds?: string[]
  quoteId?: string | null
}

export type CreateChangeOrderForEngagementInput = Omit<
  CreateChangeOrderInput,
  'engagementId'
> & {
  engagementId?: string
}

export type UpdateChangeOrderInput = {
  title?: string
  impact?: ChangeOrderImpactInput
  quoteId?: string | null
}

export type TransitionChangeOrderInput = {
  status: ChangeOrderStatus
}

export type LinkChangeOrderIssuesInput = {
  issueIds: string[]
  mode?: 'add' | 'replace'
}

export type BillingQuoteLineInput = {
  itemId?: string | null
  priceId?: string | null
  description?: string | null
  quantity?: number
  unitAmount?: number | string | null
  taxAmount?: number | string
  discountAmount?: number | string
}

export type CreateChangeOrderQuoteInput = {
  priceListId?: string | null
  currency?: string
  issueAt?: number
  expiresAt?: number
  notes?: string | null
  terms?: string | null
  lines: BillingQuoteLineInput[]
  idempotencyKey?: string
  replace?: boolean
}

export type PromoteChangeOrderToBaselineInput = {
  requirementIssueIds?: string[]
  requirements?: ScopeBaselineRequirementSnapshot[]
  removeIssueIds?: string[]
  deliverables?: ScopeBaselineDeliverableSnapshot[]
  exclusions?: string[]
  assumptions?: string[]
  quoteId?: string | null
  linkChangeOrderApproval?: boolean
}

export type RunEstimateInput = {
  draft?: AiChangeOrderImpactDraft
}

export type DelegationCheckInput = {
  issueIds: string[]
  enforce?: boolean
}

const changeOrderListSchema = createListEnvelopeSchema(changeOrderSchema)

function changeOrdersRoot(organizationId: string): string {
  return `${customersModuleRoot(organizationId)}/change-orders`
}

function changeOrderPath(
  organizationId: string,
  changeOrderId: string
): string {
  return `${changeOrdersRoot(organizationId)}/${encodeURIComponent(changeOrderId)}`
}

function engagementChangeOrdersPath(
  organizationId: string,
  engagementId: string
): string {
  return `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/change-orders`
}

/**
 * SDK client resource for Phase 03 ChangeOrders, estimator AI drafts,
 * Billing quote creation, baseline promotion, and issue delegation checks.
 */
export function createChangeOrdersResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      query?: ListChangeOrdersInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ChangeOrderDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: changeOrdersRoot(organizationId),
          query,
          signal: options.signal,
        },
        changeOrderListSchema
      )
    },

    listForEngagement(
      organizationId: string,
      engagementId: string,
      query?: Omit<ListChangeOrdersInput, 'engagementId'>,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ChangeOrderDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementChangeOrdersPath(organizationId, engagementId),
          query,
          signal: options.signal,
        },
        changeOrderListSchema
      )
    },

    create(
      organizationId: string,
      engagementId: string,
      input: CreateChangeOrderForEngagementInput,
      options: RequestOptions = {}
    ): Promise<Result<ChangeOrderDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: engagementChangeOrdersPath(organizationId, engagementId),
          body: input,
          signal: options.signal,
        },
        changeOrderSchema
      )
    },

    retrieve(
      organizationId: string,
      changeOrderId: string,
      options: RequestOptions = {}
    ): Promise<Result<ChangeOrderDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: changeOrderPath(organizationId, changeOrderId),
          signal: options.signal,
        },
        changeOrderSchema
      )
    },

    update(
      organizationId: string,
      changeOrderId: string,
      input: UpdateChangeOrderInput,
      options: RequestOptions = {}
    ): Promise<Result<ChangeOrderDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: changeOrderPath(organizationId, changeOrderId),
          body: input,
          signal: options.signal,
        },
        changeOrderSchema
      )
    },

    transition(
      organizationId: string,
      changeOrderId: string,
      input: TransitionChangeOrderInput,
      options: RequestOptions = {}
    ): Promise<Result<ChangeOrderDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrderPath(organizationId, changeOrderId)}/transition`,
          body: input,
          signal: options.signal,
        },
        changeOrderSchema
      )
    },

    linkIssues(
      organizationId: string,
      changeOrderId: string,
      input: LinkChangeOrderIssuesInput,
      options: RequestOptions = {}
    ): Promise<Result<ChangeOrderDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrderPath(organizationId, changeOrderId)}/issues`,
          body: input,
          signal: options.signal,
        },
        changeOrderSchema
      )
    },

    createQuote(
      organizationId: string,
      changeOrderId: string,
      input: CreateChangeOrderQuoteInput,
      options: RequestOptions = {}
    ): Promise<Result<CreateChangeOrderQuoteResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrderPath(organizationId, changeOrderId)}/quote`,
          body: input,
          signal: options.signal,
        },
        createChangeOrderQuoteResultSchema
      )
    },

    promoteBaseline(
      organizationId: string,
      changeOrderId: string,
      input: PromoteChangeOrderToBaselineInput = {},
      options: RequestOptions = {}
    ): Promise<Result<PromoteChangeOrderResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrderPath(organizationId, changeOrderId)}/promote-baseline`,
          body: input,
          signal: options.signal,
        },
        promoteChangeOrderResultSchema
      )
    },

    getEstimateContext(
      organizationId: string,
      changeOrderId: string,
      options: RequestOptions = {}
    ): Promise<Result<EstimatorContextResult>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${changeOrderPath(organizationId, changeOrderId)}/estimate-context`,
          signal: options.signal,
        },
        estimatorContextResultSchema
      )
    },

    runEstimate(
      organizationId: string,
      changeOrderId: string,
      input: RunEstimateInput = {},
      options: RequestOptions = {}
    ): Promise<Result<RunChangeOrderEstimateResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrderPath(organizationId, changeOrderId)}/estimate`,
          body: input,
          signal: options.signal,
        },
        runChangeOrderEstimateResultSchema
      )
    },

    checkIssuesDelegation(
      organizationId: string,
      input: DelegationCheckInput,
      options: RequestOptions = {}
    ): Promise<Result<DelegationAuthorizationResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${changeOrdersRoot(organizationId)}/delegation-check`,
          body: input,
          signal: options.signal,
        },
        delegationAuthorizationResultSchema
      )
    },

    checkIssueDelegation(
      organizationId: string,
      issueId: string,
      options: RequestOptions = {}
    ): Promise<Result<DelegationAuthorizationResult>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/issues/${encodeURIComponent(issueId)}/delegation-authorization`,
          signal: options.signal,
        },
        delegationAuthorizationResultSchema
      )
    },
  }
}

export type ChangeOrdersResource = ReturnType<typeof createChangeOrdersResource>
