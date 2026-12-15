import { getPrisma } from './customers-db.repository.js'
import type { Prisma, PrismaClient } from '../../db/generated/prisma/client.js'
import { getError } from './kernel/errors.js'
import type { ListPayload, ServiceResult } from './kernel/result.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from './kernel/timestamps.js'
import {
  createBillingProject,
  listBillingCustomers,
  lookupBillingCustomersMap,
  retrieveBillingCustomer,
  retrieveBillingProject,
  verifyBillingContactIfInspectable,
  type CustomersBilling,
  type CustomersBillingCustomer,
} from './billing.js'
import {
  serializeApproval,
  type ApprovalDto,
} from './approvals.serializers.js'
import { hasApprovedScopeBaseline as defaultHasApprovedScopeBaseline } from './baselines.repository.js'
import * as repository from './customers.repository.js'
import {
  listUnacceptedDeliverables as defaultListUnacceptedDeliverables,
  type UnacceptedDeliverableSummary,
} from './deliverables.repository.js'
import {
  listIncompleteRequiredHandoverItems as defaultListIncompleteRequiredHandoverItems,
  type IncompleteHandoverItemSummary,
} from './handover.repository.js'
import { hasPendingClientRequests as defaultHasPendingClientRequests } from './requests.repository.js'
import type {
  CreateEngagementInput,
  EngagementProjectRole,
  EngagementStatus,
  LinkEngagementProjectInput,
  LinkProjectCustomerInput,
  ListCustomerLinksQuery,
  ListCustomersQuery,
  ListEngagementsQuery,
  TransitionEngagementInput,
  UpdateEngagementInput,
  UpdateProjectCustomerLinkInput,
} from './customers.schemas.js'
import {
  serializeCustomerProjectLink,
  serializeCustomerSummary,
  serializeEngagement,
  serializeEngagementCloseReadiness,
  serializeEngagementProject,
  type CloseReadinessBlockingReasonDto,
  type CustomerDetailDto,
  type CustomerProjectLinkDto,
  type CustomerSummaryDto,
  type EngagementCloseReadinessDto,
  type EngagementDto,
  type EngagementProjectDto,
} from './customers.serializers.js'
import * as hostReads from './host-reads.js'
import {
  ensureRequirementWorkItemTypeForOrganization,
  type CustomersBootstrapResult,
} from './requirement-seed.js'

export const BILLABLE_ENGAGEMENT_STATUSES = new Set<EngagementStatus>([
  'proposed',
  'agreed',
  'active',
  'delivered',
  'aftercare',
])

export const INITIAL_ENGAGEMENT_STATUSES = new Set<EngagementStatus>([
  'inquiry',
  'discovery',
  'proposed',
])

export const ENGAGEMENT_TRANSITIONS: Record<
  EngagementStatus,
  readonly EngagementStatus[]
> = {
  inquiry: ['discovery', 'proposed', 'on_hold', 'cancelled'],
  discovery: ['proposed', 'on_hold', 'cancelled'],
  proposed: ['discovery', 'agreed', 'on_hold', 'cancelled'],
  agreed: ['proposed', 'active', 'on_hold', 'cancelled'],
  active: ['delivered', 'on_hold', 'cancelled'],
  delivered: ['aftercare', 'closed', 'active', 'on_hold'],
  aftercare: ['closed', 'active', 'on_hold'],
  on_hold: [
    'inquiry',
    'discovery',
    'proposed',
    'agreed',
    'active',
    'delivered',
    'aftercare',
    'cancelled',
  ],
  closed: [],
  cancelled: [],
}

/**
 * Injected §5.3 transition gates owned by Phase 03 (`ScopeBaseline` and
 * `ClientRequest`). Both default to `async () => false` until Phase 03 lands:
 * - moving to `active` fails closed (`projects/customers-baseline-required`)
 * - moving to `closed` is allowed unless pending requests exist
 */
export type CustomersTransitionGates = {
  hasApprovedScopeBaseline?: (
    tenantId: string,
    engagementId: string
  ) => Promise<boolean>
  hasPendingClientRequests?: (
    tenantId: string,
    engagementId: string
  ) => Promise<boolean>
  listUnacceptedDeliverables?: (
    tenantId: string,
    engagementId: string
  ) => Promise<UnacceptedDeliverableSummary[]>
  listIncompleteRequiredHandoverItems?: (
    tenantId: string,
    engagementId: string
  ) => Promise<IncompleteHandoverItemSummary[]>
}

export type CustomersServiceDeps = {
  billing: CustomersBilling
  prisma?: PrismaClient
  gates?: CustomersTransitionGates
}

export type UnlinkResult = {
  object: string
  id?: string
  engagementId?: string
  projectId: string
  deleted: true
}

export type CustomersService = ReturnType<typeof createCustomersService>

