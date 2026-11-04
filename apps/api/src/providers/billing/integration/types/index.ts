/**
 * Billing integration contracts and colocated Zod schemas.
 *
 * Public package surface re-exports types only via `@876/billing/integration`.
 * Runtime schemas stay internal and are re-exported from `../schemas`.
 */

export type {
  Branding,
  BrandingUpdateParams,
  DeletedDocumentTemplate,
  DocumentTemplate,
  DocumentTemplateCreateParams,
  DocumentTemplateList,
  DocumentTemplateListParams,
  DocumentTemplateUpdateParams,
  ResolvedDocumentTemplate,
} from '@876/projects/shared/billing/types/index'
export {
  brandingResourceSchema,
  brandingUpdateBodySchema,
  deletedDocumentTemplateSchema,
  documentTemplateCreateBodySchema,
  documentTemplateListSchema,
  documentTemplateSchema,
  documentTemplateUpdateBodySchema,
  resolvedDocumentTemplateSchema,
} from '@876/projects/shared/billing/types/index'
export type {
  IntegrationClientOptions,
  IntegrationCreateOptions,
  BillingSource,
  IntegrationError,
  IntegrationResult,
  List,
} from './common.js'
export type {
  BillingCustomerType,
  BillingCustomerKind,
  BillingCustomerStatus,
  BillingItemType,
  BillingInvoiceStatus,
  BillingBankAccountType,
} from './enums.js'
export type { BillingOrganization } from './organization.js'
export { BillingOrganizationSchema } from './organization.schema.js'
export type {
  BillingContact,
  DefaultAddress,
  DefaultAddressInput,
  BillingCustomer,
  BillingCustomerCreateParams,
  BillingCustomerLinkParams,
  BillingCustomerListParams,
  BillingCustomerUpdateParams,
  DeletedBillingCustomer,
  BillingCustomerList,
} from './customer.js'
export {
  sourceSchema,
  BillingContactSchema,
  DefaultAddressSchema,
  BillingCustomerSchema,
  BillingCustomerCreatedSchema,
  BillingCustomerListSchema,
  DeletedBillingCustomerSchema,
} from './customer.schema.js'
export type { BillingCustomerCreated } from './customer.schema.js'
export type {
  BillingItem,
  BillingItemCreateParams,
  BillingItemUpdateParams,
  BillingItemStockAdjustmentParams,
  BillingStockReason,
  BillingItemListParams,
  BillingItemList,
  BillingItemVariantMode,
  BillingItemVariantOptionInput,
  BillingItemVariantStockAllocation,
  BillingItemVariantDetails,
  BillingItemVariantOption,
  BillingItemVariantMedia,
  BillingItemVariantParent,
  BillingItemVariant,
  BillingItemVariantListParams,
  BillingItemVariantGenerateParams,
  BillingItemVariantUpdateParams,
  BillingItemVariantList,
  BillingItemPreferences,
  BillingItemPreferencesUpdateParams,
  BillingItemMedia,
  BillingItemMediaAttachParams,
  BillingItemMediaReorderParams,
  BillingItemMediaList,
  DeletedBillingItem,
  DeletedBillingItemMedia,
  BillingItemIdentifierType,
  BillingItemIdentifier,
  BillingItemIdentifierParams,
  DeletedBillingItemIdentifier,
  BillingItemIdentifierList,
  BillingStockLocation,
  BillingStockLocationCreateParams,
  BillingStockLocationUpdateParams,
  BillingStockLocationList,
  BillingStockLevel,
  BillingStockLevelList,
  BillingStockState,
  BillingStockLevelSetParams,
  BillingStockLevelAdjustParams,
  BillingStockReservation,
  BillingStockReservationCreateParams,
  BillingItemStockMovement,
  BillingItemStockMovementList,
} from './item.js'
export {
  BillingItemSchema,
  BillingItemListSchema,
  BillingItemVariantOptionSchema,
  BillingItemVariantMediaSchema,
  BillingItemVariantParentSchema,
  BillingItemVariantSchema,
  BillingItemVariantListSchema,
  BillingItemPreferencesSchema,
  BillingItemMediaSchema,
  BillingItemMediaListSchema,
  DeletedBillingItemSchema,
  DeletedBillingItemMediaSchema,
  BillingItemIdentifierSchema,
  BillingItemIdentifierListSchema,
  DeletedBillingItemIdentifierSchema,
  BillingStockLocationSchema,
  BillingStockLocationListSchema,
  BillingStockLevelSchema,
  BillingStockLevelListSchema,
  BillingStockReservationSchema,
  BillingItemStockMovementListSchema,
} from './item.schema.js'
export type {
  BillingInvoiceLineCreateParams,
  BillingInvoiceCreateParams,
  BillingInvoiceUpdateParams,
  BillingInvoiceFinalizeParams,
  BillingInvoiceVoidParams,
  BillingInvoiceLine,
  BillingInvoice,
  BillingInvoiceListParams,
  BillingInvoiceList,
} from './invoice.js'
export type { BillingInvoiceWriteOffParams } from './invoice-write-off.js'
export {
  BillingInvoiceSchema,
  BillingInvoiceListSchema,
} from './invoice.schema.js'
export type {
  BillingQuote,
  BillingQuoteCreateParams,
  BillingQuoteLineCreateParams,
  BillingQuoteList,
  BillingQuoteListParams,
} from './quote.js'
export { BillingQuoteListSchema, BillingQuoteSchema } from './quote.schema.js'
export type {
  BillingPaymentMode,
  BillingPaymentModeCreateParams,
  BillingPaymentModeDeleted,
  BillingPaymentModeList,
  BillingPaymentModeUpdateParams,
} from './payment-mode.js'
export {
  BillingPaymentModeSchema,
  BillingPaymentModeListSchema,
  DeletedBillingPaymentModeSchema,
} from './payment-mode.schema.js'
export type { BillingBankAccount, BillingBankAccountList } from './bank-account.js'
export {
  BillingBankAccountSchema,
  BillingBankAccountListSchema,
} from './bank-account.schema.js'
export type {
  BillingPaymentAllocationCreateParams,
  BillingPaymentCreateParams,
  BillingPaymentUpdateParams,
  BillingPaymentApplyParams,
  BillingPaymentCreated,
  BillingPaymentDeleted,
  BillingPayment,
  BillingPaymentList,
} from './payment.js'
export {
  BillingPaymentCreatedSchema,
  BillingPaymentDeletedSchema,
  BillingPaymentSchema,
  BillingPaymentListSchema,
} from './payment.schema.js'
export type {
  BillingRefundCreateParams,
  BillingRefund,
  BillingRefundCreated,
  BillingRefundList,
} from './refund.js'
export {
  BillingRefundSchema,
  BillingRefundCreatedSchema,
  BillingRefundListSchema,
} from './refund.schema.js'
export type {
  BillingReportGroupBy,
  BillingReportRangeParams,
  BillingCashSummaryParams,
  BillingReceivablesAgingParams,
  BillingItemSalesParams,
  BillingItemSalesSummaryParams,
  BillingCustomerSalesParams,
  BillingSubscriptionSummaryParams,
  BillingSalesSummary,
  BillingCashSummary,
  BillingReceivablesAging,
  BillingItemSales,
  BillingItemSalesSummary,
  BillingCustomerSales,
  BillingSubscriptionSummary,
  BillingReportPreferences,
  BillingReportPreferencesUpdateParams,
} from './reporting.js'
export {
  BillingSalesSummarySchema,
  BillingCashSummarySchema,
  BillingReceivablesAgingSchema,
  BillingItemSalesSchema,
  BillingItemSalesSummarySchema,
  BillingCustomerSalesSchema,
  BillingSubscriptionSummarySchema,
  BillingReportPreferencesSchema,
} from './reporting.schema.js'
export type {
  ReportPinShape,
  ReportPinCreateParams,
  ReportPinDeleteParams,
  ReportPinList,
  ReportPinDeleted,
  SavedReportShape,
  SavedReportCreateParams,
  SavedReportUpdateParams,
  SavedReportList,
  SavedReportDeleted,
} from '@876/projects/shared/billing/types/report-runtime.schema'
