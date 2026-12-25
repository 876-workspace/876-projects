import type { ZodError } from 'zod'

import { getPrisma } from './customers-db.repository.js'
import type {
  Agreement,
  Engagement,
  PrismaClient,
} from '../../db/generated/prisma/client.js'
import { getError, type ErrorOptions } from './kernel/errors.js'
import type { ListPayload, ServiceResult } from './kernel/result.js'
import { fromDbUnixSeconds, nowUnixSeconds } from './kernel/timestamps.js'
import {
  lookupBillingCustomersMap,
  retrieveBillingCustomer,
  type CustomersBilling,
  type CustomersBillingCustomer,
  type CustomersBillingCustomerContact,
} from './billing.js'
import { resolveTenant } from './host-reads.js'
import {
  listRenewalsQuerySchema,
  WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES,
  type ListRenewalsQuery,
  type RenewalReminderDraftDto,
} from './renewals.schemas.js'

const SECONDS_PER_DAY = 86_400

const WARRANTY_ELIGIBLE_STATUS_SET = new Set<string>(
  WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES
)

export type RenewalsPrisma = Pick<
  PrismaClient,
  'tenant' | 'project' | 'agreement' | 'engagement'
>

export type RenewalsServiceDeps = {
  prisma?: RenewalsPrisma
  billing?: CustomersBilling
  now?: () => number
}

export type ListRenewalsResult = ListPayload<RenewalReminderDraftDto> & {
  generatedAt: number
}

type ResolvedRecipient = {
  contactId: string | null
  name: string | null
  email: string | null
}

function formatUtcDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

function computeDaysRemaining(dueAt: number, nowSec: number): number {
  const diffSeconds = dueAt - nowSec
  if (diffSeconds === 0) return 0
  return diffSeconds > 0
    ? Math.ceil(diffSeconds / SECONDS_PER_DAY)
    : Math.floor(diffSeconds / SECONDS_PER_DAY)
}

function isWithinRenewalWindow(
  dueAt: number,
  nowSec: number,
  windowEndSec: number,
  includeExpired: boolean
): boolean {
  if (dueAt > windowEndSec) return false
  if (dueAt < nowSec && !includeExpired) return false
  return true
}

function formatCustomerName(
  customer: CustomersBillingCustomer | undefined
): string | null {
  if (!customer) return null
  const primary = customer.name?.trim()
  if (primary) return primary
  const organization = customer.organizationName?.trim()
  return organization || null
}

function formatContactName(
  contact: CustomersBillingCustomerContact | null | undefined
): string | null {
  if (!contact) return null
  const parts = [contact.firstName?.trim(), contact.lastName?.trim()].filter(
    (part): part is string => Boolean(part && part.length > 0)
  )
  return parts.length > 0 ? parts.join(' ') : null
}

async function loadBillingCustomersGracefully(
  billing: CustomersBilling | undefined,
  organizationId: string,
  customerIds: readonly string[]
): Promise<{
  customers: Map<string, CustomersBillingCustomer>
  listContacts?: (
    customerId: string
  ) => Promise<CustomersBillingCustomerContact[]>
  /** True when the customer lookup itself failed or Billing is not configured. */
  lookupFailed: boolean
  /** Customers whose contact list could not be read from Billing. */
  contactsFailed: Set<string>
}> {
  const customers = new Map<string, CustomersBillingCustomer>()
  const contactsFailed = new Set<string>()
  if (customerIds.length === 0) {
    return { customers, lookupFailed: false, contactsFailed }
  }
  if (!billing) {
    return { customers, lookupFailed: true, contactsFailed }
  }

  const uniqueIds = [...new Set(customerIds.filter(Boolean))]
  let client: ReturnType<CustomersBilling['createClient']> | null = null
  try {
    client = billing.createClient()
  } catch {
    return { customers, lookupFailed: true, contactsFailed }
  }

  let lookupFailed = false
  if (client.customers?.list) {
    const mapResult = await lookupBillingCustomersMap(
      billing,
      organizationId,
      uniqueIds
    )
    if (mapResult.error === null) {
      for (const [id, customer] of mapResult.data.entries()) {
        customers.set(id, customer)
      }
    } else {
      lookupFailed = true
    }
  } else if (client.customers?.retrieve) {
    const results = await Promise.all(
      uniqueIds.map((customerId) =>
        retrieveBillingCustomer(billing, organizationId, customerId)
      )
    )
    for (const res of results) {
      if (res.error === null) {
        customers.set(res.data.id, res.data)
      } else {
        lookupFailed = true
      }
    }
  } else {
    lookupFailed = true
  }

  const contactsApi = client.customers?.contacts
  const listContacts =
    contactsApi && typeof contactsApi.list === 'function'
      ? async (customerId: string): Promise<CustomersBillingCustomerContact[]> => {
          try {
            const response = await contactsApi.list(organizationId, customerId)
            if (response.error === null) return response.data.data
            contactsFailed.add(customerId)
            return []
          } catch {
            contactsFailed.add(customerId)
            return []
          }
        }
      : undefined

  return { customers, listContacts, lookupFailed, contactsFailed }
}

