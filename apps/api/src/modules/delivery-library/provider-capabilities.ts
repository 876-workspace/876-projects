import { providers } from '../../providers/index.js'
import type { CatalogBilling, CatalogBillingClient } from './catalog/billing.js'

/**
 * Capability-checked Billing adapter for Delivery Library.
 *
 * Exposes only the upstream operations (`customers`, `billingProjects`, `quotes`,
 * `invoices`, `items`) implemented by the active Billing provider so catalog
 * price lookups and quote drafting fail closed with `projects/billing-unavailable`
 * when running with a provider that does not offer them (for example `local`).
 */
export const deliveryLibraryBilling: CatalogBilling = {
  createClient() {
    const raw: unknown = providers.billing.createClient()
    if (!raw || typeof raw !== 'object') return {}
    const client = raw as CatalogBillingClient
    return {
      ...(client.customers?.retrieve && { customers: client.customers }),
      ...(client.billingProjects?.retrieve && { billingProjects: client.billingProjects }),
      ...(client.quotes?.retrieve && { quotes: client.quotes }),
      ...(client.invoices?.list && { invoices: client.invoices }),
      ...(client.items?.retrieve && { items: client.items }),
    }
  },
}
