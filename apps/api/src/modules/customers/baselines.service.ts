import { getPrisma } from './customers-db.repository.js'
import {
  getError,
  type HttpStatusCode,
  type ProjectsError,
  type ProjectsErrorCode,
} from './kernel/errors.js'
import {
  hashScopeBaselineSnapshot,
  type ScopeBaselineRequirementSnapshot,
  type ScopeBaselineSnapshot,
} from './kernel/hash.js'
import type { ListPayload, ServiceResult } from './kernel/result.js'
import { nowUnixSeconds } from './kernel/timestamps.js'
import * as repository from './baselines.repository.js'
import {
  APPROVED_CHANGE_ORDER_STATUSES,
  EDITABLE_CHANGE_ORDER_STATUSES,
  EMPTY_CHANGE_ORDER_IMPACT,
  type ChangeOrderStatus,
  type CreateChangeOrderInput,
  type CreateChangeOrderQuoteInput,
  type CreateScopeBaselineInput,
  type DelegationCheckInput,
  type LinkChangeOrderIssuesInput,
  type ListChangeOrdersQuery,
  type ListScopeBaselinesQuery,
  type PromoteChangeOrderToBaselineInput,
  type TransitionChangeOrderInput,
  type UpdateChangeOrderInput,
  type UpdateScopeBaselineInput,
} from './baselines.schemas.js'
import {
  parseChangeOrderImpact,
  parseScopeBaselineSnapshot,
  serializeChangeOrder,
  serializeScopeBaseline,
  type ChangeOrderDto,
  type ScopeBaselineDto,
} from './baselines.serializers.js'
import {
  createBillingQuote,
  retrieveBillingQuote,
  type CustomersBilling,
  type CustomersBillingQuote,
  type CustomersBillingQuoteCreateParams,
} from './billing.js'
import * as hostReads from './host-reads.js'

export const CHANGE_ORDER_TRANSITIONS: Record<
  ChangeOrderStatus,
  readonly ChangeOrderStatus[]
> = {
  draft: ['assessed', 'internal_review', 'sent', 'withdrawn'],
  assessed: ['draft', 'internal_review', 'sent', 'withdrawn'],
  internal_review: ['draft', 'assessed', 'sent', 'declined', 'withdrawn'],
  sent: ['internal_review', 'approved', 'declined', 'withdrawn', 'expired'],
  approved: ['scheduled', 'implemented', 'closed'],
  scheduled: ['implemented', 'closed'],
  implemented: ['closed'],
  declined: [],
  withdrawn: [],
  expired: [],
  closed: [],
}

const APPROVED_ORDER_STATUS_SET = new Set<string>(APPROVED_CHANGE_ORDER_STATUSES)
const EDITABLE_ORDER_STATUS_SET = new Set<string>(EDITABLE_CHANGE_ORDER_STATUSES)

export class CustomersDomainError extends Error implements ProjectsError {
  readonly code: ProjectsErrorCode
  readonly httpStatus: HttpStatusCode
  readonly param?: string
  readonly description?: string
  readonly details?: Record<string, unknown>

  constructor(error: ProjectsError) {
    super(error.message)
    this.name = 'CustomersDomainError'
    this.code = error.code
    this.httpStatus = error.httpStatus
    this.param = error.param
    this.description = error.description
    this.details = error.details
  }
}

export type DelegationBlockerDto = {
  issueId: string
  changeOrderId: string
  changeOrderNumber: number
  key: string
  title: string
  status: ChangeOrderStatus
}

export type DelegationAuthorizationResult = {
  object: 'projects.delegation-authorization'
  authorized: boolean
  checkedIssueIds: string[]
  blockedBy: DelegationBlockerDto[]
}

export type CreateChangeOrderQuoteResult = {
  object: 'projects.change-order-quote'
  changeOrder: ChangeOrderDto
  quote: CustomersBillingQuote
}

export type PromoteChangeOrderResult = {
  object: 'projects.promoted-baseline'
  baseline: ScopeBaselineDto
  changeOrder: ChangeOrderDto
}

export type BaselinesServicePrisma = repository.BaselinesRepositoryPrisma &
  hostReads.HostReadsPrisma &
  hostReads.HostIssuesPrisma

export type BaselinesServiceDeps = {
  billing: CustomersBilling
  prisma?: BaselinesServicePrisma
}

export type BaselinesService = ReturnType<typeof createBaselinesService>

function dedupeStrings(values: readonly string[] | undefined): string[] {
  if (!values || values.length === 0) return []
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}

/**
 * Checks whether the given Issues are cleared for agent delegation. Issues not
 * linked to any ChangeOrder are authorized; Issues linked to any ChangeOrder
 * not yet in `approved | scheduled | implemented | closed` are blocked.
 */