function recipientUnavailable(
  lookup: { lookupFailed: boolean; contactsFailed: Set<string> },
  customerId: string
): boolean {
  return lookup.lookupFailed || lookup.contactsFailed.has(customerId)
}

async function resolveRecipient(
  customer: CustomersBillingCustomer | undefined,
  preferredContactId: string | null,
  contactsCache: Map<string, Promise<CustomersBillingCustomerContact[]>>,
  listContacts?: (
    customerId: string
  ) => Promise<CustomersBillingCustomerContact[]>
): Promise<ResolvedRecipient> {
  const getContacts = async (
    customerId: string
  ): Promise<CustomersBillingCustomerContact[]> => {
    if (!listContacts) return []
    let cached = contactsCache.get(customerId)
    if (!cached) {
      cached = listContacts(customerId)
      contactsCache.set(customerId, cached)
    }
    return cached
  }

  if (preferredContactId) {
    if (customer?.primaryContact?.id === preferredContactId) {
      return {
        contactId: customer.primaryContact.id,
        name: formatContactName(customer.primaryContact),
        email: customer.primaryContact.email?.trim() || null,
      }
    }
    if (customer && listContacts) {
      const contacts = await getContacts(customer.id)
      const match = contacts.find(
        (contact) => contact.id === preferredContactId
      )
      if (match) {
        return {
          contactId: match.id,
          name: formatContactName(match),
          email: match.email?.trim() || null,
        }
      }
    }
    return {
      contactId: preferredContactId,
      name: null,
      email: null,
    }
  }

  if (customer?.primaryContact) {
    return {
      contactId: customer.primaryContact.id,
      name: formatContactName(customer.primaryContact),
      email: customer.primaryContact.email?.trim() || null,
    }
  }

  if (customer && listContacts) {
    const contacts = await getContacts(customer.id)
    const fallbackContact =
      contacts.find((contact) => contact.isPrimary) ?? contacts[0]
    if (fallbackContact) {
      return {
        contactId: fallbackContact.id,
        name: formatContactName(fallbackContact),
        email: fallbackContact.email?.trim() || null,
      }
    }
  }

  if (customer?.email?.trim()) {
    return {
      contactId: null,
      name: formatCustomerName(customer),
      email: customer.email.trim(),
    }
  }

  return {
    contactId: null,
    name: null,
    email: null,
  }
}

function buildAgreementDraftText(input: {
  agreement: Agreement
  engagement: Engagement | null
  customerName: string | null
  recipientName: string | null
  dueAt: number
  daysRemaining: number
  isExpired: boolean
}): { subject: string; body: string } {
  const dueDate = formatUtcDate(input.dueAt)
  const greetingName = input.recipientName ?? input.customerName ?? 'there'
  const engagementLabel = input.engagement
    ? ` for engagement ENG-${input.engagement.number} (${input.engagement.name})`
    : ''

  const subject = input.isExpired
    ? `Renewal review: Agreement #${input.agreement.number} (${input.agreement.title}) expired on ${dueDate}`
    : `Renewal draft: Agreement #${input.agreement.number} (${input.agreement.title}) expires on ${dueDate}`

  const timingLine = input.isExpired
    ? `Agreement #${input.agreement.number} ("${input.agreement.title}", ${input.agreement.type})${engagementLabel} expired on ${dueDate} (${Math.abs(input.daysRemaining)} day(s) ago).`
    : `Agreement #${input.agreement.number} ("${input.agreement.title}", ${input.agreement.type})${engagementLabel} is scheduled to expire on ${dueDate} (in ${input.daysRemaining} day(s)).`

  const body = [
    `Hello ${greetingName},`,
    '',
    timingLine,
    '',
    'Draft for human review (not sent automatically): please review whether to prepare a renewal or amendment before outreach.',
  ].join('\n')

  return { subject, body }
}

