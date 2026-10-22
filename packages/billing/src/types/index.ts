/**
 * Billing contracts and colocated Zod schemas.
 *
 * Import types from `@876/billing` (public surface) or from this folder for
 * internal package use. Runtime schemas stay internal — they are re-exported
 * from `../schemas` for existing resource importers.
 */

// Shared primitives and enums
export type { Branding, BrandingUpdateParams } from './branding'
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
} from './document-template'
export {
  brandingResourceSchema,
  brandingUpdateBodySchema,
} from './branding.schema'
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
} from './document-template.schema'

export type {
  Error,
  Result,
  List,
  ClientOptions,
  RequestOptions,
  MinorAmount,
  JsonValue,
} from './common'
export {
  createdResourceSchema,
  deletedResourceSchema,
  listSchema,
} from './common.schema'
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
} from './enums'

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
  Customer,
  CustomerList,
  CustomerListParams,
  CustomerUpdateParams,
  DeletedCustomer,
} from './customer'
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
} from './customer.schema'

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
} from './invoice'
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
} from './invoice.schema'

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
} from './recurring-invoice'
export {
  RecurringInvoiceSchema,
  RecurringInvoiceListSchema,
  DeletedRecurringInvoiceSchema,
} from './recurring-invoice.schema'

// Credit notes
export type {
  CreditNote,
  CreditNoteAllocationParams,
  CreditNoteApplyParams,
  CreditNoteCreateParams,
  CreditNoteLineCreateParams,
  CreditNoteList,
  CreditNoteListParams,
} from './credit-note'
export { CreditNoteListSchema, CreditNoteSchema } from './credit-note.schema'

// Bank accounts + booked transactions
export type {
  BankAccountCreateParams,
  BankAccountUpdateParams,
  BankAccount,
  BankAccountCreated,
  BankAccountDeleted,
  BankAccountNumber,
} from './bank-account'
export {
  BankAccountTypeSchema,
  BankAccountCreatedSchema,
  BankAccountDeletedSchema,
  BankAccountSchema,
  BankAccountListSchema,
  BankAccountNumberSchema,
} from './bank-account.schema'
export type {
  BankTransactionCreateParams,
  BankTransactionUpdateParams,
  BankTransaction,
  BankTransactionCreated,
  BankTransactionDeleted,
} from './bank-transaction'
export {
  BankTransactionCreatedSchema,
  BankTransactionDeletedSchema,
  BankTransactionSchema,
  BankTransactionListSchema,
} from './bank-transaction.schema'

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
} from './banking-engine'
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
} from './banking-engine.schema'

// Payment mode + payment
export type {
  PaymentModeCreateParams,
  PaymentModeUpdateParams,
  PaymentMode,
  PaymentModeCreated,
  PaymentModeDeleted,
} from './payment-mode'
export {
  PaymentModeCreatedSchema,
  PaymentModeDeletedSchema,
  PaymentModeSchema,
  PaymentModeListSchema,
} from './payment-mode.schema'
export type {
  PaymentMethodType,
  PaymentMethodStatus,
  PaymentMethodCreateParams,
  PaymentMethodUpdateParams,
  PaymentMethodListParams,
  PaymentMethod,
  PaymentMethodList,
  DeletedPaymentMethod,
} from './payment-method'
export {
  DeletedPaymentMethodSchema,
  PaymentMethodListSchema,
  PaymentMethodSchema,
} from './payment-method.schema'
export type {
  PaymentIntentStatus,
  PaymentIntentCreateParams,
  PaymentIntentCancelParams,
  PaymentIntentListParams,
  PaymentIntent,
  PaymentIntentList,
} from './payment-intent'
export {
  PaymentIntentListSchema,
  PaymentIntentSchema,
} from './payment-intent.schema'
export type {
  PaymentAllocationParams,
  PaymentCreateParams,
  PaymentApplyParams,
  PaymentUpdateParams,
  PaymentAllocation,
  Payment,
  PaymentCreated,
  PaymentDeleted,
} from './payment'
export {
  PaymentCreatedSchema,
  PaymentDeletedSchema,
  PaymentSchema,
  PaymentListSchema,
} from './payment.schema'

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
} from './subscription'
export {
  SubscriptionCreatedSchema,
  UpcomingInvoiceSchema,
  ProrationPreviewSchema,
} from './subscription.schema'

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
} from './subscription-lifecycle'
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
} from './subscription-lifecycle.schema'

// Commercial
export type {
  PaymentTermCreateParams,
  PaymentTerm,
  PaymentTermDeleted,
  PaymentTermListParams,
  PaymentTermUpdateParams,
} from './payment-term'
export {
  PaymentTermCreatedSchema,
  PaymentTermDeletedSchema,
  PaymentTermSchema,
  PaymentTermListSchema,
} from './payment-term.schema'
export type {
  DocumentPreference,
  DocumentPreferenceType,
  DocumentPreferenceUpdateParams,
} from './document-preference'
export {
  DocumentPreferenceListSchema,
  DocumentPreferenceSchema,
} from './document-preference.schema'
export type { SalespersonCreateParams, Salesperson } from './salesperson'
export {
  SalespersonCreatedSchema,
  SalespersonSchema,
  SalespersonListSchema,
} from './salesperson.schema'
export type {
  CouponCreateParams,
  CouponUpdateParams,
  CouponCreated,
  CouponDeleted,
  Coupon,
} from './coupon'
export {
  CouponCreatedSchema,
  CouponDeletedSchema,
  CouponSchema,
  CouponListSchema,
} from './coupon.schema'
export type { PromotionCodeCreateParams, PromotionCode } from './promotion-code'
export {
  PromotionCodeCreatedSchema,
  PromotionCodeSchema,
  PromotionCodeListSchema,
} from './promotion-code.schema'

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
} from './catalog'