export async function checkIssuesDelegationAuthorization(
  tenantId: string,
  issueIds: readonly string[],
  options?: { prisma?: repository.BaselinesIssueCheckPrisma }
): Promise<DelegationAuthorizationResult> {
  const checkedIssueIds = dedupeStrings(issueIds)
  if (checkedIssueIds.length === 0) {
    return {
      object: 'projects.delegation-authorization',
      authorized: true,
      checkedIssueIds: [],
      blockedBy: [],
    }
  }

  const db =
    options && options.prisma ? options.prisma : getPrisma()
  const records = await repository.findUnapprovedChangeOrdersForIssues(
    db,
    tenantId,
    checkedIssueIds
  )
  const blockedBy: DelegationBlockerDto[] = records.map((record) => ({
    issueId: record.issueId,
    changeOrderId: record.changeOrderId,
    changeOrderNumber: record.changeOrderNumber,
    key: `CO-${record.changeOrderNumber}`,
    title: record.title,
    status: record.status as ChangeOrderStatus,
  }))

  return {
    object: 'projects.delegation-authorization',
    authorized: blockedBy.length === 0,
    checkedIssueIds,
    blockedBy,
  }
}

/**
 * Enforces D07 delegation gating for Issues linked to unapproved ChangeOrders.
 * Throws a `CustomersDomainError` (`422 projects/customers-change-order-unapproved`)
 * when any requested Issue is blocked by an unapproved ChangeOrder.
 */
export async function assertIssuesAuthorizedForDelegation(
  tenantId: string,
  issueIds: readonly string[],
  options?: { prisma?: repository.BaselinesIssueCheckPrisma }
): Promise<DelegationAuthorizationResult> {
  const result = await checkIssuesDelegationAuthorization(
    tenantId,
    issueIds,
    options
  )
  if (!result.authorized) {
    throw new CustomersDomainError(
      getError('projects/customers-change-order-unapproved', {
        param: 'issueIds',
        description:
          'One or more issues are linked to an unapproved ChangeOrder and cannot be delegated until approved.',
        details: {
          blockedIssueIds: [
            ...new Set(result.blockedBy.map((blocker) => blocker.issueId)),
          ],
          blockedBy: result.blockedBy,
        },
      })
    )
  }
  return result
}

