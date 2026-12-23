import { z } from 'zod'

import { getPrisma } from './customers-db.repository.js'
import type {
  ChangeOrder,
  ClientRequest,
  Deliverable,
  Engagement,
  PrismaClient,
  ScopeBaseline,
} from '../../db/generated/prisma/client.js'
import { getError } from './kernel/errors.js'
import type { ServiceResult } from './kernel/result.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js'
import { decideApprovalInTransaction } from './approvals.repository.js'
import {
  listBillingInvoices,
  type CustomersBilling,
} from './billing.js'
import { parseChangeOrderImpact, parseScopeBaselineSnapshot } from './baselines.serializers.js'
import {
  hasCapabilities,
  listAccessibleEngagements,
  resolveEngagementAccess,
  type EngagementAccess,
} from './contact-access.guard.js'
import {
  approvalCapabilities,
  type ContactCapability,
} from './contact-access.schemas.js'
// Phase 07 addition: portal changelog
import type { EngagementChangelogDto } from './changelog.schemas.js'
import { createChangelogService } from './changelog.service.js'
import { CLIENT_REQUEST_CLASSIFICATIONS } from './requests.schemas.js'
import type { ClientRequestsService } from './requests.service.js'

/** The authenticated contact a portal request acts as. */
export type ContactContext = {
  tenantId: string
  organizationId: string
  contactId: string
  billingCustomerId: string
}

export const PORTAL_CHANGE_ORDER_STATUSES = [
  'sent',
  'approved',
  'declined',
  'expired',
  'scheduled',
  'implemented',
  'closed',
] as const

const HIDDEN_INVOICE_STATUSES = new Set([
  'DRAFT',
  'PENDING_APPROVAL',
  'VOID',
])

const submitRequestSchema = z.strictObject({
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(10000),
  classification: z.enum(CLIENT_REQUEST_CLASSIFICATIONS).optional(),
})

const decideSchema = z.strictObject({
  decision: z.enum(['approved', 'rejected', 'conditional']),
  exceptions: z.string().trim().min(1).max(5000).optional(),
  subjectHash: z.string().trim().min(1),
})

export type SubmitPortalRequestInput = z.input<typeof submitRequestSchema>
export type DecidePortalApprovalInput = z.input<typeof decideSchema>

export type PortalPendingApproval = {
  id: string
  subjectHash: string
  requestedAt: number
  requiredCapabilities: ContactCapability[]
  canDecide: boolean
}

export type PortalEngagementSummary = {
  id: string
  number: number
  name: string
  capabilities: ContactCapability[]
}

export type PortalEngagementOverview = PortalEngagementSummary & {
  object: 'portal.engagement'
  type: string
  status: string
  startsAt: number | null
  targetEndAt: number | null
}

export type PortalBaseline = {
  object: 'portal.scope-baseline'
  id: string
  sequence: number
  approved: boolean
  createdAt: number
  requirements: { title: string; acceptance: string[] }[]
  deliverables: { name: string }[]
  exclusions: string[]
  assumptions: string[]
  pendingApproval: PortalPendingApproval | null
}

export type PortalChangeOrder = {
  object: 'portal.change-order'
  id: string
  key: string
  title: string
  status: string
  scheduleImpact: string
  scopeChanges: { kind: string; title: string | null; acceptance: string[] }[]
  risks: string[]
  dependenciesOnClient: string[]
  hasQuote: boolean
  pendingApproval: PortalPendingApproval | null
}

export type PortalDeliverable = {
  object: 'portal.deliverable'
  id: string
  name: string
  description: string
  status: string
  targetAt: number | null
  previewUrl: string | null
  pendingApproval: PortalPendingApproval | null
}

export type PortalRequest = {
  object: 'portal.request'
  id: string
  number: number
  subject: string | null
  body: string | null
  classification: string
  status: string
  createdAt: number
}

export type PortalDocument = {
  object: 'portal.document'
  id: string
  title: string
  docType: string
  status: string
  subjectType: string
  updatedAt: number
}

export type PortalInvoice = {
  object: 'portal.invoice'
  id: string
  number: string
  status: string
  currency: string
  subject: string | null
  issueAt: number | null
  dueAt: number | null
  paidAt: number | null
  totalAmount: string
  amountDue: string
  amountPaid: string
}

