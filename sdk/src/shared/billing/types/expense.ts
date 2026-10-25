import type { CustomFieldValues } from './custom-field.js'

/**
 * Expenses.
 *
 * Expenses are the costs a workspace pays — vendor bills entered by hand,
 * imported, or captured from bank feeds and receipts. The Billing API serves
 * full CRUD at `/api/v1/expenses`, attachment management beneath each expense,
 * and the unbilled-lines picker at
 * `/api/v1/customers/:customerId/unbilled-expenses`.
 *
 * Money on the wire is a decimal string of integer minor units (never a JSON
 * number); rates and quantities that may carry decimals are strings too. This
 * mirrors the server contract exactly as shipped: input bodies accept a string
 * of digits (or, for amounts and quantities only, a safe integer / number),
 * and every serialized resource emits strings.
 */

import type { List, MinorAmount } from './common.js'

/**
 * The accounting lifecycle status of an expense.
 */
export type ExpenseAccountingStatus = 'DRAFT' | 'POSTED' | 'VOID'

/**
 * The customer-billing lifecycle status of an expense.
 */
export type ExpenseBillingStatus =
  'NOT_BILLABLE' | 'UNBILLED' | 'PARTIALLY_INVOICED' | 'INVOICED' | 'RECOVERED'

/**
 * Where an expense originated.
 */
export type ExpenseSource =
  | 'MANUAL'
  | 'IMPORT'
  | 'API'
  | 'BANK_FEED'
  | 'RECEIPT'
  | 'RECURRING'
  | 'MILEAGE'
  | 'EXPENSE_CLAIM'
  | 'CARD_FEED'
  | 'INTEGRATION'

/**
 * How a billable line marks its cost up for the customer.
 */
export type ExpenseMarkupType = 'PERCENTAGE' | 'FIXED'

/**
 * The kind of file attached to an expense.
 */
export type ExpenseAttachmentType =
  'RECEIPT' | 'INVOICE' | 'CONTRACT' | 'SUPPORTING_DOCUMENT' | 'OTHER'

/**
 * A single cost line on an expense.
 *
 * Mirrors the server's `expenseLineSchema`. Note the line-level
 * `billingStatus` is an open string on the wire (the server does not
 * constrain it to the header enum); the type mirrors that exactly rather
 * than narrowing to a shape the server does not send.
 */
export interface ExpenseLine {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense-line'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * The chart account this line posts to.
   */
  chartAccountId: string

  /**
   * The catalog item, if the line references one. Null otherwise.
   */
  itemId: string | null

  /**
   * Free-text description of the line. Null when none was given.
   */
  description: string | null

  /**
   * Quantity as a decimal string. Null when the line is amount-based.
   */
  quantity: string | null

  /**
   * Unit amount in minor units, as a decimal string.
   */
  unitAmount: string

  /**
   * Line subtotal in minor units, as a decimal string.
   */
  subtotalAmount: string

  /**
   * The tax rate applied, if any. Null otherwise.
   */
  taxRateId: string | null

  /**
   * The tax rate value as a decimal string. Null when no tax applies.
   */
  taxRate: string | null

  /**
   * The display name of the applied tax. Null when none applies.
   */
  taxName: string | null

  /**
   * Tax amount in minor units, as a decimal string.
   */
  taxAmount: string

  /**
   * Whether the line total includes its tax.
   */
  taxInclusive: boolean

  /**
   * Recoverable portion of the tax in minor units, as a decimal string.
   */
  recoverableTaxAmount: string

  /**
   * Line total in minor units, as a decimal string.
   */
  totalAmount: string

  /**
   * The customer this line is billable to. Null for internal costs.
   */
  customerId: string | null

  /**
   * The project this line belongs to. Null when none was given.
   */
  projectId: string | null

  /**
   * Whether the line can be attached to a customer invoice.
   */
  billable: boolean

  /**
   * How the line marks its cost up. Null when no markup applies.
   */
  markupType: ExpenseMarkupType | null

  /**
   * The markup value as a decimal string. Null when no markup applies.
   */
  markupValue: string | null

  /**
   * The line's customer-billing status. An open string on the wire.
   */
  billingStatus: string

  /**
   * The invoice this line was attached to. Null while unbilled.
   */
  invoiceId: string | null

  /**
   * The invoice line generated from this line. Null while unbilled.
   */
  invoiceLineId: string | null

  /**
   * Time the line was attached to an invoice. Null while unbilled.
   */
  invoicedAt: number | null

  /**
   * Zero-based position of the line on its expense.
   */
  position: number

  /**
   * Time at which the object was created. Measured in seconds since the Unix epoch.
   */
  createdAt: number

