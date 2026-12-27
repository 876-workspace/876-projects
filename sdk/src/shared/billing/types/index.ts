/**
 * Billing contracts and colocated Zod schemas.
 *
 * Import types from `@876/billing` (public surface) or from this folder for
 * internal package use. Runtime schemas stay internal — they are re-exported
 * from `../schemas` for existing resource importers.
 */

// Shared primitives and enums
export type { Branding, BrandingUpdateParams } from './branding.js'
export type {
  DeletedDocumentTemplate,
  DocumentTemplate,
  DocumentTemplateCloneParams,
  DocumentTemplateCreateParams,
  DocumentTemplateList,
  DocumentTemplateListParams,
  DocumentTemplateStatus,
  DocumentTemplateUpdateParams,
  ResolvedDocumentTemplate,
  DocumentTemplateVersion,
  CustomerDocumentTemplate,
  DeletedCustomerDocumentTemplate,
  DocumentTemplateSelection,
  DocumentSnapshot,
  DocumentSnapshotMetadata,
  ResolvedDocumentTemplateParams,
} from './document-template.js'
export {
  brandingResourceSchema,
  brandingUpdateBodySchema,
} from './branding.schema.js'
export {
  deletedDocumentTemplateSchema,
  documentTemplateCreateBodySchema,
  documentTemplateListSchema,
  documentTemplateSchema,
  documentTemplateUpdateBodySchema,
  resolvedDocumentTemplateSchema,
  documentTemplateVersionSchema,
  documentTemplateVersionListSchema,
  customerDocumentTemplateSchema,
  customerDocumentTemplateListSchema,
  deletedCustomerDocumentTemplateSchema,
  documentTemplateSelectionSchema,
  documentSnapshotSchema,
  documentSnapshotMetadataSchema,
  documentSnapshotListSchema,
} from './document-template.schema.js'

export type {
  Error,
  Result,
  List,
  ClientOptions,
  RequestOptions,
  MinorAmount,
  JsonValue,
} from './common.js'
export {
  createdResourceSchema,
  deletedResourceSchema,
  listSchema,
} from './common.schema.js'
export type {
  CustomerType,
  CustomerKind,
  TaxBehavior,
  LateFeeCalculationType,
  BankAccountType,
  BankTransactionType,
  BankTransactionStatus,
  SubscriptionStatus,
  ItemType,
  IntervalUnit,
  PriceType,
  PricingModel,
  AddonAssociationType,
  AddonAssociationEvent,
  AddonAssociationFrequency,
  SubscriptionChangeTiming,
  SubscriptionResumeBillingBehavior,
} from './enums.js'

// Customer
export type {
  CustomerCreateParams,
  CustomerCreated,
  CustomerOpeningBalanceParams,
  CustomerLedgerEntry,
  CustomerAccount,
  CustomerContact,
  CustomerContactCreateParams,
  CustomerContactCreated,
  CustomerContactUpdateParams,
  CustomerContactList,
  DeletedCustomerContact,
  CustomerStatus,
  CustomerBalance,
  Customer,
  CustomerList,
  CustomerListParams,
  CustomerUpdateParams,
  DeletedCustomer,
} from './customer.js'
export {
  CustomerCreatedSchema,
  CustomerContactCreatedSchema,
  CustomerAccountSchema,
  CustomerContactSchema,
  CustomerContactListSchema,
  DeletedCustomerContactSchema,
  CustomerSchema,
  CustomerListSchema,
  DeletedCustomerSchema,
} from './customer.schema.js'

// Invoice
export type {
  InvoiceListParams,
  Invoice,
  InvoiceList,
  DocumentLineCreateParams,
  InvoiceCreateParams,
  InvoicePreferenceUpdateParams,
  InvoicePreference,
  InvoicePreferenceUpdated,
  LateFeeRun,
  InvoiceFinalizeParams,
  InvoiceVoidParams,
  InvoiceWriteOffParams,
  InvoiceCreated,
  InvoiceUpdateParams,
  InvoiceDetail,
  DeletedInvoice,
  QuoteListParams,
  QuoteCreateParams,
  QuoteLineCreateParams,
  QuoteUpdateParams,
  Quote,
  QuoteList,
  DeletedQuote,
} from './invoice.js'
export {
  InvoiceSchema,
  DeletedInvoiceSchema,
  InvoiceListSchema,
  InvoiceCreatedSchema,
  InvoicePreferenceSchema,
  InvoicePreferenceUpdatedSchema,
  LateFeeRunSchema,
  QuoteSchema,
  QuoteListSchema,
  DeletedQuoteSchema,
} from './invoice.schema.js'

