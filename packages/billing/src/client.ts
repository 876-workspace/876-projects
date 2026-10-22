import { buildRuntime } from './runtime'
import { createBankAccountsResource } from './resources/bank-accounts'
import { createBankDirectoryResource } from './resources/bank-directory'
import { createBankTransactionsResource } from './resources/bank-transactions'
import { createBankingEngineResources } from './resources/banking-engine'
import { createBrandingResource } from './resources/branding'
import { createCatalogResources } from './resources/catalog'
import { createCustomersResource } from './resources/customers'
import {
  createCustomFieldsResource,
  createCustomFieldValuesResource,
} from './resources/custom-fields'
import {
  createDocumentTemplatesResource,
  createDocumentTemplateSelectionsResource,
  createDocumentSnapshotsResource,
  createDocumentsResource,
} from './resources/document-templates'
import { createChartAccountsResource } from './resources/chart-accounts'
import { createCreditNotesResource } from './resources/credit-notes'
import { createExpenseCategoriesResource } from './resources/expense-categories'
import { createExpensesResource } from './resources/expenses'
import { createCurrenciesResource } from './resources/currencies'
import { createModulesResource } from './resources/modules'
import {
  createPaymentTermsResource,
  createSalespeopleResource,
} from './resources/commercial'
import { createDiscountsResource } from './resources/discounts'
import { createItemsResource } from './resources/items'
import { createInvoicesResource } from './resources/invoices'
import { createInvoicePreferencesResource } from './resources/invoice-preferences'
import { createDocumentSequencesResource } from './resources/document-sequences'
import { createDocumentPreferencesResource } from './resources/document-preferences'
import { createPaymentModesResource } from './resources/payment-modes'
import { createPaymentMethodsResource } from './resources/payment-methods'
import { createPaymentIntentsResource } from './resources/payment-intents'
import { createQuotesResource } from './resources/quotes'
import { createRefundsResource } from './resources/refunds'
import { createReportsResource } from './resources/reports'
import { createReportPreferencesResource } from './resources/report-preferences'
import { createSalesReceiptsResource } from './resources/sales-receipts'
import { createSalesOrdersResource } from './resources/sales-orders'
import { createRecurringInvoicesResource } from './resources/recurring-invoices'
import { createMembersResource } from './resources/members'
import { createPaymentsResource } from './resources/payments'
import { createRolesResource } from './resources/roles'
import { createPaymentProvidersResource } from './resources/payment-providers'
import { createSubscriptionsResource } from './resources/subscriptions'
import { createTaxAuthoritiesResource } from './resources/tax-authorities'
import { createTaxRatesResource } from './resources/tax-rates'
import { createVendorsResource } from './resources/vendors'
import { createMileageResources } from './resources/mileage'
import { createBillingClientApprovalsResource } from './resources/client-approvals'
import { createBillingProjectsResources } from './resources/projects'
import type { ClientOptions } from './types'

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