function buildWarrantyDraftText(input: {
  engagement: Engagement
  customerName: string | null
  recipientName: string | null
  dueAt: number
  daysRemaining: number
  isExpired: boolean
}): { subject: string; body: string } {
  const dueDate = formatUtcDate(input.dueAt)
  const greetingName = input.recipientName ?? input.customerName ?? 'there'
  const engagementKey = `ENG-${input.engagement.number}`

  const subject = input.isExpired
    ? `Aftercare review: ${engagementKey} (${input.engagement.name}) warranty ended on ${dueDate}`
    : `Warranty renewal draft: ${engagementKey} (${input.engagement.name}) warranty ends on ${dueDate}`

  const timingLine = input.isExpired
    ? `The warranty period for engagement ${engagementKey} (${input.engagement.name}) ended on ${dueDate} (${Math.abs(input.daysRemaining)} day(s) ago).`
    : `The warranty period for engagement ${engagementKey} (${input.engagement.name}) ends on ${dueDate} (in ${input.daysRemaining} day(s)).`

  const body = [
    `Hello ${greetingName},`,
    '',
    timingLine,
    '',
    'Draft for human review (not sent automatically): please review whether to propose ongoing maintenance or support coverage.',
  ].join('\n')

  return { subject, body }
}

function invalidQueryResult(
  error: ZodError
): { data: null; error: ReturnType<typeof getError> } {
  const issue = error.issues[0]
  const options: ErrorOptions = {
    ...(issue?.path.length ? { param: issue.path.join('.') } : {}),
    ...(issue?.message ? { description: issue.message } : {}),
    details: { issues: error.issues },
  }
  return {
    data: null,
    error: getError('projects/invalid-request', options),
  }
}

