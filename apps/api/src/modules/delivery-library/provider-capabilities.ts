import { providers } from '../../providers/index.js'
import type { CatalogBilling, CatalogBillingClient } from './catalog/billing.js'

/**
 * Capability-checked Billing adapter for Delivery Library.
 *
 * Exposes only the upstream operations (`customers`, `projects`, `quotes`,
 * `invoices`, `items`) implemented by the active Billing provider so catalog
 * price lookups and quote drafting fail closed with `projects/billing-unavailable`
 * when running with a provider that does not offer them (for example `local`).
 */
export const deliveryLibraryBilling: CatalogBilling = {
  createClient() {
    const client =
      providers.billing.createClient() as Partial<CatalogBillingClient>
    return {
      ...(client.customers?.retrieve && { customers: client.customers }),
      ...(client.projects?.retrieve && { projects: client.projects }),
      ...(client.quotes?.retrieve && { quotes: client.quotes }),
      ...(client.invoices?.list && { invoices: client.invoices }),
      ...(client.items?.retrieve && { items: client.items }),
    }
  },
}
