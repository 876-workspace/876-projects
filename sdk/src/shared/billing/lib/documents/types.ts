import type { DocumentDetailFieldKey } from '../../../core/lib/document-templates/index.js'

export interface TemplatedDocumentAddress {
  line1: string | null
  line2: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  country: string | null
}

export interface TemplatedDocumentSeller {
  name: string
  logoUrl?: string | null
  email?: string | null
  phone?: string | null
  website?: string | null
  taxId?: string | null
  address?: TemplatedDocumentAddress | null
}

export interface TemplatedDocumentRecipient {
  name: string
  email?: string | null
  phone?: string | null
  billingAddress?: TemplatedDocumentAddress | null
  shippingAddress?: TemplatedDocumentAddress | null
}

export interface TemplatedDocumentCustomField {
  key: string
  label: string
  value: string
}

export interface TemplatedDocumentCustomColumn {
  key: string
  label: string
}

export type TemplatedDocumentLineSource = 'time'

export interface TemplatedDocumentLine {
  id: string
  name: string
  description?: string | null
  /** Stock-keeping code, shown only through the item format. */
  sku?: string | null
  /** Display string, never a number. */
  quantity: string
  unit?: string | null
  /** Display strings, never numbers. */
  rate: string
  discount?: string | null
  tax?: string | null
  /** Tax rate display string (for example `15%`), never a number. */
  taxRate?: string | null
  amount: string
  /** Time-billed lines carry `time`; every other line leaves this unset. */
  source?: TemplatedDocumentLineSource | null
  /** Hours billed on a time line, as a display string (`6.5`). */
  hours?: string | null
  /** Item custom-field display strings keyed by field key. */
  customFields?: Record<string, string>
}

export interface TemplatedDocumentTotals {
  subtotal?: string | null
  /** Magnitudes only: the renderer prefixes the minus sign. */
  discount?: string | null
  shipping?: string | null
  adjustment?: string | null
  tax?: string | null
  /** Subtotal after discounts and charges, before tax. Shown with tax. */
  taxableAmount?: string | null
  total?: string | null
  /** Magnitudes only: shown when the template enables payment details. */
  amountPaid?: string | null
  amountCredited?: string | null
  /** Magnitudes only: shown whenever non-zero. */
  refunds?: string | null
  writeOff?: string | null
  retention?: string | null
  balanceDue?: string | null
  /** Rendered verbatim, never currency-stripped. */
  amountInWords?: string | null
}

export interface TemplatedDocumentTaxRow {
  label: string
  rate?: string | null
  amount: string
}

export interface TemplatedDocumentBankDetail {
  label: string
  value: string
}

export type DocumentStatusTone =
  'paid' | 'partial' | 'overdue' | 'void' | 'draft'

export interface TemplatedDocumentStatus {
  label: string
  tone: DocumentStatusTone
}

export interface TemplatedDocumentData {
  /** Overlay only: drives the optional status stamp; billing state stays in `totals`. */
  status?: TemplatedDocumentStatus | null
  seller: TemplatedDocumentSeller
  recipient: TemplatedDocumentRecipient
  details: Partial<Record<DocumentDetailFieldKey, string | null>>
  /** Document-level custom-field display strings, in definition order. */
  detailsCustomFields?: TemplatedDocumentCustomField[]
  /** Item custom-field columns, in definition order. */
  customColumns?: TemplatedDocumentCustomColumn[]
  lines: TemplatedDocumentLine[]
  totals: TemplatedDocumentTotals
  taxSummary: TemplatedDocumentTaxRow[]
  notes?: string | null
  terms?: string | null
  /**
   * Checkout URL for the online payment link. The template decides whether
   * it is shown; populating it is the billing presentation's job.
   */
  paymentUrl?: string | null
  paymentOptions: string[]
  bankDetails: TemplatedDocumentBankDetail[]
  qrCodeUrl?: string | null
  statement?: {
    kind?: 'ledger' | 'unpaid'
    period: string
    openingBalance: string
    entries: Array<{
      date: string
      type: string
      number: string
      details: string
      amount: string
      payment: string
      balance: string
    }>
    closingBalance: string
    aging?: Array<{ label: string; amount: string }>
  }
}
