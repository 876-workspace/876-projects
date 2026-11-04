import { buildAdminRuntime } from './runtime.js'
import { createAdminAccountingProvidersResource } from './resources/accounting-providers.js'
import { createAdminBillingJobsResource } from './resources/billing-jobs.js'
import { createAdminCustomersResource } from './resources/customers.js'
import { createAdminPlansResource } from './resources/plans.js'
import { createAdminPricesResource } from './resources/prices.js'
import { createAdminProductsResource } from './resources/products.js'
import { createAdminSubscriptionsResource } from './resources/subscriptions.js'
import { createAdminStatsResource } from './resources/stats.js'
import { createAdminPaymentMethodsResource } from './resources/payment-methods.js'
import { createAdminPaymentIntentsResource } from './resources/payment-intents.js'
import type { AdminClientOptions } from './types.js'

/** Creates the server-only 876 Billing administration client. */
export function create876AdminClient(options: AdminClientOptions) {
  const runtime = buildAdminRuntime(options)

  return {
    products: createAdminProductsResource(runtime),
    plans: createAdminPlansResource(runtime),
    prices: createAdminPricesResource(runtime),
    customers: createAdminCustomersResource(runtime),
    subscriptions: createAdminSubscriptionsResource(runtime),
    stats: createAdminStatsResource(runtime),
    paymentMethods: createAdminPaymentMethodsResource(runtime),
    paymentIntents: createAdminPaymentIntentsResource(runtime),
    accountingProviders: createAdminAccountingProvidersResource(runtime),
    billingJobs: createAdminBillingJobsResource(runtime),
  }
}

export type AdminClient = ReturnType<typeof create876AdminClient>