export type {
  RecurringInvoice,
  RecurringInvoiceStatus,
  RecurringInvoiceGenerationMode,
  RecurringInvoiceFrequency,
  RecurringInvoiceCreateParams,
  RecurringInvoiceFromInvoiceParams,
  RecurringInvoiceUpdateParams,
  RecurringInvoiceList,
  RecurringInvoiceListParams,
  DeletedRecurringInvoice,
} from './recurring-invoice.js'
export {
  RecurringInvoiceSchema,
  RecurringInvoiceListSchema,
  DeletedRecurringInvoiceSchema,
} from './recurring-invoice.schema.js'

// Credit notes
export type {
  CreditNote,
  CreditNoteAllocationParams,
  CreditNoteApplyParams,
  CreditNoteCreateParams,
  CreditNoteLineCreateParams,
  CreditNoteList,
  CreditNoteListParams,
} from './credit-note.js'
export { CreditNoteListSchema, CreditNoteSchema } from './credit-note.schema.js'

// Bank accounts + booked transactions
export type {
  BankAccountCreateParams,
  BankAccountUpdateParams,
  BankAccount,
  BankAccountCreated,
  BankAccountDeleted,
  BankAccountNumber,
} from './bank-account.js'
export {
  BankAccountTypeSchema,
  BankAccountCreatedSchema,
  BankAccountDeletedSchema,
  BankAccountSchema,
  BankAccountListSchema,
  BankAccountNumberSchema,
} from './bank-account.schema.js'
export type {
  BankTransactionCreateParams,
  BankTransactionUpdateParams,
  BankTransaction,
  BankTransactionCreated,
  BankTransactionDeleted,
} from './bank-transaction.js'
export {
  BankTransactionCreatedSchema,
  BankTransactionDeletedSchema,
  BankTransactionSchema,
  BankTransactionListSchema,
} from './bank-transaction.schema.js'

// Banking engine: statement evidence, matching, transfers, rules, reconciliation
export type {
  StatementLineType,
  StatementLineStatus,
  StatementImportSource,
  StatementFormat,
  StatementDateFormat,
  StatementNumberFormat,
  StatementFileMapping,
  StatementFilePreviewParams,
  StatementFileImportParams,
  BankStatementLineInput,
  BankStatementImportCreateParams,
  BankStatementImport,
  BankStatementLine,
  BankStatementImportWithLines,
  BankStatementMatchItem,
  BankStatementMatch,
  BankStatementMatchParams,
  BankMatchCandidate,
  BankStatementCategorizeParams,
  BankStatementCategorizeResult,
  BankStatementPreviewLine,
  BankStatementPreviewError,
  BankStatementPreview,
  BankTransferCreateParams,
  BankTransfer,
  BankReconciliationCreateParams,
  BankReconciliation,
  BankRuleField,
  BankRuleOperator,
  BankRuleConditionParams,
  BankRuleAction,
  BankRuleCreateParams,
  BankRuleUpdateParams,
  BankRule,
  DeletedBankRule,
  BankStatementImportList,
  BankStatementLineList,
  BankMatchCandidateList,
  BankTransferList,
  BankDepositCreateParams,
  BankDeposit,
  BankDepositList,
  BankReconciliationList,
  BankRuleList,
  BankingRequestOptions,
} from './banking-engine.js'
export {
  BankStatementImportSchema,
  BankStatementLineSchema,
  BankStatementImportWithLinesSchema,
  BankStatementPreviewSchema,
  BankStatementMatchSchema,
  BankMatchCandidateSchema,
  BankStatementCategorizeResultSchema,
  BankTransferSchema,
  BankDepositSchema,
  BankDepositListSchema,
  BankReconciliationSchema,
  BankRuleSchema,
  DeletedBankRuleSchema,
  BankStatementImportListSchema,
  BankStatementLineListSchema,
  BankMatchCandidateListSchema,
  BankTransferListSchema,
  BankReconciliationListSchema,
  BankRuleListSchema,
} from './banking-engine.schema.js'