export function createCustomersService(deps: CustomersServiceDeps) {
  const db = (): PrismaClient => deps.prisma ?? getPrisma()
  const hasApprovedScopeBaseline =
    deps.gates && deps.gates.hasApprovedScopeBaseline
      ? deps.gates.hasApprovedScopeBaseline
      : (tenantId: string, engagementId: string) =>
          defaultHasApprovedScopeBaseline(db(), tenantId, engagementId)
  const hasPendingClientRequests =
    deps.gates && deps.gates.hasPendingClientRequests
      ? deps.gates.hasPendingClientRequests
      : (tenantId: string, engagementId: string) =>
          defaultHasPendingClientRequests(db(), tenantId, engagementId)
  const listUnacceptedDeliverables =
    deps.gates && deps.gates.listUnacceptedDeliverables
      ? deps.gates.listUnacceptedDeliverables
      : (tenantId: string, engagementId: string) =>
          defaultListUnacceptedDeliverables(db(), tenantId, engagementId)
  const listIncompleteRequiredHandoverItems =
    deps.gates && deps.gates.listIncompleteRequiredHandoverItems
      ? deps.gates.listIncompleteRequiredHandoverItems
      : (tenantId: string, engagementId: string) =>
          defaultListIncompleteRequiredHandoverItems(
            db(),
            tenantId,
            engagementId
          )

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

  async function requireActiveProject(tenantId: string, projectId: string) {
    const project = await hostReads.resolveProject(tenantId, projectId, db())
    if (!project) {
      return {
        data: null,
        error: getError('projects/customers-project-not-found', {
          param: 'projectId',
          details: { projectId },
        }),
      } as const
    }
    return { data: project, error: null } as const
  }

  async function enrichReferences(
    tenantId: string,
    organizationId: string,
    customerIds: readonly string[],
    projectIds: readonly string[]
  ) {
    const [customersResult, projectsMap] = await Promise.all([
      lookupBillingCustomersMap(deps.billing, organizationId, customerIds),
      hostReads.resolveProjectsMap(tenantId, projectIds, db()),
    ])
    if (customersResult.error !== null) {
      return { data: null, error: customersResult.error } as const
    }
    return {
      data: { customersMap: customersResult.data, projectsMap },
      error: null,
    } as const
  }

  async function resolveBillingProjectForEngagement(params: {
    tenantId: string
    organizationId: string
    engagementId?: string
    engagementName: string
    engagementNumber?: number
    coverageNotes: string | null
    billingCustomerId: string
    customer?: CustomersBillingCustomer
    currentStatus?: EngagementStatus
    targetStatus: EngagementStatus
    existingBillingProjectId: string | null
    requestedBillingProjectId?: string | null
    billingBasis?: 'non-billable' | 'fixed' | 'hourly' | 'daily'
    currency?: string
  }): Promise<ServiceResult<string | null>> {
    const {
      tenantId,
      organizationId,
      engagementId,
      existingBillingProjectId,
      requestedBillingProjectId,
      targetStatus,
    } = params

    if (
      requestedBillingProjectId === null &&
      BILLABLE_ENGAGEMENT_STATUSES.has(targetStatus)
    ) {
      return {
        data: null,
        error: getError('projects/customers-billing-project-required', {
          param: 'billingProjectId',
        }),
      }
    }

    if (requestedBillingProjectId === null) {
      if (
        params.currentStatus &&
        BILLABLE_ENGAGEMENT_STATUSES.has(params.currentStatus)
      ) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-required', {
            param: 'billingProjectId',
          }),
        }
      }
      return { data: null, error: null }
    }

    if (requestedBillingProjectId !== undefined) {
      if (
        existingBillingProjectId &&
        existingBillingProjectId !== requestedBillingProjectId
      ) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
            details: { billingProjectId: requestedBillingProjectId },
          }),
        }
      }

      const conflicting = await repository.findEngagementByBillingProjectId(
        tenantId,
        requestedBillingProjectId,
        db()
      )
      if (conflicting && conflicting.id !== engagementId) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
            details: { billingProjectId: requestedBillingProjectId },
          }),
        }
      }

      const retrieved = await retrieveBillingProject(
        deps.billing,
        organizationId,
        requestedBillingProjectId
      )
      if (retrieved.error !== null) return retrieved
      if (retrieved.data.customerId !== params.billingCustomerId) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
            details: {
              billingProjectId: requestedBillingProjectId,
              expectedCustomerId: params.billingCustomerId,
              actualCustomerId: retrieved.data.customerId,
            },
          }),
        }
      }
      return { data: requestedBillingProjectId, error: null }
    }

    if (existingBillingProjectId) {
      return { data: existingBillingProjectId, error: null }
    }

    if (!BILLABLE_ENGAGEMENT_STATUSES.has(targetStatus)) {
      return { data: null, error: null }
    }

    let customer = params.customer
    if (!customer) {
      const fetched = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        params.billingCustomerId
      )
      if (fetched.error !== null) return fetched
      customer = fetched.data
    }

    const projectName = params.engagementNumber
      ? `ENG-${params.engagementNumber} — ${params.engagementName}`
      : params.engagementName

    const created = await createBillingProject(deps.billing, organizationId, {
      customerId: params.billingCustomerId,
      name: projectName,
      ...(params.coverageNotes ? { description: params.coverageNotes } : {}),
      status: 'active',
      billingBasis: params.billingBasis ?? 'hourly',
      currency: params.currency ?? customer.defaultCurrency ?? 'USD',
    })
    if (created.error !== null) return created
    return { data: created.data.id, error: null }
  }

  async function applyTransition(params: {
    tenantId: string
    organizationId: string
    existing: repository.EngagementWithProjects
    targetStatus: EngagementStatus
    engagementName?: string
    coverageNotes?: string | null
    requestedBillingProjectId?: string | null
    billingBasis?: 'non-billable' | 'fixed' | 'hourly' | 'daily'
    currency?: string
    extraPatch?: Prisma.EngagementUncheckedUpdateInput
  }): Promise<ServiceResult<EngagementDto>> {
    const { existing, targetStatus } = params
    const allowed = ENGAGEMENT_TRANSITIONS[existing.status as EngagementStatus]
    if (!allowed || !allowed.includes(targetStatus)) {
      return {
        data: null,
        error: getError('projects/customers-invalid-transition', {
          param: 'status',
          details: {
            currentStatus: existing.status,
            targetStatus,
          },
        }),
      }
    }

    if (targetStatus === 'active') {
      const approved = await hasApprovedScopeBaseline(
        params.tenantId,
        existing.id
      )
      if (!approved) {
        return {
          data: null,
          error: getError('projects/customers-baseline-required', {
            param: 'status',
            details: { engagementId: existing.id, targetStatus },
          }),
        }
      }
    }

    if (targetStatus === 'closed') {
      const hasPending = await hasPendingClientRequests(
        params.tenantId,
        existing.id
      )
      if (hasPending) {
        return {
          data: null,
          error: getError('projects/customers-pending-requests', {
            param: 'status',
            details: { engagementId: existing.id, targetStatus },
          }),
        }
      }

      const unacceptedDeliverables = await listUnacceptedDeliverables(
        params.tenantId,
        existing.id
      )
      if (unacceptedDeliverables.length > 0) {
        return {
          data: null,
          error: getError('projects/customers-unaccepted-deliverables', {
            param: 'status',
            details: {
              engagementId: existing.id,
              targetStatus,
              unacceptedDeliverables,
            },
          }),
        }
      }

      const incompleteRequiredHandoverItems =
        await listIncompleteRequiredHandoverItems(params.tenantId, existing.id)
      if (incompleteRequiredHandoverItems.length > 0) {
        return {
          data: null,
          error: getError('projects/customers-handover-incomplete', {
            param: 'status',
            details: {
              engagementId: existing.id,
              targetStatus,
              incompleteRequiredHandoverItems,
            },
          }),
        }
      }
    }

    const bpResult = await resolveBillingProjectForEngagement({
      tenantId: params.tenantId,
      organizationId: params.organizationId,
      engagementId: existing.id,
      engagementName: params.engagementName ?? existing.name,
      engagementNumber: existing.number,
      coverageNotes:
        params.coverageNotes !== undefined
          ? params.coverageNotes
          : existing.coverageNotes,
      billingCustomerId: existing.billingCustomerId,
      currentStatus: existing.status as EngagementStatus,
      targetStatus,
      existingBillingProjectId: existing.billingProjectId,
      requestedBillingProjectId: params.requestedBillingProjectId,
      billingBasis: params.billingBasis,
      currency: params.currency,
    })
    if (bpResult.error !== null) return bpResult

    const now = toDbUnixSeconds(nowUnixSeconds())
    const outcome = await repository.updateEngagement(
      params.tenantId,
      existing.id,
      {
        ...(params.extraPatch ?? {}),
        status: targetStatus,
        billingProjectId: bpResult.data,
        ...(targetStatus === 'active' && existing.startsAt === null
          ? { startsAt: now }
          : {}),
        ...((targetStatus === 'delivered' || targetStatus === 'closed') &&
        existing.completedAt === null
          ? { completedAt: now }
          : {}),
        updatedAt: now,
      },
      db()
    )
    if (outcome.kind === 'not_found') {
      return {
        data: null,
        error: getError('projects/customers-engagement-not-found', {
          details: { engagementId: existing.id },
        }),
      }
    }
    if (outcome.kind === 'conflict') {
      return {
        data: null,
        error: getError('projects/customers-billing-project-conflict', {
          param: 'billingProjectId',
        }),
      }
    }
    const updated = outcome.row

    const refs = await enrichReferences(
      params.tenantId,
      params.organizationId,
      [updated.billingCustomerId],
      updated.projects.map((p) => p.projectId)
    )
    if (refs.error !== null) return refs

    return {
      data: serializeEngagement(updated, {
        customer: refs.data.customersMap.get(updated.billingCustomerId) ?? null,
        projectsMap: refs.data.projectsMap,
      }),
      error: null,
    }
  }

  return {
    async bootstrap(
      organizationId: string
    ): Promise<ServiceResult<CustomersBootstrapResult>> {
      return ensureRequirementWorkItemTypeForOrganization(organizationId, {
        prisma: db(),
      })
    },

    async listCustomers(
      organizationId: string,
      query: ListCustomersQuery
    ): Promise<ServiceResult<ListPayload<CustomerSummaryDto>>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes

      const billingRes = await listBillingCustomers(
        deps.billing,
        organizationId,
        {
          ...(query.q ? { q: query.q } : {}),
          ...(query.status ? { status: query.status } : {}),
          limit: query.limit,
          ...(query.startingAfter ? { starting_after: query.startingAfter } : {}),
          ...(query.endingBefore ? { ending_before: query.endingBefore } : {}),
        }
      )
      if (billingRes.error?.code === 'projects/customers-billing-not-configured') {
        // Standalone installs have no customer directory: show an empty list.
        return {
          data: { items: [], hasMore: false, totalCount: 0 },
          error: null,
        }
      }
      if (billingRes.error !== null) return billingRes

      const ids = billingRes.data.data.map((customer) => customer.id)
      const countsMap =
        ids.length > 0
          ? await repository.summarizeCustomersForTenant(
              tenantRes.data.id,
              ids,
              db()
            )
          : new Map()

      return {
        data: {
          items: billingRes.data.data.map((customer) =>
            serializeCustomerSummary(customer, countsMap.get(customer.id))
          ),
          hasMore: billingRes.data.has_more,
          totalCount: billingRes.data.total_count,
        },
        error: null,
      }
    },

    async getCustomer(
      organizationId: string,
      customerId: string
    ): Promise<ServiceResult<CustomerDetailDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const customerRes = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        customerId
      )
      if (customerRes.error !== null) return customerRes

      const [linksRes, engagementsRes, countsMap] = await Promise.all([
        repository.listCustomerProjectLinks(
          tenantId,
          { billingCustomerId: customerId, limit: 100, offset: 0 },
          db()
        ),
        repository.listEngagements(
          tenantId,
          { billingCustomerId: customerId, limit: 100, offset: 0 },
          db()
        ),
        repository.summarizeCustomersForTenant(tenantId, [customerId], db()),
      ])

      const projectIds = [
        ...linksRes.items.map((l) => l.projectId),
        ...engagementsRes.items.flatMap((e) =>
          e.projects.map((p) => p.projectId)
        ),
      ]
      const projectsMap = await hostReads.resolveProjectsMap(
        tenantId,
        projectIds,
        db()
      )

      const summary = serializeCustomerSummary(
        customerRes.data,
        countsMap.get(customerId)
      )

      return {
        data: {
          ...summary,
          projectLinks: linksRes.items.map((link) =>
            serializeCustomerProjectLink(link, {
              customer: customerRes.data,
              project: projectsMap.get(link.projectId) ?? null,
            })
          ),
          engagements: engagementsRes.items.map((engagement) =>
            serializeEngagement(engagement, {
              customer: customerRes.data,
              projectsMap,
            })
          ),
        },
        error: null,
      }
    },

    async listCustomerLinks(
      organizationId: string,
      query: ListCustomerLinksQuery
    ): Promise<ServiceResult<ListPayload<CustomerProjectLinkDto>>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const page = await repository.listCustomerProjectLinks(
        tenantId,
        query,
        db()
      )
      const refs = await enrichReferences(
        tenantId,
        organizationId,
        page.items.map((l) => l.billingCustomerId),
        page.items.map((l) => l.projectId)
      )
      if (refs.error !== null) return refs

      return {
        data: {
          items: page.items.map((link) =>
            serializeCustomerProjectLink(link, {
              customer:
                refs.data.customersMap.get(link.billingCustomerId) ?? null,
              project: refs.data.projectsMap.get(link.projectId) ?? null,
            })
          ),
          hasMore: page.hasMore,
          totalCount: page.totalCount,
        },
        error: null,
      }
    },

    async listProjectCustomers(
      organizationId: string,
      projectId: string
    ): Promise<ServiceResult<ListPayload<CustomerProjectLinkDto>>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const projectRes = await requireActiveProject(tenantId, projectId)
      if (projectRes.error !== null) return projectRes

      const page = await repository.listCustomerProjectLinks(
        tenantId,
        { projectId, limit: 100, offset: 0 },
        db()
      )
      const customersRes = await lookupBillingCustomersMap(
        deps.billing,
        organizationId,
        page.items.map((l) => l.billingCustomerId)
      )
      if (customersRes.error !== null) return customersRes

      return {
        data: {
          items: page.items.map((link) =>
            serializeCustomerProjectLink(link, {
              customer: customersRes.data.get(link.billingCustomerId) ?? null,
              project: projectRes.data,
            })
          ),
          hasMore: page.hasMore,
          totalCount: page.totalCount,
        },
        error: null,
      }
    },

    async linkProjectCustomer(
      organizationId: string,
      projectId: string,
      input: LinkProjectCustomerInput
    ): Promise<ServiceResult<CustomerProjectLinkDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const projectRes = await requireActiveProject(tenantId, projectId)
      if (projectRes.error !== null) return projectRes

      const customerRes = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        input.billingCustomerId
      )
      if (customerRes.error !== null) return customerRes

      const role =
        input.role ?? (input.isPrimary ? 'primary' : 'stakeholder')
      const isPrimary = input.isPrimary ?? role === 'primary'

      const result = await repository.createCustomerProjectLink(
        tenantId,
        {
          projectId: projectRes.data.id,
          billingCustomerId: input.billingCustomerId,
          role,
          isPrimary,
          createdAt: toDbUnixSeconds(nowUnixSeconds()),
        },
        db()
      )

      if (result.kind === 'conflict') {
        return {
          data: null,
          error: getError(
            result.reason === 'primary_conflict'
              ? 'projects/customers-primary-conflict'
              : 'projects/customers-link-conflict',
            {
              param:
                result.reason === 'primary_conflict'
                  ? 'isPrimary'
                  : 'billingCustomerId',
            }
          ),
        }
      }
      if (result.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-link-not-found'),
        }
      }

      return {
        data: serializeCustomerProjectLink(result.row, {
          customer: customerRes.data,
          project: projectRes.data,
        }),
        error: null,
      }
    },

    async updateProjectCustomerLink(
      organizationId: string,
      projectId: string,
      linkId: string,
      input: UpdateProjectCustomerLinkInput
    ): Promise<ServiceResult<CustomerProjectLinkDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const projectRes = await requireActiveProject(tenantId, projectId)
      if (projectRes.error !== null) return projectRes

      const existing = await repository.findCustomerProjectLinkById(
        tenantId,
        projectId,
        linkId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-link-not-found', {
            details: { linkId, projectId },
          }),
        }
      }

      const nextRole = input.role ?? existing.role
      const nextIsPrimary =
        input.isPrimary ??
        (input.role === 'primary' ? true : existing.isPrimary)
      if (nextRole === 'primary' && !nextIsPrimary) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'isPrimary',
            description: 'Primary role cannot have isPrimary set to false.',
          }),
        }
      }

      const updated = await repository.updateCustomerProjectLink(
        tenantId,
        projectId,
        linkId,
        {
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.isPrimary !== undefined || input.role === 'primary'
            ? { isPrimary: nextIsPrimary }
            : {}),
        },
        db()
      )

      if (updated.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-link-not-found', {
            details: { linkId, projectId },
          }),
        }
      }
      if (updated.kind === 'conflict') {
        return {
          data: null,
          error: getError(
            updated.reason === 'primary_conflict'
              ? 'projects/customers-primary-conflict'
              : 'projects/customers-link-conflict'
          ),
        }
      }

      const customerRes = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        updated.row.billingCustomerId
      )
      const customer =
        customerRes.error === null ? customerRes.data : null

      return {
        data: serializeCustomerProjectLink(updated.row, {
          customer,
          project: projectRes.data,
        }),
        error: null,
      }
    },

    async unlinkProjectCustomer(
      organizationId: string,
      projectId: string,
      linkId: string
    ): Promise<ServiceResult<UnlinkResult>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const projectRes = await requireActiveProject(tenantId, projectId)
      if (projectRes.error !== null) return projectRes

      const deleted = await repository.deleteCustomerProjectLink(
        tenantId,
        projectId,
        linkId,
        db()
      )
      if (!deleted) {
        return {
          data: null,
          error: getError('projects/customers-link-not-found', {
            details: { linkId, projectId },
          }),
        }
      }

      return {
        data: {
          object: 'projects.customer-project-link',
          id: linkId,
          projectId,
          deleted: true,
        },
        error: null,
      }
    },

    async listEngagements(
      organizationId: string,
      query: ListEngagementsQuery
    ): Promise<ServiceResult<ListPayload<EngagementDto>>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const page = await repository.listEngagements(tenantId, query, db())
      const refs = await enrichReferences(
        tenantId,
        organizationId,
        page.items.map((e) => e.billingCustomerId),
        page.items.flatMap((e) => e.projects.map((p) => p.projectId))
      )
      if (refs.error !== null) return refs

      return {
        data: {
          items: page.items.map((row) =>
            serializeEngagement(row, {
              customer:
                refs.data.customersMap.get(row.billingCustomerId) ?? null,
              projectsMap: refs.data.projectsMap,
            })
          ),
          hasMore: page.hasMore,
          totalCount: page.totalCount,
        },
        error: null,
      }
    },

    async createEngagement(
      organizationId: string,
      input: CreateEngagementInput
    ): Promise<ServiceResult<EngagementDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const initialStatus: EngagementStatus = input.status ?? 'inquiry'
      if (initialStatus === 'active') {
        return {
          data: null,
          error: getError('projects/customers-baseline-required', {
            param: 'status',
            details: { targetStatus: initialStatus },
          }),
        }
      }
      if (!INITIAL_ENGAGEMENT_STATUSES.has(initialStatus)) {
        return {
          data: null,
          error: getError('projects/customers-invalid-transition', {
            param: 'status',
            details: { targetStatus: initialStatus },
          }),
        }
      }

      const customerRes = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        input.billingCustomerId
      )
      if (customerRes.error !== null) return customerRes

      if (input.primaryContactId) {
        const contactRes = await verifyBillingContactIfInspectable(
          deps.billing,
          organizationId,
          customerRes.data,
          input.primaryContactId
        )
        if (contactRes.error !== null) return contactRes
      }

      const projectInputs = input.projects ?? []
      const seenProjectIds = new Set<string>()
      const projectsMap = new Map<string, hostReads.HostProject>()
      const resolvedProjects: Array<{
        projectId: string
        role: EngagementProjectRole
      }> = []

      for (const item of projectInputs) {
        if (seenProjectIds.has(item.projectId)) {
          return {
            data: null,
            error: getError('projects/invalid-request', {
              param: 'projects',
              description: `Duplicate projectId '${item.projectId}' in projects list.`,
            }),
          }
        }
        seenProjectIds.add(item.projectId)

        const projectRes = await requireActiveProject(tenantId, item.projectId)
        if (projectRes.error !== null) return projectRes
        projectsMap.set(item.projectId, projectRes.data)
        resolvedProjects.push({
          projectId: item.projectId,
          role: item.role ?? (resolvedProjects.length === 0 ? 'primary' : 'affected'),
        })
      }

      const billingProjectRes = await resolveBillingProjectForEngagement({
        tenantId,
        organizationId,
        engagementName: input.name,
        coverageNotes: input.coverageNotes ?? null,
        billingCustomerId: input.billingCustomerId,
        customer: customerRes.data,
        targetStatus: initialStatus,
        existingBillingProjectId: null,
        requestedBillingProjectId: input.billingProjectId,
        billingBasis: input.billingBasis,
        currency: input.currency,
      })
      if (billingProjectRes.error !== null) return billingProjectRes

      const now = toDbUnixSeconds(nowUnixSeconds())
      const outcome = await repository.createEngagement(
        tenantId,
        {
          billingCustomerId: input.billingCustomerId,
          billingProjectId: billingProjectRes.data,
          name: input.name,
          type: input.type,
          status: initialStatus,
          ownerUserId: input.ownerUserId,
          primaryContactId: input.primaryContactId ?? null,
          startsAt: nullableToDbUnixSeconds(input.startsAt),
          targetEndAt: nullableToDbUnixSeconds(input.targetEndAt),
          completedAt: null,
          warrantyEndsAt: nullableToDbUnixSeconds(input.warrantyEndsAt),
          coverageNotes: input.coverageNotes ?? null,
          projects: resolvedProjects,
          now,
        },
        db()
      )

      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
          }),
        }
      }

      return {
        data: serializeEngagement(outcome.row, {
          customer: customerRes.data,
          projectsMap,
        }),
        error: null,
      }
    },

    async getEngagement(
      organizationId: string,
      engagementId: string
    ): Promise<ServiceResult<EngagementDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const engagement = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      const refs = await enrichReferences(
        tenantId,
        organizationId,
        [engagement.billingCustomerId],
        engagement.projects.map((p) => p.projectId)
      )
      if (refs.error !== null) return refs

      return {
        data: serializeEngagement(engagement, {
          customer:
            refs.data.customersMap.get(engagement.billingCustomerId) ?? null,
          projectsMap: refs.data.projectsMap,
        }),
        error: null,
      }
    },

    async updateEngagement(
      organizationId: string,
      engagementId: string,
      input: UpdateEngagementInput
    ): Promise<ServiceResult<EngagementDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      if (input.primaryContactId) {
        const customerRes = await retrieveBillingCustomer(
          deps.billing,
          organizationId,
          existing.billingCustomerId
        )
        if (customerRes.error !== null) return customerRes
        const contactRes = await verifyBillingContactIfInspectable(
          deps.billing,
          organizationId,
          customerRes.data,
          input.primaryContactId
        )
        if (contactRes.error !== null) return contactRes
      }

      const fieldPatch: Prisma.EngagementUncheckedUpdateInput = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.ownerUserId !== undefined
          ? { ownerUserId: input.ownerUserId }
          : {}),
        ...(input.primaryContactId !== undefined
          ? { primaryContactId: input.primaryContactId }
          : {}),
        ...(input.startsAt !== undefined
          ? { startsAt: nullableToDbUnixSeconds(input.startsAt) }
          : {}),
        ...(input.targetEndAt !== undefined
          ? { targetEndAt: nullableToDbUnixSeconds(input.targetEndAt) }
          : {}),
        ...(input.completedAt !== undefined
          ? { completedAt: nullableToDbUnixSeconds(input.completedAt) }
          : {}),
        ...(input.warrantyEndsAt !== undefined
          ? { warrantyEndsAt: nullableToDbUnixSeconds(input.warrantyEndsAt) }
          : {}),
        ...(input.coverageNotes !== undefined
          ? { coverageNotes: input.coverageNotes }
          : {}),
      }

      if (input.status !== undefined && input.status !== existing.status) {
        return applyTransition({
          tenantId,
          organizationId,
          existing,
          targetStatus: input.status,
          ...(input.name !== undefined ? { engagementName: input.name } : {}),
          ...(input.coverageNotes !== undefined
            ? { coverageNotes: input.coverageNotes }
            : {}),
          requestedBillingProjectId: input.billingProjectId,
          billingBasis: input.billingBasis,
          currency: input.currency,
          extraPatch: fieldPatch,
        })
      }

      let nextBillingProjectId = existing.billingProjectId
      if (
        input.billingProjectId !== undefined &&
        input.billingProjectId !== existing.billingProjectId
      ) {
        const bpRes = await resolveBillingProjectForEngagement({
          tenantId,
          organizationId,
          engagementId: existing.id,
          engagementName: input.name ?? existing.name,
          engagementNumber: existing.number,
          coverageNotes:
            input.coverageNotes !== undefined
              ? input.coverageNotes
              : existing.coverageNotes,
          billingCustomerId: existing.billingCustomerId,
          currentStatus: existing.status as EngagementStatus,
          targetStatus: existing.status as EngagementStatus,
          existingBillingProjectId: existing.billingProjectId,
          requestedBillingProjectId: input.billingProjectId,
          billingBasis: input.billingBasis,
          currency: input.currency,
        })
        if (bpRes.error !== null) return bpRes
        nextBillingProjectId = bpRes.data
      }

      const now = toDbUnixSeconds(nowUnixSeconds())
      const outcome = await repository.updateEngagement(
        tenantId,
        engagementId,
        {
          ...fieldPatch,
          ...(input.billingProjectId !== undefined
            ? { billingProjectId: nextBillingProjectId }
            : {}),
          updatedAt: now,
        },
        db()
      )
      if (outcome.kind === 'not_found') {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }
      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
          }),
        }
      }
      const updated = outcome.row

      const refs = await enrichReferences(
        tenantId,
        organizationId,
        [updated.billingCustomerId],
        updated.projects.map((p) => p.projectId)
      )
      if (refs.error !== null) return refs

      return {
        data: serializeEngagement(updated, {
          customer:
            refs.data.customersMap.get(updated.billingCustomerId) ?? null,
          projectsMap: refs.data.projectsMap,
        }),
        error: null,
      }
    },

    async transitionEngagement(
      organizationId: string,
      engagementId: string,
      input: TransitionEngagementInput
    ): Promise<ServiceResult<EngagementDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      return applyTransition({
        tenantId,
        organizationId,
        existing,
        targetStatus: input.status,
        requestedBillingProjectId: input.billingProjectId,
        billingBasis: input.billingBasis,
        currency: input.currency,
      })
    },

    async getEngagementCloseReadiness(
      organizationId: string,
      engagementId: string
    ): Promise<ServiceResult<EngagementCloseReadinessDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const prisma = db()
      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        prisma
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      const currentStatus = existing.status as EngagementStatus
      const [
        pendingRequests,
        unacceptedDeliverables,
        incompleteRequiredHandoverItems,
        latestHandoverApprovalRow,
      ] = await Promise.all([
        repository.listPendingClientRequests(tenantId, existing.id, prisma),
        listUnacceptedDeliverables(tenantId, existing.id),
        listIncompleteRequiredHandoverItems(tenantId, existing.id),
        repository.findLatestHandoverApproval(tenantId, existing.id, prisma),
      ])

      const blockingReasons: CloseReadinessBlockingReasonDto[] = []
      if (!ENGAGEMENT_TRANSITIONS[currentStatus].includes('closed')) {
        blockingReasons.push({
          code: 'invalid_status',
          message: `Engagement in status "${currentStatus}" cannot transition to "closed".`,
          count: 1,
        })
      }

      const hasInjectedPendingRequests =
        deps.gates && deps.gates.hasPendingClientRequests
          ? await deps.gates.hasPendingClientRequests(tenantId, existing.id)
          : false
      if (pendingRequests.length > 0 || hasInjectedPendingRequests) {
        const count = pendingRequests.length > 0 ? pendingRequests.length : 1
        blockingReasons.push({
          code: 'pending_requests',
          message:
            count === 1
              ? '1 client request still has a pending disposition.'
              : `${count} client requests still have a pending disposition.`,
          count,
        })
      }

      if (unacceptedDeliverables.length > 0) {
        blockingReasons.push({
          code: 'unaccepted_deliverables',
          message:
            unacceptedDeliverables.length === 1
              ? '1 deliverable has not been accepted.'
              : `${unacceptedDeliverables.length} deliverables have not been accepted.`,
          count: unacceptedDeliverables.length,
        })
      }

      if (incompleteRequiredHandoverItems.length > 0) {
        blockingReasons.push({
          code: 'incomplete_handover',
          message:
            incompleteRequiredHandoverItems.length === 1
              ? '1 required handover checklist item is incomplete.'
              : `${incompleteRequiredHandoverItems.length} required handover checklist items are incomplete.`,
          count: incompleteRequiredHandoverItems.length,
        })
      }

      const handoverApproval: ApprovalDto | null = latestHandoverApprovalRow
        ? serializeApproval(latestHandoverApprovalRow, {
            engagementId: existing.id,
          })
        : null

      return {
        data: serializeEngagementCloseReadiness({
          engagementId: existing.id,
          currentStatus,
          blockingReasons,
          pendingRequests,
          unacceptedDeliverables,
          incompleteRequiredHandoverItems,
          handoverApproval,
        }),
        error: null,
      }
    },

    async listEngagementProjects(
      organizationId: string,
      engagementId: string
    ): Promise<ServiceResult<ListPayload<EngagementProjectDto>>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      const projectsMap = await hostReads.resolveProjectsMap(
        tenantId,
        existing.projects.map((p) => p.projectId),
        db()
      )

      return {
        data: {
          items: existing.projects.map((link) =>
            serializeEngagementProject(link, projectsMap.get(link.projectId))
          ),
          hasMore: false,
          totalCount: existing.projects.length,
        },
        error: null,
      }
    },

    async linkEngagementProject(
      organizationId: string,
      engagementId: string,
      input: LinkEngagementProjectInput
    ): Promise<ServiceResult<EngagementProjectDto>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      const projectRes = await requireActiveProject(tenantId, input.projectId)
      if (projectRes.error !== null) return projectRes

      const hasPrimary = existing.projects.some((p) => p.role === 'primary')
      const role: EngagementProjectRole =
        input.role ?? (hasPrimary ? 'affected' : 'primary')

      const outcome = await repository.linkEngagementProject(
        tenantId,
        engagementId,
        input.projectId,
        role,
        toDbUnixSeconds(nowUnixSeconds()),
        db()
      )

      if (outcome.kind === 'conflict') {
        return {
          data: null,
          error: getError('projects/customers-engagement-project-conflict', {
            param: 'projectId',
            details: { engagementId, projectId: input.projectId },
          }),
        }
      }

      return {
        data: serializeEngagementProject(outcome.row, projectRes.data),
        error: null,
      }
    },

    async unlinkEngagementProject(
      organizationId: string,
      engagementId: string,
      projectId: string
    ): Promise<ServiceResult<UnlinkResult>> {
      const tenantRes = await requireTenant(organizationId)
      if (tenantRes.error !== null) return tenantRes
      const tenantId = tenantRes.data.id

      const existing = await repository.findEngagementById(
        tenantId,
        engagementId,
        db()
      )
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            details: { engagementId },
          }),
        }
      }

      const removed = await repository.unlinkEngagementProject(
        tenantId,
        engagementId,
        projectId,
        db()
      )
      if (!removed) {
        return {
          data: null,
          error: getError('projects/customers-engagement-project-not-found', {
            details: { engagementId, projectId },
          }),
        }
      }

      return {
        data: {
          object: 'projects.engagement-project',
          engagementId,
          projectId,
          deleted: true,
        },
        error: null,
      }
    },
  }
}
