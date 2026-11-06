import { buildRuntime } from './runtime.js'
import { createBankAccountsResource } from './resources/bank-accounts.js'
import { createBankDirectoryResource } from './resources/bank-directory.js'
import { createBankTransactionsResource } from './resources/bank-transactions.js'
import { createBankingEngineResources } from './resources/banking-engine.js'
import { createBrandingResource } from './resources/branding.js'
import { createCatalogResources } from './resources/catalog.js'
import { createCustomersResource } from './resources/customers.js'
import {
  createCustomFieldsResource,
  createCustomFieldValuesResource,
} from './resources/custom-fields.js'
import {
  createDocumentTemplatesResource,
  createDocumentTemplateSelectionsResource,
  createDocumentSnapshotsResource,
  createDocumentsResource,
} from './resources/document-templates.js'
import { createChartAccountsResource } from './resources/chart-accounts.js'
import { createCreditNotesResource } from './resources/credit-notes.js'
import { createExpenseCategoriesResource } from './resources/expense-categories.js'
import { createExpensesResource } from './resources/expenses.js'
import { createCurrenciesResource } from './resources/currencies.js'
import { createModulesResource } from './resources/modules.js'
import {
  createPaymentTermsResource,
  createSalespeopleResource,
} from './resources/commercial.js'
import { createDiscountsResource } from './resources/discounts.js'
import { createItemsResource } from './resources/items.js'
import { createInvoicesResource } from './resources/invoices.js'
import { createInvoicePreferencesResource } from './resources/invoice-preferences.js'
import { createDocumentSequencesResource } from './resources/document-sequences.js'
import { createDocumentPreferencesResource } from './resources/document-preferences.js'
import { createPaymentModesResource } from './resources/payment-modes.js'
import { createPaymentMethodsResource } from './resources/payment-methods.js'
import { createPaymentIntentsResource } from './resources/payment-intents.js'
import { createQuotesResource } from './resources/quotes.js'
import { createRefundsResource } from './resources/refunds.js'
import { createReportsResource } from './resources/reports.js'
import { createReportPreferencesResource } from './resources/report-preferences.js'
import { createSalesReceiptsResource } from './resources/sales-receipts.js'
import { createSalesOrdersResource } from './resources/sales-orders.js'
import { createRecurringInvoicesResource } from './resources/recurring-invoices.js'
import { createMembersResource } from './resources/members.js'
import { createPaymentsResource } from './resources/payments.js'
import { createRolesResource } from './resources/roles.js'
import { createPaymentProvidersResource } from './resources/payment-providers.js'
import { createSubscriptionsResource } from './resources/subscriptions.js'
import { createTaxAuthoritiesResource } from './resources/tax-authorities.js'
import { createTaxRatesResource } from './resources/tax-rates.js'
import { createVendorsResource } from './resources/vendors.js'
import { createMileageResources } from './resources/mileage.js'
import { createBillingClientApprovalsResource } from './resources/client-approvals.js'
import { createBillingProjectsResources } from './resources/projects.js'
import type { ClientOptions } from '@876/projects/shared/billing/types/index'

/** Creates a tenant-scoped 876 Billing client. */
export function create876Client(options: ClientOptions = {}) {
  const runtime = buildRuntime(options)
  const catalog = createCatalogResources(runtime)
  const banking = createBankingEngineResources(runtime)
  const mileage = createMileageResources(runtime)
  const billingProjects = createBillingProjectsResources(runtime)
  const clientApprovals = createBillingClientApprovalsResource(runtime)

  return {
    bankAccounts: createBankAccountsResource(runtime),
    bankDirectory: createBankDirectoryResource(runtime),
    bankTransactions: createBankTransactionsResource(runtime),
    branding: createBrandingResource(runtime),
    ...banking,
    addons: catalog.addons,
    customers: createCustomersResource(runtime),
    customFields: createCustomFieldsResource(runtime),
    customFieldValues: createCustomFieldValuesResource(runtime),
    chartAccounts: createChartAccountsResource(runtime),
    creditNotes: createCreditNotesResource(runtime),
    currencies: createCurrenciesResource(runtime),
    discounts: createDiscountsResource(runtime),
    documentTemplates: createDocumentTemplatesResource(runtime),
    documentTemplateSelections:
      createDocumentTemplateSelectionsResource(runtime),
    documentSnapshots: createDocumentSnapshotsResource(runtime),
    documents: createDocumentsResource(runtime),
    expenseCategories: createExpenseCategoriesResource(runtime),
    expenses: createExpensesResource(runtime),
    invoices: createInvoicesResource(runtime),
    invoicePreferences: createInvoicePreferencesResource(runtime),
    documentSequences: createDocumentSequencesResource(runtime),
    documentPreferences: createDocumentPreferencesResource(runtime),
    items: createItemsResource(runtime),
    members: createMembersResource(runtime),
    modules: createModulesResource(runtime),
    paymentModes: createPaymentModesResource(runtime),
    paymentMethods: createPaymentMethodsResource(runtime),
    paymentIntents: createPaymentIntentsResource(runtime),
    paymentProviders: createPaymentProvidersResource(runtime),
    paymentTerms: createPaymentTermsResource(runtime),
    payments: createPaymentsResource(runtime),
    plans: catalog.plans,
    prices: catalog.prices,
    priceLists: catalog.priceLists,
    products: catalog.products,
    quotes: createQuotesResource(runtime),
    refunds: createRefundsResource(runtime),
    reports: createReportsResource(runtime),
    reportPreferences: createReportPreferencesResource(runtime),
    roles: createRolesResource(runtime),
    salesReceipts: createSalesReceiptsResource(runtime),
    salesOrders: createSalesOrdersResource(runtime),
    recurringInvoices: createRecurringInvoicesResource(runtime),
    salespeople: createSalespeopleResource(runtime),
    subscriptions: createSubscriptionsResource(runtime),
    taxAuthorities: createTaxAuthoritiesResource(runtime),
    taxRates: createTaxRatesResource(runtime),
    vendors: createVendorsResource(runtime),
    ...mileage,
    ...billingProjects,
    clientApprovals,
  }
}

export type Client = ReturnType<typeof create876Client>
