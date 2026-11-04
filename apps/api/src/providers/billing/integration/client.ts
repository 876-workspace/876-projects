import { createIntegrationBankAccountsResource } from './resources/bank-accounts.js'
import { createIntegrationBrandingResource } from './resources/branding.js'
import { createIntegrationCustomersResource } from './resources/customers.js'
import {
  createIntegrationDocumentTemplatesResource,
  createIntegrationDocumentTemplateSelectionsResource,
  createIntegrationDocumentSnapshotsResource,
  createIntegrationDocumentsResource,
} from './resources/document-templates.js'
import { createIntegrationCurrenciesResource } from './resources/currencies.js'
import { createIntegrationInvoicesResource } from './resources/invoices.js'
import { createIntegrationItemsResource } from './resources/items.js'
import { createIntegrationQuotesResource } from './resources/quotes.js'
import { createIntegrationReportsResource } from './resources/reports.js'
import { createIntegrationReportPreferencesResource } from './resources/report-preferences.js'
import { createIntegrationSalesReceiptsResource } from './resources/sales-receipts.js'
import { createIntegrationRecurringInvoicesResource } from './resources/recurring-invoices.js'
import { createIntegrationOrganizationsResource } from './resources/organizations.js'
import { createIntegrationPaymentModesResource } from './resources/payment-modes.js'
import { createIntegrationPaymentMethodsResource } from './resources/payment-methods.js'
import { createIntegrationPaymentIntentsResource } from './resources/payment-intents.js'
import { createIntegrationPaymentsResource } from './resources/payments.js'
import { createIntegrationRefundsResource } from './resources/refunds.js'
import { createIntegrationTaxAuthoritiesResource } from './resources/tax-authorities.js'
import { createIntegrationTaxRatesResource } from './resources/tax-rates.js'
import { createIntegrationBillingProjectsResource } from './resources/projects.js'
import { createIntegrationStockReservationsResource } from './resources/stock-reservations.js'
import { buildIntegrationRuntime } from './runtime.js'
import type { IntegrationClientOptions } from './types/index.js'

/** Creates the official organization-scoped 876 Billing integration client. */
export function create876BillingIntegrationClient(
  options: IntegrationClientOptions
) {
  const runtime = buildIntegrationRuntime(options)

  return {
    organizations: createIntegrationOrganizationsResource(runtime),
    branding: createIntegrationBrandingResource(runtime),
    bankAccounts: createIntegrationBankAccountsResource(runtime),
    customers: createIntegrationCustomersResource(runtime),
    documentTemplates: createIntegrationDocumentTemplatesResource(runtime),
    documentTemplateSelections:
      createIntegrationDocumentTemplateSelectionsResource(runtime),
    documentSnapshots: createIntegrationDocumentSnapshotsResource(runtime),
    documents: createIntegrationDocumentsResource(runtime),
    currencies: createIntegrationCurrenciesResource(runtime),
    items: createIntegrationItemsResource(runtime),
    invoices: createIntegrationInvoicesResource(runtime),
    quotes: createIntegrationQuotesResource(runtime),
    reports: createIntegrationReportsResource(runtime),
    reportPreferences: createIntegrationReportPreferencesResource(runtime),
    salesReceipts: createIntegrationSalesReceiptsResource(runtime),
    recurringInvoices: createIntegrationRecurringInvoicesResource(runtime),
    paymentModes: createIntegrationPaymentModesResource(runtime),
    paymentMethods: createIntegrationPaymentMethodsResource(runtime),
    paymentIntents: createIntegrationPaymentIntentsResource(runtime),
    payments: createIntegrationPaymentsResource(runtime),
    refunds: createIntegrationRefundsResource(runtime),
    taxAuthorities: createIntegrationTaxAuthoritiesResource(runtime),
    taxRates: createIntegrationTaxRatesResource(runtime),
    billingProjects: createIntegrationBillingProjectsResource(runtime),
    stockReservations: createIntegrationStockReservationsResource(runtime),
  }
}

export type BillingIntegrationClient = ReturnType<
  typeof create876BillingIntegrationClient
>