export type PortalApprovalResult = {
  object: 'portal.approval'
  id: string
  subjectType: string
  subjectId: string
  decision: string
  decidedAt: number | null
}

/** Bounded page for portal lists, over the stable number order. */
export type PortalPage = { limit?: number; offset?: number }
const PORTAL_PAGE_DEFAULT = 50
const PORTAL_PAGE_MAX = 100

export type ContactPortalService = {
  me(ctx: ContactContext): Promise<ServiceResult<{ contactId: string; engagements: PortalEngagementSummary[] }>>
  getEngagement(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalEngagementOverview>>
  getBaseline(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalBaseline | null>>
  listChangeOrders(
    ctx: ContactContext,
    engagementId: string,
    page?: PortalPage
  ): Promise<ServiceResult<PortalChangeOrder[]>>
  listDeliverables(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalDeliverable[]>>
  // Phase 07 addition: portal changelog
  getChangelog(ctx: ContactContext, engagementId: string, query?: unknown): Promise<ServiceResult<EngagementChangelogDto>>
  listRequests(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalRequest[]>>
  submitRequest(ctx: ContactContext, engagementId: string, input: SubmitPortalRequestInput): Promise<ServiceResult<PortalRequest>>
  listDocuments(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalDocument[]>>
  listInvoices(ctx: ContactContext, engagementId: string): Promise<ServiceResult<PortalInvoice[]>>
  decideApproval(ctx: ContactContext, approvalId: string, input: DecidePortalApprovalInput): Promise<ServiceResult<PortalApprovalResult>>
}

export type ContactPortalServiceDeps = {
  billing: CustomersBilling
  requests: Pick<ClientRequestsService, 'createDirectRequest'>
  prisma?: PrismaClient
  now?: () => number
}

type Gate = { access: EngagementAccess; engagement: Engagement }

export function createContactPortalService(
  deps: ContactPortalServiceDeps
): ContactPortalService {
  const db = (): PrismaClient => deps.prisma ?? getPrisma()
  const now = (): number => (deps.now ?? nowUnixSeconds)()

  /**
   * One gate for every engagement route: no live access reads as not found
   * (never confirming the engagement exists); live access without the named
   * capabilities reads as forbidden.
   */
  async function gate(
    ctx: ContactContext,
    engagementId: string,
    required: readonly ContactCapability[]
  ): Promise<ServiceResult<Gate>> {
    const access = await resolveEngagementAccess(
      db(),
      ctx.tenantId,
      ctx.contactId,
      engagementId,
      now()
    )
    if (!access)
      return {
        data: null,
        error: getError('projects/customers-engagement-not-found', {
          param: 'engagementId',
        }),
      }
    if (!hasCapabilities(access, required))
      return {
        data: null,
        error: getError('projects/customers-portal-forbidden', {
          details: { required: [...required] },
        }),
      }
    return { data: { access, engagement: access.engagement }, error: null }
  }

  async function pendingApproval(
    ctx: ContactContext,
    access: EngagementAccess,
    subjectType: string,
    subjectId: string,
    options: { spend?: boolean } = {}
  ): Promise<PortalPendingApproval | null> {
    const rows = await db().approval.findMany({
      where: {
        tenantId: ctx.tenantId,
        subjectType,
        subjectId,
        kind: 'client',
        decision: 'pending',
      },
      orderBy: { requestedAt: 'desc' },
      take: 1,
    })
    const row = rows[0]
    if (!row) return null
    if (row.approverContactId !== null && row.approverContactId !== ctx.contactId)
      return null
    const required = approvalCapabilities(subjectType, options) ?? []
    return {
      id: row.id,
      subjectHash: row.subjectHash,
      requestedAt: fromDbUnixSeconds(row.requestedAt),
      requiredCapabilities: required,
      canDecide: required.length > 0 && hasCapabilities(access, required),
    }
  }

  function toRequest(row: ClientRequest): PortalRequest {
    return {
      object: 'portal.request',
      id: row.id,
      number: row.number,
      subject: row.subject,
      body: row.body,
      classification: row.classification,
      // Triage detail, AI assessment and staff identities stay internal.
      status: row.disposition === 'pending' ? 'received' : row.disposition,
      createdAt: fromDbUnixSeconds(row.createdAt),
    }
  }

  return {
    async me(ctx) {
      const engagements = await listAccessibleEngagements(
        db(),
        ctx.tenantId,
        ctx.contactId,
        now()
      )
      return {
        data: {
          contactId: ctx.contactId,
          engagements: engagements.map(({ engagement, capabilities }) => ({
            id: engagement.id,
            number: engagement.number,
            name: engagement.name,
            capabilities: [...capabilities],
          })),
        },
        error: null,
      }
    },

    async getEngagement(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      const { engagement, access } = gated.data
      return {
        data: {
          object: 'portal.engagement',
          id: engagement.id,
          number: engagement.number,
          name: engagement.name,
          type: engagement.type,
          status: engagement.status,
          startsAt: nullableFromDbUnixSeconds(engagement.startsAt),
          targetEndAt: nullableFromDbUnixSeconds(engagement.targetEndAt),
          capabilities: [...access.capabilities],
        },
        error: null,
      }
    },

    async getBaseline(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      const rows: ScopeBaseline[] = await db().scopeBaseline.findMany({
        where: { tenantId: ctx.tenantId, engagementId },
        orderBy: { sequence: 'desc' },
        take: 1,
      })
      const baseline = rows[0]
      if (!baseline) return { data: null, error: null }
      const snapshot = parseScopeBaselineSnapshot(baseline.snapshot)
      return {
        data: {
          object: 'portal.scope-baseline',
          id: baseline.id,
          sequence: baseline.sequence,
          approved: baseline.approvalId !== null,
          createdAt: fromDbUnixSeconds(baseline.createdAt),
          requirements: snapshot.requirements.map((item) => ({
            title: item.title,
            acceptance: [...item.acceptance],
          })),
          deliverables: snapshot.deliverables.map((item) => ({ name: item.name })),
          exclusions: [...snapshot.exclusions],
          assumptions: [...snapshot.assumptions],
          pendingApproval: await pendingApproval(
            ctx,
            gated.data.access,
            'scope_baseline',
            baseline.id
          ),
        },
        error: null,
      }
    },

    async listChangeOrders(ctx, engagementId, page) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      const rows: ChangeOrder[] = await db().changeOrder.findMany({
        where: {
          tenantId: ctx.tenantId,
          engagementId,
          status: { in: [...PORTAL_CHANGE_ORDER_STATUSES] },
        },
        orderBy: { number: 'asc' },
        take: Math.min(Math.max(page?.limit ?? PORTAL_PAGE_DEFAULT, 1), PORTAL_PAGE_MAX),
        skip: Math.max(page?.offset ?? 0, 0),
      })
      const items: PortalChangeOrder[] = []
      for (const row of rows) {
        const impact = parseChangeOrderImpact(row.impact)
        items.push({
          object: 'portal.change-order',
          id: row.id,
          key: `CO-${row.number}`,
          title: row.title,
          status: row.status,
          scheduleImpact: impact.scheduleImpact,
          scopeChanges: impact.scopeChanges.map((change) => ({
            kind: change.kind,
            title: change.title ?? null,
            acceptance: [...change.acceptance],
          })),
          risks: [...impact.risks],
          dependenciesOnClient: [...impact.dependenciesOnClient],
          hasQuote: row.quoteId !== null,
          pendingApproval: await pendingApproval(
            ctx,
            gated.data.access,
            'change_order',
            row.id,
            { spend: row.quoteId !== null }
          ),
        })
      }
      return { data: items, error: null }
    },

    async listDeliverables(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      const rows: Deliverable[] = await db().deliverable.findMany({
        where: { tenantId: ctx.tenantId, engagementId },
        orderBy: { createdAt: 'asc' },
        take: 200,
        skip: 0,
      })
      const items: PortalDeliverable[] = []
      for (const row of rows)
        items.push({
          object: 'portal.deliverable',
          id: row.id,
          name: row.name,
          description: row.description,
          status: row.status,
          targetAt: nullableFromDbUnixSeconds(row.targetAt),
          previewUrl: row.previewUrl,
          pendingApproval: await pendingApproval(
            ctx,
            gated.data.access,
            'deliverable',
            row.id
          ),
        })
      return { data: items, error: null }
    },

    async listRequests(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['request'])
      if (gated.error) return gated
      const rows: ClientRequest[] = await db().clientRequest.findMany({
        where: {
          tenantId: ctx.tenantId,
          engagementId,
          billingCustomerId: gated.data.engagement.billingCustomerId,
          requesterContactId: ctx.contactId,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
      return { data: rows.map(toRequest), error: null }
    },

    async submitRequest(ctx, engagementId, rawInput) {
      const gated = await gate(ctx, engagementId, ['request'])
      if (gated.error) return gated
      const parsed = submitRequestSchema.safeParse(rawInput)
      if (!parsed.success) {
        const first = parsed.error.issues[0]
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description: first?.message ?? 'Invalid request.',
            ...(first && first.path.length > 0
              ? { param: first.path.map(String).join('.') }
              : {}),
          }),
        }
      }
      // Intake always lands as a pending ClientRequest; disposition is a
      // staff decision (D08) and cannot be supplied from the portal.
      const created = await deps.requests.createDirectRequest(ctx.organizationId, {
        billingCustomerId: gated.data.engagement.billingCustomerId,
        subject: parsed.data.subject,
        body: parsed.data.body,
        requesterContactId: ctx.contactId,
        engagementId,
        classification: parsed.data.classification ?? 'inquiry',
      })
      if (created.error !== null) return created
      const row = await db().clientRequest.findFirst({
        where: { tenantId: ctx.tenantId, id: created.data.id },
      })
      if (!row)
        return {
          data: null,
          error: getError('projects/customers-request-not-found'),
        }
      return { data: toRequest(row), error: null }
    },

    async listDocuments(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      const prisma = db()
      const where = { tenantId: ctx.tenantId, engagementId }
      const [deliverables, changeOrders, agreements] = await Promise.all([
        prisma.deliverable.findMany({ where, orderBy: { createdAt: 'asc' }, take: 200, skip: 0 }),
        prisma.changeOrder.findMany({ where, orderBy: { number: 'asc' } }),
        prisma.agreement.findMany({ where, orderBy: { number: 'asc' } }),
      ])
      const rows = await prisma.documentRegisterEntry.findMany({
        where: {
          tenantId: ctx.tenantId,
          // Internal and restricted entries are never listed here.
          audience: 'client',
          OR: [
            { subjectType: 'engagement', subjectId: engagementId },
            { subjectType: 'customer', subjectId: gated.data.engagement.billingCustomerId },
            { subjectType: 'deliverable', subjectId: { in: deliverables.map((row) => row.id) } },
            { subjectType: 'change_order', subjectId: { in: changeOrders.map((row) => row.id) } },
            { subjectType: 'agreement', subjectId: { in: agreements.map((row) => row.id) } },
          ],
        },
        orderBy: { createdAt: 'asc' },
      })
      return {
        data: rows.map((row) => ({
          object: 'portal.document' as const,
          id: row.id,
          title: row.title,
          docType: row.docType,
          status: row.status,
          subjectType: row.subjectType,
          updatedAt: fromDbUnixSeconds(row.updatedAt),
        })),
        error: null,
      }
    },

    // Phase 07 addition: portal changelog
    async getChangelog(ctx, engagementId, query) {
      const gated = await gate(ctx, engagementId, ['view'])
      if (gated.error) return gated
      return createChangelogService({
        prisma: db(),
        now: deps.now,
      }).getEngagementChangelog(ctx.organizationId, engagementId, query)
    },

    async listInvoices(ctx, engagementId) {
      const gated = await gate(ctx, engagementId, ['view_invoices'])
      if (gated.error) return gated
      const invoices = await listBillingInvoices(deps.billing, ctx.organizationId)
      if (invoices.error !== null) return invoices
      const customerId = gated.data.engagement.billingCustomerId
      return {
        data: invoices.data
          .filter(
            (invoice) =>
              invoice.customerId === customerId &&
              !HIDDEN_INVOICE_STATUSES.has(invoice.status)
          )
          .map((invoice) => ({
            object: 'portal.invoice' as const,
            id: invoice.id,
            number: invoice.number,
            status: invoice.status,
            currency: invoice.currency,
            subject: invoice.subject ?? null,
            issueAt: invoice.issueAt ?? null,
            dueAt: invoice.dueAt ?? null,
            paidAt: invoice.paidAt ?? null,
            totalAmount: invoice.totalAmount,
            amountDue: invoice.amountDue,
            amountPaid: invoice.amountPaid,
          })),
        error: null,
      }
    },

    async decideApproval(ctx, approvalId, rawInput) {
      const parsed = decideSchema.safeParse(rawInput)
      if (!parsed.success) {
        const first = parsed.error.issues[0]
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description: first?.message ?? 'Invalid decision.',
            ...(first && first.path.length > 0
              ? { param: first.path.map(String).join('.') }
              : {}),
          }),
        }
      }
      const prisma = db()
      const notFound = {
        data: null,
        error: getError('projects/customers-approval-not-found', {
          param: 'approvalId',
        }),
      } as const
      const approval = await prisma.approval.findFirst({
        where: { tenantId: ctx.tenantId, id: approvalId.trim() },
      })
      // Only approvals requested from the client are visible here.
      if (!approval || approval.kind !== 'client') return notFound

      let engagementId: string | null = null
      let spend = false
      if (approval.subjectType === 'scope_baseline') {
        engagementId =
          (await prisma.scopeBaseline.findFirst({
            where: { tenantId: ctx.tenantId, id: approval.subjectId },
          }))?.engagementId ?? null
      } else if (approval.subjectType === 'change_order') {
        const order = await prisma.changeOrder.findFirst({
          where: { tenantId: ctx.tenantId, id: approval.subjectId },
        })
        engagementId = order?.engagementId ?? null
        spend = order?.quoteId != null
      } else if (approval.subjectType === 'deliverable') {
        engagementId =
          (await prisma.deliverable.findFirst({
            where: { tenantId: ctx.tenantId, id: approval.subjectId },
          }))?.engagementId ?? null
      } else {
        return {
          data: null,
          error: getError('projects/customers-portal-forbidden', {
            description: 'This kind of approval is recorded by the team.',
          }),
        }
      }
      if (!engagementId) return notFound

      const access = await resolveEngagementAccess(
        prisma,
        ctx.tenantId,
        ctx.contactId,
        engagementId,
        now()
      )
      if (!access) return notFound
      if (
        approval.approverContactId !== null &&
        approval.approverContactId !== ctx.contactId
      )
        return notFound
      const required = approvalCapabilities(approval.subjectType, { spend }) ?? []
      if (!hasCapabilities(access, required))
        return {
          data: null,
          error: getError('projects/customers-portal-forbidden', {
            details: { required },
          }),
        }
      if (approval.decision !== 'pending')
        return {
          data: null,
          error: getError('projects/customers-approval-already-decided', {
            param: 'approvalId',
          }),
        }
      if (parsed.data.subjectHash !== approval.subjectHash)
        return {
          data: null,
          error: getError('projects/customers-approval-hash-mismatch', {
            param: 'subjectHash',
            description: 'The item changed since you opened it. Reload and review it again.',
          }),
        }
      if (parsed.data.decision === 'conditional' && !parsed.data.exceptions)
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'exceptions',
            description: 'Describe the conditions for a conditional approval.',
          }),
        }

      const decided = await decideApprovalInTransaction(prisma, {
        tenantId: ctx.tenantId,
        approvalId: approval.id,
        decision: parsed.data.decision,
        method: 'portal',
        exceptions: parsed.data.exceptions ?? null,
        evidenceFileId: null,
        approverUserId: null,
        approverContactId: ctx.contactId,
        now: now(),
      })
      if (decided.error !== null) return decided
      const row = decided.data.approval
      return {
        data: {
          object: 'portal.approval',
          id: row.id,
          subjectType: row.subjectType,
          subjectId: row.subjectId,
          decision: row.decision,
          decidedAt: nullableFromDbUnixSeconds(row.decidedAt),
        },
        error: null,
      }
    },
  }
}