  /**
   * Time at which the object was last updated. Measured in seconds since the Unix epoch.
   */
  updatedAt: number
}

/**
 * A file attached to an expense.
 */
export interface ExpenseAttachment {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense-attachment'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * The stored file reference.
   */
  fileId: string

  /**
   * The kind of file attached.
   */
  type: ExpenseAttachmentType

  /**
   * Zero-based position of the attachment on its expense.
   */
  position: number

  /**
   * The member who attached the file. Null when unknown.
   */
  createdBy: string | null

  /**
   * Time at which the object was created. Measured in seconds since the Unix epoch.
   */
  createdAt: number
}

/**
 * This object represents an expense in a finance workspace.
 *
 * Mirrors the server's `expenseSchema`.
 */
export interface Expense {
  customFields: CustomFieldValues
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * Human-readable expense number.
   */
  number: string

  /**
   * The business date of the expense. Measured in seconds since the Unix epoch.
   */
  expenseDate: number

  /**
   * The vendor paid. Null for non-vendor costs.
   */
  vendorId: string | null

  /**
   * The vendor's display name. Null on list reads and when no vendor applies.
   */
  vendorName: string | null

  /**
   * The employee who incurred the cost. Null when none applies.
   */
  employeeId: string | null

  /**
   * The chart account the expense was paid from.
   */
  paymentChartAccountId: string

  /**
   * Three-letter ISO currency code of the expense.
   */
  currency: string

  /**
   * Exchange rate to the base currency, as a decimal string.
   */
  exchangeRate: string

  /**
   * Expense subtotal in minor units, as a decimal string.
   */
  subtotalAmount: string

  /**
   * Expense tax in minor units, as a decimal string.
   */
  taxAmount: string

  /**
   * Expense total in minor units, as a decimal string.
   */
  totalAmount: string

  /**
   * Total converted to the base currency in minor units, as a decimal string.
   */
  baseCurrencyTotal: string

  /**
   * Three-letter ISO currency code of the workspace base currency.
   */
  baseCurrency: string

  /**
   * The customer this expense is billable to. Null for internal costs.
   */
  customerId: string | null

  /**
   * The project this expense belongs to. Null when none was given.
   */
  projectId: string | null

  /**
   * Whether any line on the expense is billable.
   */
  billable: boolean

  /**
   * The expense's customer-billing status, derived from its lines.
   */
  billingStatus: ExpenseBillingStatus

  /**
   * External reference number. Null when none was given.
   */
  referenceNumber: string | null

  /**
   * Free-text description. Null when none was given.
   */
  description: string | null

  /**
   * Where the expense originated.
   */
  source: ExpenseSource

  /**
   * The expense's accounting lifecycle status.
   */
  accountingStatus: ExpenseAccountingStatus

  /**
   * The journal entry this expense posted. Null while a draft.
   */
  journalEntryId: string | null

  /**
   * Time the expense was posted. Null while a draft.
   */
  postedAt: number | null

  /**
   * The member who posted the expense. Null while a draft.
   */
  postedBy: string | null

  /**
   * Time the expense was voided. Null unless void.
   */
  voidedAt: number | null

  /**
   * The member who voided the expense. Null unless void.
   */
  voidedBy: string | null

  /**
   * The reason given for voiding. Null unless void.
   */
  voidReason: string | null

  /**
   * Whether attachments travel with the customer invoice.
   */
  includeAttachmentOnInvoice: boolean

  /**
   * Arbitrary metadata attached to the expense. Null when none was given.
   */
  metadata: unknown

  /**
   * The member who created the expense. Null when unknown.
   */
  createdBy: string | null

  /**
   * Time at which the object was created. Measured in seconds since the Unix epoch.
   */
  createdAt: number

  /**
   * Time at which the object was last updated. Measured in seconds since the Unix epoch.
   */
  updatedAt: number

  /**
   * The cost lines on the expense.
   */
  lines: ExpenseLine[]

  /**
   * The files attached to the expense.
   */
  attachments: ExpenseAttachment[]
}

/**
 * A deleted expense tombstone.
 */
export interface ExpenseDeleted {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * Always true for a deleted object.
   */
  deleted: true
}

/**
 * A deleted expense-attachment tombstone.
 */
export interface ExpenseAttachmentDeleted {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense-attachment'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * Always true for a deleted object.
   */
  deleted: true
}

/**
 * A billable line awaiting invoicing, with its parent expense context.
 *
 * Mirrors the server's `unbilledExpenseLineSchema`.
 */
export interface UnbilledExpenseLine {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'expense-line'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * The expense this line belongs to.
   */
  expenseId: string

  /**
   * Human-readable number of the parent expense.
   */
  expenseNumber: string