// Payment mode + payment
export type {
  PaymentModeCreateParams,
  PaymentModeUpdateParams,
  PaymentMode,
  PaymentModeCreated,
  PaymentModeDeleted,
} from './payment-mode.js'
export {
  PaymentModeCreatedSchema,
  PaymentModeDeletedSchema,
  PaymentModeSchema,
  PaymentModeListSchema,
} from './payment-mode.schema.js'
export type {
  PaymentMethodType,
  PaymentMethodStatus,
  PaymentMethodCreateParams,
  PaymentMethodUpdateParams,
  PaymentMethodListParams,
  PaymentMethod,
  PaymentMethodList,
  DeletedPaymentMethod,
} from './payment-method.js'
export {
  DeletedPaymentMethodSchema,
  PaymentMethodListSchema,
  PaymentMethodSchema,
} from './payment-method.schema.js'
export type {
  PaymentIntentStatus,
  PaymentIntentCreateParams,
  PaymentIntentCancelParams,
  PaymentIntentListParams,
  PaymentIntent,
  PaymentIntentList,
} from './payment-intent.js'
export {
  PaymentIntentListSchema,
  PaymentIntentSchema,
} from './payment-intent.schema.js'
export type {
  PaymentAllocationParams,
  PaymentCreateParams,
  PaymentApplyParams,
  PaymentUpdateParams,
  PaymentAllocation,
  Payment,
  PaymentCreated,
  PaymentDeleted,
} from './payment.js'
export {
  PaymentCreatedSchema,
  PaymentDeletedSchema,
  PaymentSchema,
  PaymentListSchema,
} from './payment.schema.js'

// Subscription core
export type {
  SubscriptionItemCreateParams,
  SubscriptionCreateParams,
  SubscriptionCreated,
  SubscriptionProrationPreviewParams,
  SubscriptionManualInvoiceParams,
  UpcomingInvoiceLine,
  UpcomingInvoice,
  ProrationPreview,
} from './subscription.js'
export {
  SubscriptionCreatedSchema,
  UpcomingInvoiceSchema,
  ProrationPreviewSchema,
} from './subscription.schema.js'

// Subscription lifecycle
export type {
  SubscriptionPauseParams,
  SubscriptionResumeParams,
  SubscriptionCancelParams,
  SubscriptionReactivateParams,
  SubscriptionExtendParams,
  SubscriptionAmendmentCreateParams,
  SubscriptionChargeCreateParams,
  SubscriptionDiscountCreateParams,
  SubscriptionMutationResult,
  SubscriptionChargeCreated,
  SubscriptionDiscountCreated,
  SubscriptionChargeMutationResult,
  SubscriptionDiscountMutationResult,
  SubscriptionPreferenceUpdateParams,
  SubscriptionPreferences,
  SubscriptionPreferencesUpdated,
  SubscriptionBulkInvoiceModeParams,
  SubscriptionBulkUpdateResult,
  SubscriptionCustomViewRuleParams,
  SubscriptionCustomViewCreateParams,
  SubscriptionCustomView,
  SubscriptionViewMutationResult,
} from './subscription-lifecycle.js'
export {
  SubscriptionMutationResultSchema,
  SubscriptionChargeCreatedSchema,
  SubscriptionDiscountCreatedSchema,
  SubscriptionChargeMutationResultSchema,
  SubscriptionDiscountMutationResultSchema,
  SubscriptionPreferencesSchema,
  SubscriptionPreferencesUpdatedSchema,
  SubscriptionBulkUpdateResultSchema,
  SubscriptionCustomViewListSchema,
  SubscriptionViewMutationResultSchema,
} from './subscription-lifecycle.schema.js'

