import { providers } from '../../providers/index.js'
import type {
  CustomersBilling,
  CustomersBillingClient,
  CustomersBillingQuotesOperations,
} from './billing.js'
import type { CustomersStorage } from './storage.js'

function adaptCustomersQuotes(
  quotes: CustomersBillingQuotesOperations | undefined
): CustomersBillingQuotesOperations | undefined {
  if (!quotes?.retrieve || !quotes.list || !quotes.create || !quotes.send) {
    return undefined
  }
  return {
    list: (organizationId, params) => quotes.list(organizationId, params),
    retrieve: (organizationId, quoteId) =>
      quotes.retrieve(organizationId, quoteId),
    create: (organizationId, params, options) =>
      quotes.create(organizationId, params, options),
    send: (organizationId, quoteId, options) =>
      quotes.send(organizationId, quoteId, options),
    ...(quotes.accept
      ? {
          accept: (organizationId, quoteId, options) =>
            quotes.accept!(organizationId, quoteId, options),
        }
      : {}),
    ...(quotes.decline
      ? {
          decline: (organizationId, quoteId, options) =>
            quotes.decline!(organizationId, quoteId, options),
        }
      : {}),
    ...(quotes.cancel
      ? {
          cancel: (organizationId, quoteId, options) =>
            quotes.cancel!(organizationId, quoteId, options),
        }
      : {}),
    ...(quotes.expire
      ? {
          expire: (organizationId, quoteId, options) =>
            quotes.expire!(organizationId, quoteId, options),
        }
      : {}),
  }
}

export const customersBilling: CustomersBilling = {
  createClient() {
    // Billing adapters expose these optional operations on the same scoped client.
    const raw: unknown = providers.billing.createClient()
    if (!raw || typeof raw !== 'object') {
      return {}
    }
    const client = raw as Partial<CustomersBillingClient>
    const quotes = adaptCustomersQuotes(client.quotes)
    return {
      ...(client.customers?.retrieve && { customers: client.customers }),
      ...(client.billingProjects?.retrieve && {
        billingProjects: client.billingProjects,
      }),
      ...(quotes && { quotes }),
      ...(client.invoices?.list && { invoices: client.invoices }),
    }
  },
}

export function customersStorage(): CustomersStorage | undefined {
  const storage = providers.storage.createClient()
  if (
    !storage?.files ||
    !('verifyAgreement' in storage.files) ||
    !('retainAgreement' in storage.files)
  ) {
    return undefined
  }
  return storage as unknown as CustomersStorage
}