// Payment providers
export type {
  PaymentProvider,
  PaymentProviderConnectionCreateParams,
  PaymentProviderConnectionUpdateParams,
  PaymentProviderConnection,
} from './payment-provider'
export {
  PaymentProviderSchema,
  PaymentProviderConnectionCreatedSchema,
  PaymentProviderConnectionSchema,
  PaymentProviderListSchema,
  PaymentProviderConnectionListSchema,
} from './payment-provider.schema'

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
} from './tax'
export {
  TaxAuthorityCreatedSchema,
  TaxRateCreatedSchema,
  TaxAuthoritySchema,
  TaxRateSchema,
  TaxAuthorityListSchema,
  TaxRateListSchema,
} from './tax.schema'

// Currencies
export type {
  Currency,
  CurrencyCreated,
  CurrencyEnableParams,
  CurrencyUpdateParams,
  CurrencyMutation,
} from './currency'
export {
  CurrencyCreatedSchema,
  CurrencyListSchema,
  CurrencyMutationSchema,
  CurrencySchema,
} from './currency'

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
} from './reporting'
export {
  SalesSummarySchema,
  CashSummarySchema,
  ReceivablesAgingSchema,
  ItemSalesSchema,
  ItemSalesSummarySchema,
  CustomerSalesSchema,
  SubscriptionSummarySchema,
  ReportPreferencesSchema,
} from './reporting.schema'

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
} from './report-runtime.schema'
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
} from './report-runtime.schema'

// Finance workspace roles
export type {
  Role,
  RoleCreated,
  RoleCreateParams,
  RoleDeleted,
  RoleUpdateParams,
} from './role'
export {
  RoleCreatedSchema,
  RoleDeletedSchema,
  RoleListSchema,
  RoleSchema,
} from './role.schema'

// Finance workspace members
export type {
  Member,
  MemberAccess,
  MemberAccessResolveParams,
  MemberRole,
  MemberStatus,
  MemberUpdateParams,
  MemberUpdated,
} from './member'
export {
  MemberAccessSchema,
  MemberListSchema,
  MemberSchema,
  MemberUpdatedSchema,
} from './member.schema'

// Refunds
export type {
  Refund,
  RefundCreated,
  RefundCreateParams,
  RefundList,
} from './refund'
export {
  RefundCreatedSchema,
  RefundListSchema,
  RefundSchema,
} from './refund.schema'

// Vendors
export type {
  Vendor,
  VendorCreated,
  VendorCreateParams,
  VendorDeleted,
  VendorListParams,
  VendorStatus,
  VendorUpdateParams,
} from './vendor'
export {
  VendorCreatedSchema,
  VendorDeletedSchema,
  VendorListSchema,
  VendorSchema,
} from './vendor.schema'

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
} from './expense'
export {
  ExpenseAttachmentDeletedSchema,
  ExpenseAttachmentSchema,
  ExpenseDeletedSchema,
  ExpenseLineSchema,
  ExpenseListSchema,
  ExpenseSchema,
  UnbilledExpenseLineListSchema,
  UnbilledExpenseLineSchema,
} from './expense.schema'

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
} from './chart-account'
export {
  ChartAccountDeletedSchema,
  ChartAccountListSchema,
  ChartAccountSchema,
} from './chart-account.schema'

// Billing workspaces (internal projections)
export type { Tenant, TenantListParams, TenantStatus } from './tenant'
export { TenantListSchema, TenantSchema } from './tenant.schema'

// Billing dashboard projection
export type {
  BillingDashboard,
  DashboardIssuedInvoiceTotals,
  DashboardReceivablesOverdue,
  DashboardRecurringRevenue,
  DashboardSalesThisMonth,
} from './dashboard'
export { BillingDashboardSchema } from './dashboard.schema'

export type {
  ExpenseCategory,
  ExpenseCategoryCreateParams,
  ExpenseCategoryList,
  ExpenseCategoryListParams,
  ExpenseCategoryStatus,
  ExpenseCategoryUpdateParams,
} from './expense-category'
export {
  ExpenseCategoryListSchema,
  ExpenseCategorySchema,
} from './expense-category.schema'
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
} from './mileage'
export {
  DeletedMileageResourceSchema,
  MileageEntryListSchema,
  MileageEntrySchema,
  MileageRateListSchema,
  MileageRateSchema,
  VehicleListSchema,
  VehicleSchema,
} from './mileage.schema'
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
} from './billing-project'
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
} from './client-approval'
export {
  ClientApprovalItemSchema,
  ClientApprovalListSchema,
  ClientApprovalSchema,
  DeletedClientApprovalSchema,
} from './client-approval.schema'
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
} from './billing-project.schema'
