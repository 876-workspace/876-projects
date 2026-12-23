import type { List, MinorAmount } from './common.js'
import type { DocumentDiscount, DocumentLineCreateParams } from './invoice.js'
import type { ExchangeSnapshot } from './exchange-snapshot.js'
import type { TaxBehavior } from './enums.js'
import type { CustomFieldValues } from './custom-field.js'

export type SalesReceiptStatus = 'PAID' | 'VOID'
export type SalesReceiptRefundStatus =
  'NONE' | 'PARTIALLY_REFUNDED' | 'REFUNDED'

export interface SalesReceiptLineCreateParams extends DocumentLineCreateParams {
  /** Variant selected for this line when the Item is variant-mode. */
  variantId?: string | null
}

export interface SalesReceiptCreateParams {
  customFields?: Record<string, unknown>
  /** Manual receipt number, when manual numbering is on. */
  number?: string | null
  quoteId?: string | null
  customerId?: string | null
  salespersonId?: string | null
  /** ID of the CRM deal the document belongs to, or null to unlink. */
  opportunityId?: string | null
  priceListId?: string | null
  /** Stock location the document sells from; null uses the default. */
  locationId?: string | null
  /** Promotion codes to apply, ignoring case. */
  promotionCodes?: string[]
  /** Apply automatic promotions. */
  applyPromotions?: boolean
  currency?: string
  receiptAt?: number
  referenceNumber?: string | null
  taxBehavior?: TaxBehavior
  discountAmount?: MinorAmount
  notes?: string | null
  terms?: string | null
  lines?: SalesReceiptLineCreateParams[]
  /** Omit or pass null to use the default payment mode. */
  paymentModeId?: string | null
  depositAccountId: string
  paymentDate?: number
  paymentReferenceNumber?: string | null
  bankCharges?: MinorAmount
}

export interface SalesReceiptQuoteConversionParams {
  customFields?: Record<string, unknown>
  salespersonId?: string | null
  /** ID of the CRM deal the document belongs to, or null to unlink. */
  opportunityId?: string | null
  receiptAt?: number
  referenceNumber?: string | null
  taxBehavior?: TaxBehavior
  notes?: string | null
  terms?: string | null
  /** Omit or pass null to use the default payment mode. */
  paymentModeId?: string | null
  depositAccountId: string
  paymentDate?: number
  paymentReferenceNumber?: string | null
  bankCharges?: MinorAmount
}

/** The only change an issued receipt takes: the deal it belongs to. */
export interface SalesReceiptUpdateParams {
  /** ID of the CRM deal, or null to unlink. */
  opportunityId?: string | null
}

export interface SalesReceiptReturnLineParams {
  salesReceiptLineId: string
  /** Decimal string with up to four decimals. */
  quantity: string
  /** Return one component of a bundle line alone; `quantity` then counts it. */
  component?: { itemId: string; variantId?: string | null }
}

export interface SalesReceiptRefundParams {
  amount: MinorAmount
  reason?: string | null
  notes?: string | null
  refundedAt?: number
  paymentModeId?: string | null
  depositAccountId?: string | null
  returnLines?: SalesReceiptReturnLineParams[]
}

export interface SalesReceiptVoidParams {
  reason?: string | null
}

export interface SalesReceiptListParams {
  status?: SalesReceiptStatus
  customerId?: string
}

export type SalesReceipt = ExchangeSnapshot & {
  /** What promotions took off the lines; on single-receipt retrieval. */
  discounts?: DocumentDiscount[]
  /** ID of the CRM deal the document belongs to, or null. */
  opportunityId?: string | null
  /** Stock location the document sells from; null uses the default. */
  locationId?: string | null
  /** Sales channel the sale came from, or null. */
  sourceChannelId?: string | null
  customFields: CustomFieldValues
  object: 'sales_receipt'
  id: string
  number: string
  status: SalesReceiptStatus
  refundStatus: SalesReceiptRefundStatus
  currency: string
  totalAmount: string
  creditedAmount: string
  refundedAmount: string
  refundableAmount: string
  receiptAt: number
} & Record<string, unknown>

export type SalesReceiptList = List<SalesReceipt>