  /**
   * The business date of the parent expense.
   */
  expenseDate: number

  /**
   * The vendor's display name. Null when none applies.
   */
  vendorName: string | null

  /**
   * Three-letter ISO currency code of the parent expense.
   */
  currency: string

  /**
   * The chart account this line posts to.
   */
  chartAccountId: string

  /**
   * Free-text description of the line. Null when none was given.
   */
  description: string | null

  /**
   * Quantity as a decimal string. Null when the line is amount-based.
   */
  quantity: string | null

  /**
   * Unit amount in minor units, as a decimal string.
   */
  unitAmount: string

  /**
   * Line subtotal in minor units, as a decimal string.
   */
  subtotalAmount: string

  /**
   * Tax amount in minor units, as a decimal string.
   */
  taxAmount: string

  /**
   * Line total in minor units, as a decimal string.
   */
  totalAmount: string

  /**
   * Customer-facing billable amount (subtotal plus markup) in minor units,
   * as a decimal string.
   */
  billableAmount: string

  /**
   * Whether the line can be attached to a customer invoice.
   */
  billable: boolean

  /**
   * The line's customer-billing status. An open string on the wire.
   */
  billingStatus: string

  /**
   * Zero-based position of the line on its expense.
   */
  position: number
}

/**
 * A page of expenses.
 */
export type ExpenseList = List<Expense>

/**
 * A page of unbilled expense lines.
 */
export type UnbilledExpenseLineList = List<UnbilledExpenseLine>

/**
 * Parameters for listing expenses in the active Billing workspace.
 *
 * Mirrors the server's `expenseListQuerySchema` for `GET /api/v1/expenses`.
 */
export interface ExpenseListParams {
  /**
   * Filter by accounting lifecycle status.
   */
  accountingStatus?: ExpenseAccountingStatus

  /**
   * Filter by customer-billing status.
   */
  billingStatus?: ExpenseBillingStatus

  /**
   * Filter to one vendor's expenses.
   */
  vendorId?: string

  /**
   * Filter to one customer's billable expenses.
   */
  customerId?: string

  /**
   * Filter to one project's expenses.
   */
  projectId?: string

  /**
   * Filter to lines posting to one chart account.
   */
  accountId?: string

  /**
   * Filter to expenses paid from one chart account.
   */
  paymentAccountId?: string

  /**
   * Filter by expense origin.
   */
  source?: ExpenseSource

  /**
   * Filter by three-letter ISO currency code.
   */
  currency?: string

  /**
   * Filter to billable or non-billable expenses.
   */
  billable?: boolean

  /**
   * Filter to expenses with or without a receipt attachment.
   */
  hasReceipt?: boolean

  /**
   * Only expenses on or after this Unix-seconds business date.
   */
  dateFrom?: number

  /**
   * Only expenses on or before this Unix-seconds business date.
   */
  dateTo?: number

  /**
   * Cursor for forward pagination (an expense ID).
   */
  startingAfter?: string

  /**
   * Cursor for backward pagination (an expense ID).
   */
  endingBefore?: string

  /**
   * Page size, 1–100. Defaults to 50 server-side.
   */
  limit?: number
}

/**
 * A cost line in an expense create payload.
 *
 * Money inputs accept a string of digits (canonical) or a safe integer; the
 * server normalizes both to minor-unit `BigInt`.
 */
export interface ExpenseLineCreateParams {
  /**
   * The chart account this line posts to.
   */
  chartAccountId: string

  /**
   * The catalog item, if the line references one.
   */
  itemId?: string | null

  /**
   * Free-text description of the line.
   */
  description?: string | null

  /**
   * Quantity as a decimal string (or number for whole quantities).
   */
  quantity?: number | string | null

  /**
   * Unit amount in minor units.
   */
  unitAmount?: MinorAmount | null

  /**
   * Line subtotal in minor units.
   */
  subtotalAmount?: MinorAmount | null

  /**
   * The tax rate applied, if any.
   */
  taxRateId?: string | null

  /**
   * The tax rate value as a decimal string.
   */
  taxRate?: string | null

  /**
   * The display name of the applied tax.
   */
  taxName?: string | null

  /**
   * Tax amount in minor units.
   */
  taxAmount?: MinorAmount | null

  /**
   * Whether the line total includes its tax.
   */
  taxInclusive?: boolean

  /**
   * Line total in minor units.
   */
  totalAmount?: MinorAmount | null

  /**
   * The customer this line is billable to.
   */
  customerId?: string | null

  /**
   * The project this line belongs to.
   */
  projectId?: string | null

  /**
   * Whether the line can be attached to a customer invoice.
   */
  billable?: boolean