// Commercial
export type {
  PaymentTermCreateParams,
  PaymentTerm,
  PaymentTermDeleted,
  PaymentTermListParams,
  PaymentTermUpdateParams,
} from './payment-term.js'
export {
  PaymentTermCreatedSchema,
  PaymentTermDeletedSchema,
  PaymentTermSchema,
  PaymentTermListSchema,
} from './payment-term.schema.js'
export type {
  DocumentPreference,
  DocumentPreferenceType,
  DocumentPreferenceUpdateParams,
} from './document-preference.js'
export {
  DocumentPreferenceListSchema,
  DocumentPreferenceSchema,
} from './document-preference.schema.js'
export type { SalespersonCreateParams, Salesperson } from './salesperson.js'
export {
  SalespersonCreatedSchema,
  SalespersonSchema,
  SalespersonListSchema,
} from './salesperson.schema.js'
export type {
  CouponCreateParams,
  CouponUpdateParams,
  CouponCreated,
  CouponDeleted,
  Coupon,
} from './coupon.js'
export {
  CouponCreatedSchema,
  CouponDeletedSchema,
  CouponSchema,
  CouponListSchema,
} from './coupon.schema.js'
export type { PromotionCodeCreateParams, PromotionCode } from './promotion-code.js'
export {
  PromotionCodeCreatedSchema,
  PromotionCodeSchema,
  PromotionCodeListSchema,
} from './promotion-code.schema.js'

// Catalog
export type {
  ProductCreateParams,
  ProductUpdateParams,
  ProductListParams,
  PlanCreateParams,
  PlanUpdateParams,
  PlanListParams,
  PriceTierCreateParams,
  PriceCreateParams,
  PriceUpdateParams,
  PriceQueryParams,
  AddonAssociationUpsertParams,
  AddonAssociationBatchResult,
  AddonPriceCreateParams,
  AddonCreateParams,
  AddonUpdateParams,
  AddonListParams,
  PriceListEntryCreateParams,
  PriceListEntriesReplaceParams,
  PriceListCreateParams,
  PriceListUpdateParams,
  PriceListListParams,
  CatalogCloneParams,
  CatalogResource,
  CatalogCreated,
  CatalogDeleted,
  ResolvedPrice,
} from './catalog.js'

// Payment providers
export type {
  PaymentProvider,
  PaymentProviderConnectionCreateParams,
  PaymentProviderConnectionUpdateParams,
  PaymentProviderConnection,
} from './payment-provider.js'
export {
  PaymentProviderSchema,
  PaymentProviderConnectionCreatedSchema,
  PaymentProviderConnectionSchema,
  PaymentProviderListSchema,
  PaymentProviderConnectionListSchema,
} from './payment-provider.schema.js'

// Tax
export type {
  TaxAuthorityCreateParams,
  TaxAuthorityUpdateParams,
  TaxAuthority,
  TaxAuthorityCreated,
  TaxRateCreateParams,
  TaxRateUpdateParams,
  TaxRate,
  TaxRateCreated,
} from './tax.js'
export {
  TaxAuthorityCreatedSchema,
  TaxRateCreatedSchema,
  TaxAuthoritySchema,
  TaxRateSchema,
  TaxAuthorityListSchema,
  TaxRateListSchema,
} from './tax.schema.js'

// Currencies
export type {
  Currency,
  CurrencyCreated,
  CurrencyEnableParams,
  CurrencyUpdateParams,
  CurrencyMutation,
} from './currency.js'
export {
  CurrencyCreatedSchema,
  CurrencyListSchema,
  CurrencyMutationSchema,
  CurrencySchema,
} from './currency.js'

// Reporting
export type {
  ReportGroupBy,
  ReportRangeParams,
  CashSummaryParams,
  ReceivablesAgingParams,
  ItemSalesParams,
  ItemSalesSummaryParams,
  CustomerSalesParams,
  SubscriptionSummaryParams,
  ReportPreferences,
  ReportPreferencesUpdateParams,
  MoneyBreakdown,
  InvoiceSourceSplit,
  SalesSummary,
  CashSummary,
  ReceivablesAging,
  ItemSalesRow,
  ItemSales,
  ItemSalesSummary,
  CustomerSales,
  SubscriptionSummary,
} from './reporting.js'
export {
  SalesSummarySchema,
  CashSummarySchema,
  ReceivablesAgingSchema,
  ItemSalesSchema,
  ItemSalesSummarySchema,
  CustomerSalesSchema,
  SubscriptionSummarySchema,
  ReportPreferencesSchema,
} from './reporting.schema.js'