export function createRenewalsService(deps: RenewalsServiceDeps = {}) {
  const db = (): RenewalsPrisma => deps.prisma ?? getPrisma()
  const nowSeconds = (): number =>
    Math.floor(deps.now ? deps.now() : nowUnixSeconds())

  /** One reminder draft for each agreement and each warranty. */
  async function draftReminders(
    organizationId: string,
    tenantId: string,
    matchingAgreements: Agreement[],
    matchingWarrantyEngagements: Engagement[]
  ): Promise<RenewalReminderDraftDto[]> {
    const prisma = db()
    const nowSec = nowSeconds()
    const engagementsById = new Map<string, Engagement>(
      matchingWarrantyEngagements.map((eng) => [eng.id, eng])
    )

    const missingEngagementIds = [
      ...new Set(
        matchingAgreements
          .map((row) => row.engagementId)
          .filter(
            (id): id is string =>
              typeof id === 'string' &&
              id.length > 0 &&
              !engagementsById.has(id)
          )
      ),
    ]

    if (missingEngagementIds.length > 0) {
      const linkedEngagements = await prisma.engagement.findMany({
        where: { tenantId: tenantId, id: { in: missingEngagementIds } },
      })
      for (const eng of linkedEngagements) {
        if (eng.tenantId === tenantId) {
          engagementsById.set(eng.id, eng)
        }
      }
    }

    const customerIds = [
      ...matchingAgreements.map((row) => row.billingCustomerId),
      ...matchingWarrantyEngagements.map((row) => row.billingCustomerId),
    ]
    const billingLookup = await loadBillingCustomersGracefully(
      deps.billing,
      organizationId,
      customerIds
    )
    const contactsCache = new Map<
      string,
      Promise<CustomersBillingCustomerContact[]>
    >()

    const agreementDrafts = await Promise.all(
      matchingAgreements.map(async (agreement): Promise<RenewalReminderDraftDto> => {
        const dueAt = fromDbUnixSeconds(agreement.expiresAt!)
        const isExpired = dueAt < nowSec
        const daysRemaining = computeDaysRemaining(dueAt, nowSec)
        const engagement = agreement.engagementId
          ? (engagementsById.get(agreement.engagementId) ?? null)
          : null
        const customer = billingLookup.customers.get(agreement.billingCustomerId)
        const customerName = formatCustomerName(customer)
        const recipient = await resolveRecipient(
          customer,
          engagement?.primaryContactId ?? null,
          contactsCache,
          billingLookup.listContacts
        )
        const text = buildAgreementDraftText({
          agreement,
          engagement,
          customerName,
          recipientName: recipient.name,
          dueAt,
          daysRemaining,
          isExpired,
        })

        return {
          id: `ren_agr_${agreement.id}`,
          kind: 'agreement_expiry',
          status: 'draft',
          autoSent: false,
          requiresHumanReview: true,
          billingCustomerId: agreement.billingCustomerId,
          customerName,
          engagementId: agreement.engagementId ?? null,
          engagementKey: engagement ? `ENG-${engagement.number}` : null,
          engagementName: engagement ? engagement.name : null,
          agreementId: agreement.id,
          agreementNumber: agreement.number,
          agreementTitle: agreement.title,
          dueAt,
          daysRemaining,
          isExpired,
          recipientContactId: recipient.contactId,
          recipientName: recipient.name,
          recipientEmail: recipient.email,
          recipientUnavailable: recipientUnavailable(
            billingLookup,
            agreement.billingCustomerId
          ),
          subject: text.subject,
          body: text.body,
        }
      })
    )

    const warrantyDrafts = await Promise.all(
      matchingWarrantyEngagements.map(
        async (engagement): Promise<RenewalReminderDraftDto> => {
          const dueAt = fromDbUnixSeconds(engagement.warrantyEndsAt!)
          const isExpired = dueAt < nowSec
          const daysRemaining = computeDaysRemaining(dueAt, nowSec)
          const customer = billingLookup.customers.get(
            engagement.billingCustomerId
          )
          const customerName = formatCustomerName(customer)
          const recipient = await resolveRecipient(
            customer,
            engagement.primaryContactId ?? null,
            contactsCache,
            billingLookup.listContacts
          )
          const text = buildWarrantyDraftText({
            engagement,
            customerName,
            recipientName: recipient.name,
            dueAt,
            daysRemaining,
            isExpired,
          })

          return {
            id: `ren_war_${engagement.id}`,
            kind: 'warranty_expiry',
            status: 'draft',
            autoSent: false,
            requiresHumanReview: true,
            billingCustomerId: engagement.billingCustomerId,
            customerName,
            engagementId: engagement.id,
            engagementKey: `ENG-${engagement.number}`,
            engagementName: engagement.name,
            agreementId: null,
            agreementNumber: null,
            agreementTitle: null,
            dueAt,
            daysRemaining,
            isExpired,
            recipientContactId: recipient.contactId,
            recipientName: recipient.name,
            recipientEmail: recipient.email,
            recipientUnavailable: recipientUnavailable(
              billingLookup,
              engagement.billingCustomerId
            ),
            subject: text.subject,
            body: text.body,
          }
        }
      )
    )
    return [...agreementDrafts, ...warrantyDrafts]
  }

  async function buildRenewalDrafts(
    organizationId: string,
    query: ListRenewalsQuery,
    forcedEngagementId?: string
  ): Promise<ServiceResult<ListRenewalsResult>> {
    const prisma = db()
    const tenant = await resolveTenant(organizationId, prisma)
    if (!tenant) {
      return { data: null, error: getError('projects/tenant-not-found') }
    }

    const effectiveEngagementId = forcedEngagementId ?? query.engagementId

    if (forcedEngagementId) {
      const engagement = await prisma.engagement.findFirst({
        where: { id: forcedEngagementId, tenantId: tenant.id },
      })
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId: forcedEngagementId },
          }),
        }
      }
    }

    const nowSec = nowSeconds()
    const windowEndSec = nowSec + query.withinDays * SECONDS_PER_DAY
    const includeAgreements =
      !query.kind || query.kind === 'agreement_expiry'
    const includeWarranties =
      !query.kind || query.kind === 'warranty_expiry'

    const [rawAgreements, rawWarrantyEngagements] = await Promise.all([
      includeAgreements
        ? prisma.agreement.findMany({
            where: {
              tenantId: tenant.id,
              status: 'executed',
              expiresAt: { not: null },
              ...(effectiveEngagementId
                ? { engagementId: effectiveEngagementId }
                : {}),
              ...(query.billingCustomerId
                ? { billingCustomerId: query.billingCustomerId }
                : {}),
            },
          })
        : Promise.resolve([] as Agreement[]),
      includeWarranties
        ? prisma.engagement.findMany({
            where: {
              tenantId: tenant.id,
              warrantyEndsAt: { not: null },
              status: { in: [...WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES] },
              ...(effectiveEngagementId ? { id: effectiveEngagementId } : {}),
              ...(query.billingCustomerId
                ? { billingCustomerId: query.billingCustomerId }
                : {}),
            },
          })
        : Promise.resolve([] as Engagement[]),
    ])

    const matchingAgreements = rawAgreements.filter((row) => {
      if (row.tenantId !== tenant.id) return false
      if (row.status !== 'executed' || row.expiresAt === null) return false
      if (
        effectiveEngagementId &&
        row.engagementId !== effectiveEngagementId
      ) {
        return false
      }
      if (
        query.billingCustomerId &&
        row.billingCustomerId !== query.billingCustomerId
      ) {
        return false
      }
      const dueAt = fromDbUnixSeconds(row.expiresAt)
      return isWithinRenewalWindow(
        dueAt,
        nowSec,
        windowEndSec,
        query.includeExpired
      )
    })

    const matchingWarrantyEngagements = rawWarrantyEngagements.filter((row) => {
      if (row.tenantId !== tenant.id) return false
      if (
        row.warrantyEndsAt === null ||
        !WARRANTY_ELIGIBLE_STATUS_SET.has(row.status)
      ) {
        return false
      }
      if (effectiveEngagementId && row.id !== effectiveEngagementId) {
        return false
      }
      if (
        query.billingCustomerId &&
        row.billingCustomerId !== query.billingCustomerId
      ) {
        return false
      }
      const dueAt = fromDbUnixSeconds(row.warrantyEndsAt)
      return isWithinRenewalWindow(
        dueAt,
        nowSec,
        windowEndSec,
        query.includeExpired
      )
    })

    const drafts = await draftReminders(
      organizationId,
      tenant.id,
      matchingAgreements,
      matchingWarrantyEngagements
    )
    const combined = drafts.sort((a, b) => {
      if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt
      if (a.kind !== b.kind) return a.kind.localeCompare(b.kind)
      return a.id.localeCompare(b.id)
    })

    const totalCount = combined.length
    const page = combined.slice(query.offset, query.offset + query.limit)

    return {
      data: {
        generatedAt: nowSec,
        items: page,
        totalCount,
        hasMore: query.offset + page.length < totalCount,
      },
      error: null,
    }
  }

  return {
    draftReminders,

    async list(
      organizationId: string,
      query: unknown = {}
    ): Promise<ServiceResult<ListRenewalsResult>> {
      const parsed = listRenewalsQuerySchema.safeParse(query ?? {})
      if (!parsed.success) {
        return invalidQueryResult(parsed.error)
      }
      return buildRenewalDrafts(organizationId, parsed.data)
    },

    async listForEngagement(
      organizationId: string,
      engagementId: string,
      query: unknown = {}
    ): Promise<ServiceResult<ListRenewalsResult>> {
      const parsed = listRenewalsQuerySchema.safeParse(query ?? {})
      if (!parsed.success) {
        return invalidQueryResult(parsed.error)
      }
      if (
        parsed.data.engagementId &&
        parsed.data.engagementId !== engagementId
      ) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'engagementId',
            description:
              'Query engagementId must match the route engagementId.',
          }),
        }
      }
      return buildRenewalDrafts(organizationId, parsed.data, engagementId)
    },
  }
}

export type RenewalsService = ReturnType<typeof createRenewalsService>