  /**
   * How the line marks its cost up.
   */
  markupType?: ExpenseMarkupType | null

  /**
   * The markup value as a decimal string.
   */
  markupValue?: string | null
}

/**
 * An attachment in an expense create payload.
 */
export interface ExpenseAttachmentCreateParams {
  /**
   * The stored file reference.
   */
  fileId: string

  /**
   * The kind of file attached.
   */
  type?: ExpenseAttachmentType
}

/**
 * Parameters for creating an expense.
 *
 * Mirrors the server's `expenseCreateBodySchema` for `POST /api/v1/expenses`.
 */
export interface ExpenseCreateParams {
  customFields?: Record<string, unknown>
  /**
   * The business date of the expense, in Unix seconds.
   */
  expenseDate: number

  /**
   * The vendor paid. Null for non-vendor costs.
   */
  vendorId?: string | null

  /**
   * The employee who incurred the cost.
   */
  employeeId?: string | null

  /**
   * The chart account the expense was paid from.
   */
  paymentChartAccountId?: string | null

  /**
   * Three-letter ISO currency code of the expense.
   */
  currency: string

  /**
   * Exchange rate to the base currency, as a decimal string.
   */
  exchangeRate?: string

  /**
   * Expense subtotal in minor units.
   */
  subtotalAmount?: MinorAmount | null

  /**
   * Expense tax in minor units.
   */
  taxAmount?: MinorAmount | null

  /**
   * Expense total in minor units.
   */
  totalAmount?: MinorAmount | null

  /**
   * Total converted to the base currency, in minor units.
   */
  baseCurrencyTotal?: MinorAmount | null

  /**
   * Three-letter ISO currency code of the workspace base currency.
   */
  baseCurrency: string

  /**
   * The customer this expense is billable to.
   */
  customerId?: string | null

  /**
   * The project this expense belongs to.
   */
  projectId?: string | null

  /**
   * Whether any line on the expense is billable.
   */
  billable?: boolean

  /**
   * External reference number.
   */
  referenceNumber?: string | null

  /**
   * Free-text description.
   */
  description?: string | null

  /**
   * Where the expense originated. Defaults server-side.
   */
  source?: ExpenseSource

  /**
   * Whether attachments travel with the customer invoice.
   */
  includeAttachmentOnInvoice?: boolean

  /**
   * Arbitrary metadata attached to the expense.
   */
  metadata?: unknown

  /**
   * Cost lines. Omit for a header-only draft.
   */
  lines?: ExpenseLineCreateParams[]

  /**
   * Files attached at creation time.
   */
  attachments?: ExpenseAttachmentCreateParams[]
}

/**
 * Parameters for updating an expense header.
 *
 * Mirrors the server's `expenseUpdateBodySchema` for
 * `PATCH /api/v1/expenses/:expenseId`. Lines and attachments are managed
 * through their own verbs, never through update.
 */
export interface ExpenseUpdateParams {
  customFields?: Record<string, unknown>
  /**
   * The business date of the expense, in Unix seconds.
   */
  expenseDate?: number

  /**
   * The vendor paid. Null clears it.
   */
  vendorId?: string | null

  /**
   * The employee who incurred the cost. Null clears it.
   */
  employeeId?: string | null

  /**
   * The chart account the expense was paid from. Null clears it.
   */
  paymentChartAccountId?: string | null

  /**
   * Three-letter ISO currency code of the expense.
   */
  currency?: string

  /**
   * Exchange rate to the base currency, as a decimal string.
   */
  exchangeRate?: string

  /**
   * Three-letter ISO currency code of the workspace base currency.
   */
  baseCurrency?: string

  /**
   * The customer this expense is billable to. Null clears it.
   */
  customerId?: string | null

  /**
   * The project this expense belongs to. Null clears it.
   */
  projectId?: string | null

  /**
   * Whether any line on the expense is billable.
   */
  billable?: boolean

  /**
   * External reference number. Null clears it.
   */
  referenceNumber?: string | null

  /**
   * Free-text description. Null clears it.
   */
  description?: string | null

  /**
   * Where the expense originated.
   */
  source?: ExpenseSource

  /**
   * Whether attachments travel with the customer invoice.
   */
  includeAttachmentOnInvoice?: boolean

  /**
   * Arbitrary metadata attached to the expense. Null clears it.
   */
  metadata?: unknown
}

/**
 * Parameters for duplicating an expense.
 */
export interface ExpenseDuplicateParams {
  /**
   * The business date of the copy, in Unix seconds. Defaults server-side.
   */
  expenseDate?: number
}

/**
 * Parameters for voiding a posted expense.
 */
export interface ExpenseVoidParams {
  /**
   * The reason for voiding. Required.
   */
  reason: string
}