// Reporting platform contracts (saved reports, pins)
export type {
  ReportPinShape,
  ReportPinCreateParams,
  ReportPinDeleteParams,
  ReportPinList,
  ReportPinDeleted,
  ReportCatalogEntry,
  ReportQuery,
  ReportResult,
  SavedReportShape,
  SavedReportCreateParams,
  SavedReportUpdateParams,
  SavedReportList,
  SavedReportDeleted,
} from './report-runtime.schema.js'
export {
  ReportCatalogSchema,
  ReportResultSchema,
  ReportQuerySchema,
  SavedReportSchema,
  SavedReportListSchema,
  SavedReportDeletedSchema,
  SavedReportCreateParamsSchema,
  SavedReportUpdateParamsSchema,
  ReportPinSchema,
  ReportPinListSchema,
  ReportPinDeletedSchema,
  ReportPinCreateParamsSchema,
  ReportPinDeleteParamsSchema,
} from './report-runtime.schema.js'

// Finance workspace roles
export type {
  Role,
  RoleCreated,
  RoleCreateParams,
  RoleDeleted,
  RoleUpdateParams,
} from './role.js'
export {
  RoleCreatedSchema,
  RoleDeletedSchema,
  RoleListSchema,
  RoleSchema,
} from './role.schema.js'

// Finance workspace members
export type {
  Member,
  MemberAccess,
  MemberAccessResolveParams,
  MemberRole,
  MemberStatus,
  MemberUpdateParams,
  MemberUpdated,
} from './member.js'
export {
  MemberAccessSchema,
  MemberListSchema,
  MemberSchema,
  MemberUpdatedSchema,
} from './member.schema.js'

// Refunds
export type {
  Refund,
  RefundCreated,
  RefundCreateParams,
  RefundList,
} from './refund.js'
export {
  RefundCreatedSchema,
  RefundListSchema,
  RefundSchema,
} from './refund.schema.js'

// Vendors
export type {
  Vendor,
  VendorCreated,
  VendorCreateParams,
  VendorDeleted,
  VendorListParams,
  VendorStatus,
  VendorUpdateParams,
} from './vendor.js'
export {
  VendorCreatedSchema,
  VendorDeletedSchema,
  VendorListSchema,
  VendorSchema,
} from './vendor.schema.js'

// Expenses
export type {
  Expense,
  ExpenseAccountingStatus,
  ExpenseAttachment,
  ExpenseAttachmentCreateParams,
  ExpenseAttachmentDeleted,
  ExpenseAttachmentType,
  ExpenseBillingStatus,
  ExpenseCreateParams,
  ExpenseDeleted,
  ExpenseDuplicateParams,
  ExpenseLine,
  ExpenseLineCreateParams,
  ExpenseList,
  ExpenseListParams,
  ExpenseMarkupType,
  ExpenseSource,
  ExpenseUpdateParams,
  ExpenseVoidParams,
  UnbilledExpenseLine,
  UnbilledExpenseLineList,
} from './expense.js'
export {
  ExpenseAttachmentDeletedSchema,
  ExpenseAttachmentSchema,
  ExpenseDeletedSchema,
  ExpenseLineSchema,
  ExpenseListSchema,
  ExpenseSchema,
  UnbilledExpenseLineListSchema,
  UnbilledExpenseLineSchema,
} from './expense.schema.js'

// Chart of accounts
export type {
  ChartAccount,
  ChartAccountClassification,
  ChartAccountCreateParams,
  ChartAccountDeleted,
  ChartAccountFields,
  ChartAccountList,
  ChartAccountListParams,
  ChartAccountNormalBalance,
  ChartAccountPostingPolicy,
  ChartAccountStatus,
  ChartAccountType,
  ChartAccountUpdateParams,
} from './chart-account.js'
export {
  ChartAccountDeletedSchema,
  ChartAccountListSchema,
  ChartAccountSchema,
} from './chart-account.schema.js'

