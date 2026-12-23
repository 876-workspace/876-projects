import { getError, type ProjectsError } from './kernel/errors.js'
import type { ServiceResult } from './kernel/result.js'

export type CustomersBillingError = {
  code: string
  message: string
  param?: string
}

export type CustomersBillingResult<T> =
  | { data: T; error: null }
  | { data: null; error: CustomersBillingError }

export type CustomersBillingCustomerContact = {
  object?: string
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

export type CustomersBillingCustomer = {
  object?: string
  id: string
  customerType: string
  customerKind?: string | null
  organizationId: string | null
  userId: string | null
  externalReference: string | null
  name: string
  firstName?: string | null
  lastName?: string | null
  organizationName: string | null
  email: string | null
  phone: string | null
  workPhone?: string | null
  defaultCurrency?: string | null
  status: string
  primaryContact?: CustomersBillingCustomerContact | null
  counts?: {
    invoices: number
    quotes: number
    subscriptions: number
  }
}

export type CustomersBillingCustomerList = {
  object: 'list'
  data: CustomersBillingCustomer[]
  has_more: boolean
  total_count: number | null
  url: string
}

export type CustomersBillingCustomerListParams = {
  q?: string
  status?: 'ACTIVE' | 'ARCHIVED'
  ids?: string[]
  userId?: string
  organizationId?: string
  starting_after?: string
  ending_before?: string
  limit?: number
}

export type CustomersBillingProject = {
  object?: string
  id: string
  customerId: string
  name: string
  description: string | null
  status: 'active' | 'completed' | 'cancelled' | string
  billingBasis: 'non-billable' | 'fixed' | 'hourly' | 'daily' | string
  rateSource?: string | null
  currency: string
  projectsProjectId: string | null
  requiresCustomerApproval?: boolean
  createdAt?: number
  updatedAt?: number
}

export type CustomersBillingProjectCreateParams = {
  customerId: string
  name: string
  description?: string
  status?: 'active' | 'completed' | 'cancelled'
  billingBasis: 'non-billable' | 'fixed' | 'hourly' | 'daily'
  currency: string
  projectsProjectId?: string
  requiresCustomerApproval?: boolean
}

export type CustomersBillingCustomersOperations = {
  list(
    organizationId: string,
    params?: CustomersBillingCustomerListParams
  ): Promise<CustomersBillingResult<CustomersBillingCustomerList>>
  retrieve(
    organizationId: string,
    customerId: string
  ): Promise<CustomersBillingResult<CustomersBillingCustomer>>
  contacts?: {
    list(
      organizationId: string,
      customerId: string
    ): Promise<
      CustomersBillingResult<{ data: CustomersBillingCustomerContact[] }>
    >
  }
}

export type CustomersBillingProjectsOperations = {
  retrieve(
    organizationId: string,
    projectId: string
  ): Promise<CustomersBillingResult<CustomersBillingProject>>
  create(
    organizationId: string,
    params: CustomersBillingProjectCreateParams
  ): Promise<CustomersBillingResult<CustomersBillingProject>>
}

export type CustomersBillingQuoteStatus =
  | 'DRAFT'
  | 'SENT'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELED'

export type CustomersBillingQuoteLineCreateParams = {
  itemId?: string | null
  priceId?: string | null
  description?: string | null
  quantity?: number
  unitAmount?: string | null
  taxAmount?: string
  discountAmount?: string
}

export type CustomersBillingQuoteCreateParams = {
  customerId: string
  billingProjectId?: string | null
  priceListId?: string | null
  currency?: string
  issueAt?: number
  expiresAt?: number
  notes?: string | null
  terms?: string | null
  lines: CustomersBillingQuoteLineCreateParams[]
}

export type CustomersBillingQuote = {
  object: 'quote'
  id: string
} & Record<string, unknown>

export type CustomersBillingQuoteList = {
  object: 'list'
  data: CustomersBillingQuote[]
  has_more: boolean
  total_count: number | null
  url: string
}

export type CustomersBillingQuoteListParams = {
  status?: CustomersBillingQuoteStatus
  billingProjectId?: string
}

export type CustomersBillingCreateOptions = {
  idempotencyKey: string
}

export type CustomersBillingQuotesOperations = {
  list(
    organizationId: string,
    params?: CustomersBillingQuoteListParams
  ): Promise<CustomersBillingResult<CustomersBillingQuoteList>>
  retrieve(
    organizationId: string,
    quoteId: string
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  create(
    organizationId: string,
    params: CustomersBillingQuoteCreateParams,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  send(
    organizationId: string,
    quoteId: string,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  accept?(
    organizationId: string,
    quoteId: string,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  decline?(
    organizationId: string,
    quoteId: string,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  cancel?(
    organizationId: string,
    quoteId: string,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
  expire?(
    organizationId: string,
    quoteId: string,
    options: CustomersBillingCreateOptions
  ): Promise<CustomersBillingResult<CustomersBillingQuote>>
}

/**
 * Structural client contract satisfied by `@876/billing/service` and by
 * `packages/projects-hosted`'s `billing876` provider. Operations are optional
 * at compile time because `BillingProvider.createClient()` narrows its static
 * return type; callers verify presence at runtime.
 */
export type CustomersBillingInvoiceStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'OPEN'
  | 'SENT'
  | 'PARTIALLY_PAID'
  | 'OVERDUE'
  | 'PAID'
  | 'UNCOLLECTIBLE'
  | 'VOID'

/** The invoice fields the contact portal reads; amounts are decimal strings. */
export type CustomersBillingInvoice = {
  object?: string
  id: string
  customerId: string
  number: string
  status: CustomersBillingInvoiceStatus
  currency: string
  subject?: string | null
  issueAt?: number | null
  dueAt?: number | null
  paidAt?: number | null
  totalAmount: string
  amountDue: string
  amountPaid: string
}

export type CustomersBillingInvoiceList = {
  object?: 'list'
  data: CustomersBillingInvoice[]
  has_more?: boolean
}

export type CustomersBillingInvoicesOperations = {
  list(
    organizationId: string,
    params?: { status?: CustomersBillingInvoiceStatus }
  ): Promise<CustomersBillingResult<CustomersBillingInvoiceList>>
}

export type CustomersBillingClient = {
  customers?: CustomersBillingCustomersOperations
  invoices?: CustomersBillingInvoicesOperations
  billingProjects?: CustomersBillingProjectsOperations
  quotes?: CustomersBillingQuotesOperations
}

export type CustomersBilling = {
  createClient(): CustomersBillingClient
}

export function isBillingNotFoundError(error: {
  code?: string
  message?: string
}): boolean {
  const code = error.code ?? ''
  return /not[-_]?found|resource_missing|missing/i.test(code)
}

function billingUnavailable(error?: unknown): ProjectsError {
  const details =
    error instanceof Error
      ? { reason: error.message }
      : error && typeof error === 'object' && 'code' in error
        ? {
            upstreamCode: String((error as { code?: unknown }).code ?? ''),
            upstreamMessage: String(
              (error as { message?: unknown }).message ?? ''
            ),
          }
        : undefined
  return getError('projects/billing-unavailable', details ? { details } : undefined)
}

export async function listBillingCustomers(
  billing: CustomersBilling,
  organizationId: string,
  params: CustomersBillingCustomerListParams
): Promise<ServiceResult<CustomersBillingCustomerList>> {
  try {
    const client = billing.createClient()
    if (!client.customers?.list) {
      return { data: null, error: getError('projects/customers-billing-not-configured') }
    }
    const response = await client.customers.list(organizationId, params)
    if (response.error !== null) {
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function retrieveBillingCustomer(
  billing: CustomersBilling,
  organizationId: string,
  customerId: string
): Promise<ServiceResult<CustomersBillingCustomer>> {
  const client = billing.createClient()
  if (!client.customers?.retrieve) {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await client.customers.retrieve(organizationId, customerId)
    if (response.error !== null) {
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-billing-customer-not-found', {
            param: 'billingCustomerId',
            details: { billingCustomerId: customerId },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function verifyBillingContactIfInspectable(
  billing: CustomersBilling,
  organizationId: string,
  customer: CustomersBillingCustomer,
  contactId: string
): Promise<ServiceResult<void>> {
  if (customer.primaryContact?.id === contactId) {
    return { data: undefined, error: null }
  }
  const client = billing.createClient()
  if (!client.customers?.contacts?.list) {
    return { data: undefined, error: null }
  }
  try {
    const response = await client.customers.contacts.list(
      organizationId,
      customer.id
    )
    if (response.error !== null) {
      return { data: null, error: billingUnavailable(response.error) }
    }
    const match = response.data.data.some((contact) => contact.id === contactId)
    if (!match) {
      return {
        data: null,
        error: getError('projects/customers-contact-not-found', {
          param: 'primaryContactId',
          details: { primaryContactId: contactId, billingCustomerId: customer.id },
        }),
      }
    }
    return { data: undefined, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function lookupBillingCustomersMap(
  billing: CustomersBilling,
  organizationId: string,
  customerIds: readonly string[]
): Promise<ServiceResult<Map<string, CustomersBillingCustomer>>> {
  const uniqueIds = [...new Set(customerIds.filter(Boolean))]
  const map = new Map<string, CustomersBillingCustomer>()
  if (uniqueIds.length === 0) {
    return { data: map, error: null }
  }

  const client = billing.createClient()
  if (!client.customers?.list) {
    return { data: null, error: billingUnavailable() }
  }

  try {
    for (let index = 0; index < uniqueIds.length; index += 100) {
      const chunk = uniqueIds.slice(index, index + 100)
      const response = await client.customers.list(organizationId, {
        ids: chunk,
        limit: chunk.length,
      })
      if (response.error !== null) {
        return { data: null, error: billingUnavailable(response.error) }
      }
      for (const customer of response.data.data) {
        map.set(customer.id, customer)
      }
    }
    return { data: map, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function retrieveBillingProject(
  billing: CustomersBilling,
  organizationId: string,
  billingProjectId: string
): Promise<ServiceResult<CustomersBillingProject>> {
  const client = billing.createClient()
  if (!client.billingProjects?.retrieve) {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await client.billingProjects.retrieve(
      organizationId,
      billingProjectId
    )
    if (response.error !== null) {
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
            details: { billingProjectId, reason: 'not-found' },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function createBillingProject(
  billing: CustomersBilling,
  organizationId: string,
  params: CustomersBillingProjectCreateParams
): Promise<ServiceResult<CustomersBillingProject>> {
  const client = billing.createClient()
  if (!client.billingProjects?.create) {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await client.billingProjects.create(organizationId, params)
    if (response.error !== null) {
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-billing-customer-not-found', {
            param: 'billingCustomerId',
            details: { billingCustomerId: params.customerId },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function listBillingQuotes(
  billing: CustomersBilling,
  organizationId: string,
  params: CustomersBillingQuoteListParams = {}
): Promise<ServiceResult<CustomersBillingQuoteList>> {
  const client = billing.createClient()
  const quotes = client.quotes
  if (!quotes || typeof quotes.list !== 'function') {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await quotes.list(organizationId, params)
    if (response.error !== null) {
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function retrieveBillingQuote(
  billing: CustomersBilling,
  organizationId: string,
  quoteId: string
): Promise<ServiceResult<CustomersBillingQuote>> {
  const client = billing.createClient()
  const quotes = client.quotes
  if (!quotes || typeof quotes.retrieve !== 'function') {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await quotes.retrieve(organizationId, quoteId)
    if (response.error !== null) {
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-not-found', {
            param: 'quoteId',
            description: 'The Billing quote could not be found.',
            details: { quoteId },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function createBillingQuote(
  billing: CustomersBilling,
  organizationId: string,
  params: CustomersBillingQuoteCreateParams,
  options: CustomersBillingCreateOptions
): Promise<ServiceResult<CustomersBillingQuote>> {
  const client = billing.createClient()
  const quotes = client.quotes
  if (!quotes || typeof quotes.create !== 'function') {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await quotes.create(organizationId, params, options)
    if (response.error !== null) {
      const code = response.error.code ?? ''
      if (
        code === 'billing/project-not-found' ||
        code === 'billing/project-customer-mismatch'
      ) {
        return {
          data: null,
          error: getError('projects/customers-billing-project-conflict', {
            param: 'billingProjectId',
            details: {
              billingProjectId: params.billingProjectId ?? null,
              upstreamCode: response.error.code,
              upstreamMessage: response.error.message,
            },
          }),
        }
      }
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-billing-customer-not-found', {
            param: 'billingCustomerId',
            details: { billingCustomerId: params.customerId },
          }),
        }
      }
      if (
        code === 'billing/discount-mode-restriction' ||
        /invalid|validation/i.test(code)
      ) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description: response.error.message,
            details: { upstreamCode: response.error.code },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function sendBillingQuote(
  billing: CustomersBilling,
  organizationId: string,
  quoteId: string,
  options: CustomersBillingCreateOptions
): Promise<ServiceResult<CustomersBillingQuote>> {
  const client = billing.createClient()
  const quotes = client.quotes
  if (!quotes || typeof quotes.send !== 'function') {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await quotes.send(organizationId, quoteId, options)
    if (response.error !== null) {
      if (isBillingNotFoundError(response.error)) {
        return {
          data: null,
          error: getError('projects/customers-not-found', {
            param: 'quoteId',
            description: 'The Billing quote could not be found.',
            details: { quoteId },
          }),
        }
      }
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

/**
 * Strict Billing Contact lookup for portal access. Unlike
 * `verifyBillingContactIfInspectable`, a contact that cannot be confirmed
 * through Billing is reported as not found, so authority is never granted to
 * an unverified contact ID.
 */
export async function retrieveBillingContact(
  billing: CustomersBilling,
  organizationId: string,
  customer: CustomersBillingCustomer,
  contactId: string
): Promise<ServiceResult<CustomersBillingCustomerContact>> {
  if (customer.primaryContact?.id === contactId) {
    return { data: customer.primaryContact, error: null }
  }
  const notFound = getError('projects/customers-contact-not-found', {
    param: 'contactId',
    details: { contactId, billingCustomerId: customer.id },
  })
  const client = billing.createClient()
  if (!client.customers?.contacts?.list) {
    return { data: null, error: notFound }
  }
  try {
    const response = await client.customers.contacts.list(
      organizationId,
      customer.id
    )
    if (response.error !== null) {
      return { data: null, error: billingUnavailable(response.error) }
    }
    const match = response.data.data.find((contact) => contact.id === contactId)
    return match ? { data: match, error: null } : { data: null, error: notFound }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}

export async function listBillingInvoices(
  billing: CustomersBilling,
  organizationId: string
): Promise<ServiceResult<CustomersBillingInvoice[]>> {
  const client = billing.createClient()
  if (!client.invoices?.list) {
    return { data: null, error: billingUnavailable() }
  }
  try {
    const response = await client.invoices.list(organizationId)
    if (response.error !== null) {
      return { data: null, error: billingUnavailable(response.error) }
    }
    return { data: response.data.data, error: null }
  } catch (error) {
    return { data: null, error: billingUnavailable(error) }
  }
}