export function createBaselinesService(deps: BaselinesServiceDeps) {
  const db = (): BaselinesServicePrisma => deps.prisma ?? getPrisma()

  async function requireTenant(organizationId: string) {
    const tenant = await hostReads.resolveTenant(organizationId, db())
    if (!tenant) {
      return {
        data: null,
        error: getError('projects/tenant-not-found', {
          details: { organizationId },
        }),
      } as const
    }
    return { data: tenant, error: null } as const
  }

  async function requireTenantIssuesExist(
    tenantId: string,
    issueIds: readonly string[],
    param = 'issueIds'
  ): Promise<ServiceResult<hostReads.HostIssue[]>> {
    const uniqueIds = dedupeStrings(issueIds)
    if (uniqueIds.length === 0) {
      return { data: [], error: null }
    }
    const found = await hostReads.resolveIssuesByIds(tenantId, uniqueIds, db())
    const foundSet = new Set(found.map((issue) => issue.id))
    const missing = uniqueIds.filter((id) => !foundSet.has(id))
    if (missing.length > 0) {
      return {
        data: null,
        error: getError('projects/customers-issue-not-found', {
          param,
          details: { issueId: missing[0], missingIssueIds: missing },
        }),
      }
    }
    return { data: found, error: null }
  }

  async function resolveRequirementsFromIssueIds(
    tenantId: string,
    issueIds: readonly string[],
    param = 'requirementIssueIds'
  ): Promise<ServiceResult<ScopeBaselineRequirementSnapshot[]>> {
    const uniqueIds = dedupeStrings(issueIds)
    if (uniqueIds.length === 0) {
      return { data: [], error: null }
    }
    const issues = await hostReads.resolveIssuesWithAcceptance(
      tenantId,
      uniqueIds,
      db()
    )
    const foundSet = new Set(issues.map((issue) => issue.id))
    const missing = uniqueIds.filter((id) => !foundSet.has(id))
    if (missing.length > 0) {
      return {
        data: null,
        error: getError('projects/customers-issue-not-found', {
          param,
          details: { issueId: missing[0], missingIssueIds: missing },
        }),
      }
    }

    const requirements: ScopeBaselineRequirementSnapshot[] = issues.map(
      (issue) => ({
        issueId: issue.id,
        title: issue.title,
        acceptance: issue.acceptanceCriteria
          .map((criterion) => criterion.description.trim())
          .filter(Boolean),
      })
    )
    return { data: requirements, error: null }
  }

  function mergeRequirements(
    resolvedFromIds: readonly ScopeBaselineRequirementSnapshot[],
    explicit: readonly ScopeBaselineRequirementSnapshot[]
  ): ScopeBaselineRequirementSnapshot[] {
    const mergedByIssue = new Map<string, ScopeBaselineRequirementSnapshot>()
    for (const item of resolvedFromIds) {
      mergedByIssue.set(item.issueId, item)
    }
    for (const item of explicit) {
      mergedByIssue.set(item.issueId, {
        issueId: item.issueId,
        title: item.title,
        acceptance: [...item.acceptance],
      })
    }
    return [...mergedByIssue.values()]
  }

  async function validateOptionalQuoteId(
    organizationId: string,
    engagement: {
      id: string
      billingCustomerId: string
      billingProjectId: string | null
    },
    quoteId: string | null | undefined,
    param = 'quoteId'
  ): Promise<ServiceResult<CustomersBillingQuote | null>> {
    if (!quoteId) {
      return { data: null, error: null }
    }
    const quoteResult = await retrieveBillingQuote(
      deps.billing,
      organizationId,
      quoteId
    )
    if (quoteResult.error !== null) {
      return quoteResult
    }
    const quote = quoteResult.data
    if (
      typeof quote.customerId === 'string' &&
      quote.customerId !== engagement.billingCustomerId
    ) {
      return {
        data: null,
        error: getError('projects/customers-quote-conflict', {
          param,
          description:
            'The Billing quote belongs to a different customer than the Engagement.',
          details: {
            quoteId,
            quoteCustomerId: quote.customerId,
            engagementCustomerId: engagement.billingCustomerId,
          },
        }),
      }
    }
    if (
      typeof quote.billingProjectId === 'string' &&
      engagement.billingProjectId !== null &&
      quote.billingProjectId !== engagement.billingProjectId
    ) {
      return {
        data: null,
        error: getError('projects/customers-billing-project-conflict', {
          param,
          description:
            'The Billing quote belongs to a different Billing project than the Engagement.',
          details: {
            quoteId,
            quoteBillingProjectId: quote.billingProjectId,
            engagementBillingProjectId: engagement.billingProjectId,
          },
        }),
      }
    }
    return { data: quote, error: null }
  }

  return {
    async listScopeBaselines(
      organizationId: string,
      engagementId: string,
      query: ListScopeBaselinesQuery
    ): Promise<ServiceResult<ListPayload<ScopeBaselineDto>>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId },
          }),
        }
      }

      const listed = await repository.listScopeBaselines(
        tenant.data.id,
        engagementId,
        { limit: query.limit, offset: query.offset },
        db()
      )
      return {
        data: {
          generatedAt: nowUnixSeconds(),
          items: listed.items.map(serializeScopeBaseline),
          hasMore: listed.hasMore,
          totalCount: listed.totalCount,
        },
        error: null,
      }
    },

    async getScopeBaseline(
      organizationId: string,
      baselineId: string
    ): Promise<ServiceResult<ScopeBaselineDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const row = await repository.findScopeBaselineById(
        tenant.data.id,
        baselineId,
        db()
      )
      if (!row) {
        return {
          data: null,
          error: getError('projects/customers-baseline-not-found', {
            param: 'baselineId',
            details: { baselineId },
          }),
        }
      }
      return { data: serializeScopeBaseline(row), error: null }
    },

    async createScopeBaseline(
      organizationId: string,
      engagementId: string,
      input: CreateScopeBaselineInput
    ): Promise<ServiceResult<ScopeBaselineDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId },
          }),
        }
      }

      let snapshot: ScopeBaselineSnapshot
      if (input.snapshot !== undefined) {
        const check = await requireTenantIssuesExist(
          tenant.data.id,
          input.snapshot.requirements.map((item) => item.issueId),
          'snapshot.requirements'
        )
        if (check.error) return check
        snapshot = {
          requirements: input.snapshot.requirements.map((req) => ({
            issueId: req.issueId,
            title: req.title,
            acceptance: [...req.acceptance],
          })),
          deliverables: input.snapshot.deliverables.map((d) => ({ ...d })),
          exclusions: [...input.snapshot.exclusions],
          assumptions: [...input.snapshot.assumptions],
          priceReference: { quoteId: input.snapshot.priceReference.quoteId },
        }
      } else {
        const explicitReqs = input.requirements ?? []
        if (explicitReqs.length > 0) {
          const check = await requireTenantIssuesExist(
            tenant.data.id,
            explicitReqs.map((item) => item.issueId),
            'requirements'
          )
          if (check.error) return check
        }
        const resolvedFromIds = await resolveRequirementsFromIssueIds(
          tenant.data.id,
          input.requirementIssueIds ?? [],
          'requirementIssueIds'
        )
        if (resolvedFromIds.error) return resolvedFromIds

        const quoteId = input.priceReference
          ? input.priceReference.quoteId
          : (input.quoteId ?? null)
        snapshot = {
          requirements: mergeRequirements(resolvedFromIds.data, explicitReqs),
          deliverables: (input.deliverables ?? []).map((d) => ({ ...d })),
          exclusions: [...(input.exclusions ?? [])],
          assumptions: [...(input.assumptions ?? [])],
          priceReference: { quoteId },
        }
      }

      const quoteValidation = await validateOptionalQuoteId(
        organizationId,
        engagement,
        snapshot.priceReference.quoteId
      )
      if (quoteValidation.error) return quoteValidation

      const contentHash = hashScopeBaselineSnapshot(snapshot)
      const outcome = await repository.createScopeBaseline(
        tenant.data.id,
        engagementId,
        { snapshot, contentHash },
        db()
      )
      if (outcome.kind === 'engagement_not_found') {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            description: 'Could not allocate ScopeBaseline sequence number.',
            details: { engagementId },
          }),
        }
      }
      return { data: serializeScopeBaseline(outcome.row), error: null }
    },

    async updateScopeBaseline(
      organizationId: string,
      baselineId: string,
      input: UpdateScopeBaselineInput
    ): Promise<ServiceResult<ScopeBaselineDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findScopeBaselineById(
        tenant.data.id,
        baselineId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-baseline-not-found', {
            param: 'baselineId',
            details: { baselineId },
          }),
        }
      }
      if (existing.approvalId !== null) {
        return {
          data: null,
          error: getError('projects/customers-baseline-immutable', {
            param: 'baselineId',
            details: { baselineId, approvalId: existing.approvalId },
          }),
        }
      }

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        existing.engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: existing.engagementId },
          }),
        }
      }

      const currentSnapshot = parseScopeBaselineSnapshot(existing.snapshot)
      let nextSnapshot: ScopeBaselineSnapshot

      if (input.snapshot !== undefined) {
        const check = await requireTenantIssuesExist(
          tenant.data.id,
          input.snapshot.requirements.map((item) => item.issueId),
          'snapshot.requirements'
        )
        if (check.error) return check
        nextSnapshot = {
          requirements: input.snapshot.requirements.map((req) => ({
            issueId: req.issueId,
            title: req.title,
            acceptance: [...req.acceptance],
          })),
          deliverables: input.snapshot.deliverables.map((d) => ({ ...d })),
          exclusions: [...input.snapshot.exclusions],
          assumptions: [...input.snapshot.assumptions],
          priceReference: { quoteId: input.snapshot.priceReference.quoteId },
        }
      } else {
        let nextRequirements = currentSnapshot.requirements
        if (
          input.requirementIssueIds !== undefined ||
          input.requirements !== undefined
        ) {
          const explicitReqs = input.requirements ?? []
          if (explicitReqs.length > 0) {
            const check = await requireTenantIssuesExist(
              tenant.data.id,
              explicitReqs.map((item) => item.issueId),
              'requirements'
            )
            if (check.error) return check
          }
          const resolvedFromIds = await resolveRequirementsFromIssueIds(
            tenant.data.id,
            input.requirementIssueIds ?? [],
            'requirementIssueIds'
          )
          if (resolvedFromIds.error) return resolvedFromIds
          nextRequirements = mergeRequirements(
            resolvedFromIds.data,
            explicitReqs
          )
        }

        const nextQuoteId =
          input.priceReference !== undefined
            ? input.priceReference.quoteId
            : input.quoteId !== undefined
              ? input.quoteId
              : currentSnapshot.priceReference.quoteId

        nextSnapshot = {
          requirements: nextRequirements,
          deliverables:
            input.deliverables !== undefined
              ? input.deliverables.map((d) => ({ ...d }))
              : currentSnapshot.deliverables,
          exclusions:
            input.exclusions !== undefined
              ? [...input.exclusions]
              : currentSnapshot.exclusions,
          assumptions:
            input.assumptions !== undefined
              ? [...input.assumptions]
              : currentSnapshot.assumptions,
          priceReference: { quoteId: nextQuoteId },
        }
      }

      if (
        nextSnapshot.priceReference.quoteId !==
        currentSnapshot.priceReference.quoteId
      ) {
        const quoteValidation = await validateOptionalQuoteId(
          organizationId,
          engagement,
          nextSnapshot.priceReference.quoteId
        )
        if (quoteValidation.error) return quoteValidation
      }

      const contentHash = hashScopeBaselineSnapshot(nextSnapshot)
      const outcome = await repository.updateScopeBaseline(
        tenant.data.id,
        baselineId,
        { snapshot: nextSnapshot, contentHash },
        db()
      )
      if (outcome.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-baseline-not-found', {
            param: 'baselineId',
            details: { baselineId },
          }),
        }
      }
      if (outcome.kind === 'immutable') {
        return {
          data: null,
          error: getError('projects/customers-baseline-immutable', {
            param: 'baselineId',
            details: {
              baselineId,
              approvalId: outcome.baseline.approvalId,
            },
          }),
        }
      }
      return { data: serializeScopeBaseline(outcome.row), error: null }
    },

    async listChangeOrders(
      organizationId: string,
      query: ListChangeOrdersQuery,
      engagementIdOverride?: string
    ): Promise<ServiceResult<ListPayload<ChangeOrderDto>>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      if (engagementIdOverride) {
        if (
          query.engagementId !== undefined &&
          query.engagementId !== engagementIdOverride
        ) {
          return {
            data: null,
            error: getError('projects/invalid-request', {
              param: 'engagementId',
              description:
                'Query engagementId must match the route engagementId parameter.',
            }),
          }
        }
        const engagement = await repository.findEngagementForBaseline(
          tenant.data.id,
          engagementIdOverride,
          db()
        )
        if (!engagement) {
          return {
            data: null,
            error: getError('projects/customers-engagement-not-found', {
              param: 'engagementId',
              details: { engagementId: engagementIdOverride },
            }),
          }
        }
      }

      const listed = await repository.listChangeOrders(
        tenant.data.id,
        {
          ...query,
          engagementId: engagementIdOverride ?? query.engagementId,
        },
        db()
      )
      return {
        data: {
          generatedAt: nowUnixSeconds(),
          items: listed.items.map(serializeChangeOrder),
          hasMore: listed.hasMore,
          totalCount: listed.totalCount,
        },
        error: null,
      }
    },

    async getChangeOrder(
      organizationId: string,
      changeOrderId: string
    ): Promise<ServiceResult<ChangeOrderDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const row = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!row) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      return { data: serializeChangeOrder(row), error: null }
    },

    async createChangeOrder(
      organizationId: string,
      input: CreateChangeOrderInput
    ): Promise<ServiceResult<ChangeOrderDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        input.engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: input.engagementId },
          }),
        }
      }

      const issueIds = dedupeStrings(input.issueIds)
      if (issueIds.length > 0) {
        const issueCheck = await requireTenantIssuesExist(
          tenant.data.id,
          issueIds,
          'issueIds'
        )
        if (issueCheck.error) return issueCheck
      }

      const quoteValidation = await validateOptionalQuoteId(
        organizationId,
        engagement,
        input.quoteId
      )
      if (quoteValidation.error) return quoteValidation

      const impact = {
        ...EMPTY_CHANGE_ORDER_IMPACT,
        ...(input.impact ?? {}),
      }

      const outcome = await repository.createChangeOrder(
        tenant.data.id,
        {
          engagementId: input.engagementId,
          fromBaselineId: input.fromBaselineId,
          title: input.title,
          impact,
          quoteId: input.quoteId ?? null,
          issueIds,
          clientRequestIds: input.clientRequestIds,
        },
        db()
      )

      if (outcome.kind === 'engagement_not_found') {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: input.engagementId },
          }),
        }
      }
      if (outcome.kind === 'baseline_not_found') {
        return {
          data: null,
          error: getError('projects/customers-baseline-not-found', {
            param: 'fromBaselineId',
            details: {
              fromBaselineId: input.fromBaselineId,
              engagementId: input.engagementId,
            },
          }),
        }
      }
      if (outcome.kind === 'request_not_found') {
        return {
          data: null,
          error: getError('projects/customers-request-not-found', {
            param: 'clientRequestIds',
            details: { requestId: outcome.requestId },
          }),
        }
      }
      if (outcome.kind === 'request_conflict') {
        return {
          data: null,
          error: getError('projects/customers-request-conflict', {
            param: 'clientRequestIds',
            details: { requestId: outcome.requestId },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            description: 'Could not allocate ChangeOrder number.',
          }),
        }
      }
      return { data: serializeChangeOrder(outcome.row), error: null }
    },

    async updateChangeOrder(
      organizationId: string,
      changeOrderId: string,
      input: UpdateChangeOrderInput
    ): Promise<ServiceResult<ChangeOrderDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }

      if (
        !EDITABLE_ORDER_STATUS_SET.has(existing.status) ||
        existing.toBaselineId !== null
      ) {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            param: 'status',
            description:
              'Cannot edit a ChangeOrder once it has been approved, promoted, rejected, or closed.',
            details: { changeOrderId, status: existing.status },
          }),
        }
      }

      if (input.quoteId !== undefined && input.quoteId !== existing.quoteId) {
        const engagement = await repository.findEngagementForBaseline(
          tenant.data.id,
          existing.engagementId,
          db()
        )
        if (!engagement) {
          return {
            data: null,
            error: getError('projects/customers-engagement-not-found', {
              param: 'engagementId',
              details: { engagementId: existing.engagementId },
            }),
          }
        }
        const quoteValidation = await validateOptionalQuoteId(
          organizationId,
          engagement,
          input.quoteId
        )
        if (quoteValidation.error) return quoteValidation
      }

      const nextImpact =
        input.impact !== undefined
          ? {
              ...parseChangeOrderImpact(existing.impact),
              ...input.impact,
            }
          : undefined

      const outcome = await repository.updateChangeOrder(
        tenant.data.id,
        changeOrderId,
        {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(nextImpact !== undefined ? { impact: nextImpact } : {}),
          ...(input.quoteId !== undefined ? { quoteId: input.quoteId } : {}),
        },
        db()
      )

      if (outcome.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            details: { changeOrderId },
          }),
        }
      }
      return { data: serializeChangeOrder(outcome.row), error: null }
    },

    async transitionChangeOrder(
      organizationId: string,
      changeOrderId: string,
      input: TransitionChangeOrderInput
    ): Promise<ServiceResult<ChangeOrderDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }

      const currentStatus = existing.status as ChangeOrderStatus
      const allowedTargets = CHANGE_ORDER_TRANSITIONS[currentStatus] ?? []
      if (!allowedTargets.includes(input.status)) {
        return {
          data: null,
          error: getError('projects/customers-change-order-invalid-transition', {
            param: 'status',
            description: `Cannot transition ChangeOrder from '${currentStatus}' to '${input.status}'.`,
            details: {
              changeOrderId,
              currentStatus,
              targetStatus: input.status,
              allowedTransitions: allowedTargets,
            },
          }),
        }
      }

      if (input.status === 'approved') {
        const serialized = serializeChangeOrder(existing)
        const approval = await repository.findValidApprovalForChangeOrder(
          tenant.data.id,
          changeOrderId,
          serialized.subjectHash,
          db()
        )
        if (!approval) {
          return {
            data: null,
            error: getError(
              'projects/customers-change-order-invalid-transition',
              {
                param: 'status',
                description:
                  'Transitioning a ChangeOrder to approved requires a matching approved or conditional Approval record for its current subjectHash.',
                details: {
                  changeOrderId,
                  currentStatus,
                  targetStatus: input.status,
                  subjectHash: serialized.subjectHash,
                },
              }
            ),
          }
        }
      }

      const outcome = await repository.updateChangeOrder(
        tenant.data.id,
        changeOrderId,
        { status: input.status },
        db()
      )
      if (outcome.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            details: { changeOrderId },
          }),
        }
      }
      return { data: serializeChangeOrder(outcome.row), error: null }
    },

    async linkChangeOrderIssues(
      organizationId: string,
      changeOrderId: string,
      input: LinkChangeOrderIssuesInput
    ): Promise<ServiceResult<ChangeOrderDto>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      if (
        !EDITABLE_ORDER_STATUS_SET.has(existing.status) ||
        existing.toBaselineId !== null
      ) {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            param: 'status',
            description:
              'Cannot update linked issues once a ChangeOrder is approved, promoted, rejected, or closed.',
            details: { changeOrderId, status: existing.status },
          }),
        }
      }

      const issueIds = dedupeStrings(input.issueIds)
      if (issueIds.length > 0) {
        const issueCheck = await requireTenantIssuesExist(
          tenant.data.id,
          issueIds,
          'issueIds'
        )
        if (issueCheck.error) return issueCheck
      }

      const updated = await repository.linkChangeOrderIssues(
        tenant.data.id,
        changeOrderId,
        issueIds,
        input.mode,
        undefined,
        db()
      )
      if (!updated) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      return { data: serializeChangeOrder(updated), error: null }
    },

    async createChangeOrderQuote(
      organizationId: string,
      changeOrderId: string,
      input: CreateChangeOrderQuoteInput
    ): Promise<ServiceResult<CreateChangeOrderQuoteResult>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }

      if (
        !EDITABLE_ORDER_STATUS_SET.has(existing.status) ||
        existing.toBaselineId !== null
      ) {
        return {
          data: null,
          error: getError('projects/customers-quote-conflict', {
            param: 'status',
            description:
              'Cannot create or replace a Billing quote on a finalized ChangeOrder.',
            details: { changeOrderId, status: existing.status },
          }),
        }
      }

      if (existing.quoteId !== null && input.replace !== true) {
        return {
          data: null,
          error: getError('projects/customers-quote-conflict', {
            param: 'quoteId',
            description:
              'ChangeOrder already links to a Billing quote. Set replace=true to replace it before approval.',
            details: { changeOrderId, quoteId: existing.quoteId },
          }),
        }
      }

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        existing.engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: existing.engagementId },
          }),
        }
      }

      if (!engagement.billingProjectId) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-required', {
            param: 'billingProjectId',
            description:
              'Engagement must have a billingProjectId before creating a ChangeOrder quote in Billing.',
            details: {
              engagementId: engagement.id,
              changeOrderId: existing.id,
            },
          }),
        }
      }

      const quoteParams: CustomersBillingQuoteCreateParams = {
        customerId: engagement.billingCustomerId,
        billingProjectId: engagement.billingProjectId,
        ...(input.priceListId !== undefined
          ? { priceListId: input.priceListId }
          : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.issueAt !== undefined ? { issueAt: input.issueAt } : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.terms !== undefined ? { terms: input.terms } : {}),
        lines: input.lines.map((line) => ({
          ...(line.itemId !== undefined ? { itemId: line.itemId } : {}),
          ...(line.priceId !== undefined ? { priceId: line.priceId } : {}),
          ...(line.description !== undefined
            ? { description: line.description }
            : {}),
          ...(line.quantity !== undefined ? { quantity: line.quantity } : {}),
          ...(line.unitAmount !== undefined
            ? { unitAmount: line.unitAmount }
            : {}),
          ...(line.taxAmount !== undefined
            ? { taxAmount: line.taxAmount }
            : {}),
          ...(line.discountAmount !== undefined
            ? { discountAmount: line.discountAmount }
            : {}),
        })),
      }

      const idempotencyKey =
        input.idempotencyKey ??
        `projects-co-quote:${tenant.data.id}:${existing.id}${
          existing.quoteId ? `:replace:${existing.quoteId}` : ''
        }`

      const quoteResult = await createBillingQuote(
        deps.billing,
        organizationId,
        quoteParams,
        { idempotencyKey }
      )
      if (quoteResult.error !== null) {
        return quoteResult
      }

      const updated = await repository.updateChangeOrder(
        tenant.data.id,
        changeOrderId,
        { quoteId: quoteResult.data.id },
        db()
      )
      if (updated.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      if (updated.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            details: { changeOrderId },
          }),
        }
      }

      return {
        data: {
          object: 'projects.change-order-quote',
          changeOrder: serializeChangeOrder(updated.row),
          quote: quoteResult.data,
        },
        error: null,
      }
    },

    async promoteChangeOrderToBaseline(
      organizationId: string,
      changeOrderId: string,
      input: PromoteChangeOrderToBaselineInput
    ): Promise<ServiceResult<PromoteChangeOrderResult>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const existing = await repository.findChangeOrderById(
        tenant.data.id,
        changeOrderId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }

      if (!APPROVED_ORDER_STATUS_SET.has(existing.status)) {
        return {
          data: null,
          error: getError('projects/customers-change-order-invalid-transition', {
            param: 'status',
            description:
              'Only an approved, scheduled, implemented, or closed ChangeOrder can be promoted to a ScopeBaseline.',
            details: { changeOrderId, status: existing.status },
          }),
        }
      }

      if (existing.toBaselineId !== null) {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            param: 'toBaselineId',
            description:
              'ChangeOrder has already been promoted to a ScopeBaseline.',
            details: {
              changeOrderId,
              toBaselineId: existing.toBaselineId,
            },
          }),
        }
      }

      const impact = parseChangeOrderImpact(existing.impact)
      const hasBaselineUpdates = Boolean(
        (input.requirementIssueIds && input.requirementIssueIds.length > 0) ||
          input.requirements !== undefined ||
          (input.removeIssueIds && input.removeIssueIds.length > 0) ||
          input.deliverables !== undefined ||
          input.exclusions !== undefined ||
          input.assumptions !== undefined ||
          input.quoteId !== undefined ||
          existing.issues.length > 0 ||
          impact.scopeChanges.length > 0
      )
      if (existing.quoteId === null && !hasBaselineUpdates) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description:
              'Promoting a ChangeOrder requires either a quoteId on the ChangeOrder or baseline updates.',
            details: { changeOrderId },
          }),
        }
      }

      const engagement = await repository.findEngagementForBaseline(
        tenant.data.id,
        existing.engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: existing.engagementId },
          }),
        }
      }

      const latestBaseline =
        await repository.getLatestScopeBaselineForEngagement(
          tenant.data.id,
          existing.engagementId,
          db()
        )
      const fromBaseline =
        latestBaseline ??
        (await repository.findScopeBaselineById(
          tenant.data.id,
          existing.fromBaselineId,
          db()
        ))
      if (!fromBaseline) {
        return {
          data: null,
          error: getError('projects/customers-baseline-not-found', {
            param: 'fromBaselineId',
            details: { fromBaselineId: existing.fromBaselineId },
          }),
        }
      }

      const baseSnapshot = parseScopeBaselineSnapshot(fromBaseline.snapshot)
      const removeSet = new Set(dedupeStrings(input.removeIssueIds))

      let nextRequirements: ScopeBaselineRequirementSnapshot[]
      if (input.requirements !== undefined) {
        const check = await requireTenantIssuesExist(
          tenant.data.id,
          input.requirements.map((item) => item.issueId),
          'requirements'
        )
        if (check.error) return check

        const requestedIssueIds = dedupeStrings(input.requirementIssueIds)
        const resolved = await resolveRequirementsFromIssueIds(
          tenant.data.id,
          requestedIssueIds,
          'requirementIssueIds'
        )
        if (resolved.error) return resolved
        nextRequirements = mergeRequirements(
          resolved.data,
          input.requirements
        ).filter((item) => !removeSet.has(item.issueId))
      } else {
        const retained = baseSnapshot.requirements
          .filter((req) => !removeSet.has(req.issueId))
          .map((req) => ({
            issueId: req.issueId,
            title: req.title,
            acceptance: [...req.acceptance],
          }))
        const coIssueIds = existing.issues
          .map((link) => link.issueId)
          .filter((id) => !removeSet.has(id))
        const requestedIssueIds = dedupeStrings(
          input.requirementIssueIds
        ).filter((id) => !removeSet.has(id))
        const addIds = dedupeStrings([...coIssueIds, ...requestedIssueIds])

        const resolvedAdd = await resolveRequirementsFromIssueIds(
          tenant.data.id,
          addIds,
          'requirementIssueIds'
        )
        if (resolvedAdd.error) return resolvedAdd
        nextRequirements = mergeRequirements(retained, resolvedAdd.data)
      }

      const nextQuoteId =
        input.quoteId !== undefined
          ? input.quoteId
          : (existing.quoteId ?? baseSnapshot.priceReference.quoteId)

      if (input.quoteId !== undefined && input.quoteId !== existing.quoteId) {
        const quoteValidation = await validateOptionalQuoteId(
          organizationId,
          engagement,
          input.quoteId
        )
        if (quoteValidation.error) return quoteValidation
      }

      let approvalId: string | null = null
      if (input.linkChangeOrderApproval === true) {
        const serializedOrder = serializeChangeOrder(existing)
        const approval = await repository.findValidApprovalForChangeOrder(
          tenant.data.id,
          existing.id,
          serializedOrder.subjectHash,
          db()
        )
        if (!approval) {
          return {
            data: null,
            error: getError(
              'projects/customers-change-order-invalid-transition',
              {
                param: 'linkChangeOrderApproval',
                description:
                  'No matching approved or conditional Approval exists for the ChangeOrder current subjectHash.',
                details: { changeOrderId: existing.id },
              }
            ),
          }
        }
        approvalId = approval.id
      }

      const nextSnapshot: ScopeBaselineSnapshot = {
        requirements: nextRequirements,
        deliverables:
          input.deliverables !== undefined
            ? input.deliverables.map((d) => ({ ...d }))
            : baseSnapshot.deliverables,
        exclusions:
          input.exclusions !== undefined
            ? [...input.exclusions]
            : baseSnapshot.exclusions,
        assumptions:
          input.assumptions !== undefined
            ? [...input.assumptions]
            : baseSnapshot.assumptions,
        priceReference: { quoteId: nextQuoteId },
      }

      const contentHash = hashScopeBaselineSnapshot(nextSnapshot)
      const outcome = await repository.promoteChangeOrderToBaseline(
        tenant.data.id,
        changeOrderId,
        {
          snapshot: nextSnapshot,
          contentHash,
          approvalId,
        },
        db()
      )

      if (outcome.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-change-order-not-found', {
            param: 'changeOrderId',
            details: { changeOrderId },
          }),
        }
      }
      if (outcome.kind === 'already_promoted') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            param: 'toBaselineId',
            description:
              'ChangeOrder has already been promoted to a ScopeBaseline.',
            details: {
              changeOrderId,
              toBaselineId: outcome.toBaselineId,
            },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            description: 'Could not allocate ScopeBaseline sequence number.',
            details: { changeOrderId },
          }),
        }
      }

      return {
        data: {
          object: 'projects.promoted-baseline',
          baseline: serializeScopeBaseline(outcome.baseline),
          changeOrder: serializeChangeOrder(outcome.changeOrder),
        },
        error: null,
      }
    },

    async checkIssuesDelegation(
      organizationId: string,
      input: DelegationCheckInput
    ): Promise<ServiceResult<DelegationAuthorizationResult>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const uniqueIds = dedupeStrings(input.issueIds)
      const issueCheck = await requireTenantIssuesExist(
        tenant.data.id,
        uniqueIds,
        'issueIds'
      )
      if (issueCheck.error) return issueCheck

      const result = await checkIssuesDelegationAuthorization(
        tenant.data.id,
        uniqueIds,
        { prisma: db() }
      )
      if (input.enforce === true && !result.authorized) {
        return {
          data: null,
          error: getError('projects/customers-change-order-unapproved', {
            param: 'issueIds',
            description:
              'One or more issues are linked to an unapproved ChangeOrder and cannot be delegated yet.',
            details: {
              blockedIssueIds: [
                ...new Set(result.blockedBy.map((b) => b.issueId)),
              ],
              blockedBy: result.blockedBy,
            },
          }),
        }
      }
      return { data: result, error: null }
    },

    async checkIssueDelegation(
      organizationId: string,
      issueId: string
    ): Promise<ServiceResult<DelegationAuthorizationResult>> {
      const tenant = await requireTenant(organizationId)
      if (tenant.error) return tenant

      const issue = await hostReads.resolveIssue(tenant.data.id, issueId, db())
      if (!issue) {
        return {
          data: null,
          error: getError('projects/customers-issue-not-found', {
            param: 'issueId',
            details: { issueId },
          }),
        }
      }

      const result = await checkIssuesDelegationAuthorization(
        tenant.data.id,
        [issue.id],
        { prisma: db() }
      )
      return { data: result, error: null }
    },
  }
}