// Billing workspaces (internal projections)
export type { Tenant, TenantListParams, TenantStatus } from './tenant.js'
export { TenantListSchema, TenantSchema } from './tenant.schema.js'

// Billing dashboard projection
export type {
  BillingDashboard,
  DashboardIssuedInvoiceTotals,
  DashboardReceivablesOverdue,
  DashboardRecurringRevenue,
  DashboardSalesThisMonth,
} from './dashboard.js'
export { BillingDashboardSchema } from './dashboard.schema.js'

export type {
  ExpenseCategory,
  ExpenseCategoryCreateParams,
  ExpenseCategoryList,
  ExpenseCategoryListParams,
  ExpenseCategoryStatus,
  ExpenseCategoryUpdateParams,
} from './expense-category.js'
export {
  ExpenseCategoryListSchema,
  ExpenseCategorySchema,
} from './expense-category.schema.js'
export type {
  DeletedMileageResource,
  DistanceUnit,
  MileageCalculationMethod,
  MileageEntry,
  MileageEntryCreateParams,
  MileageEntryUpdateParams,
  MileageRate,
  MileageRateCreateParams,
  MileageRateUpdateParams,
  Vehicle,
  VehicleCreateParams,
  VehicleUpdateParams,
} from './mileage.js'
export {
  DeletedMileageResourceSchema,
  MileageEntryListSchema,
  MileageEntrySchema,
  MileageRateListSchema,
  MileageRateSchema,
  VehicleListSchema,
  VehicleSchema,
} from './mileage.schema.js'
export type {
  BillingBasis,
  BillingProject,
  BillingProjectCreateParams,
  BillingProjectList,
  BillingProjectMember,
  BillingProjectMemberCreateParams,
  BillingProjectMemberList,
  BillingProjectMemberUpdateParams,
  BillingProjectProfitability,
  BillingProjectRate,
  BillingProjectRateCreateParams,
  BillingProjectRateList,
  BillingProjectRateUpdateParams,
  BillingProjectStatus,
  BillingProjectTask,
  BillingProjectTaskCreateParams,
  BillingProjectTaskList,
  BillingProjectTaskUpdateParams,
  BillingProjectUpdateParams,
  BillingRateKind,
  BillingRateSource,
  BillingRateUnit,
  BillingTimeBilling,
  BillingTimeBillingList,
  BillingTimeBillingListParams,
  BillingTimeBillingUpsertParams,
  BillingTimeUnbilledSummary,
  BillingTimeUnbilledSummaryList,
  BillingTimeWriteOffResult,
  CustomerApprovalStatus,
  DeletedBillingProjectResource,
  InvoiceFromTimeParams,
  InvoiceFromTimeResult,
  InvoiceGrouping,
  TimeBillingStatus,
  UnbilledSummaryParams,
} from './billing-project.js'
export type {
  ClientApproval,
  ClientApprovalCreateParams,
  ClientApprovalDecideParams,
  ClientApprovalItem,
  ClientApprovalList,
  ClientApprovalListParams,
  ClientApprovalStatus,
  ClientApprovalUpdateParams,
  DeletedClientApproval,
} from './client-approval.js'
export {
  ClientApprovalItemSchema,
  ClientApprovalListSchema,
  ClientApprovalSchema,
  DeletedClientApprovalSchema,
} from './client-approval.schema.js'
export {
  BillingProjectListSchema,
  BillingProjectMemberListSchema,
  BillingProjectMemberSchema,
  BillingProjectProfitabilitySchema,
  BillingProjectRateListSchema,
  BillingProjectRateSchema,
  BillingProjectSchema,
  BillingProjectTaskListSchema,
  BillingProjectTaskSchema,
  BillingTimeBillingListSchema,
  BillingTimeBillingSchema,
  BillingTimeUnbilledSummaryListSchema,
  BillingTimeUnbilledSummarySchema,
  BillingTimeWriteOffResultSchema,
  DeletedBillingProjectResourceSchema,
  InvoiceFromTimeResultSchema,
} from './billing-project.schema.js'
