import { z } from 'zod'
import { customFieldValueSchema } from './custom-field.schema.js'

import type { List } from './common.js'
import { deletedResourceSchema, listSchema } from './common.schema.js'
import type {
  Expense,
  ExpenseAttachmentDeleted,
  ExpenseDeleted,
  UnbilledExpenseLine,
} from './expense.js'

const expenseAccountingStatusSchema = z.enum(['DRAFT', 'POSTED', 'VOID'])
const expenseBillingStatusSchema = z.enum([
  'NOT_BILLABLE',
  'UNBILLED',
  'PARTIALLY_INVOICED',
  'INVOICED',
  'RECOVERED',
])
const expenseSourceSchema = z.enum([
  'MANUAL',
  'IMPORT',
  'API',
  'BANK_FEED',
  'RECEIPT',
  'RECURRING',
  'MILEAGE',
  'EXPENSE_CLAIM',
  'CARD_FEED',
  'INTEGRATION',
])
const expenseMarkupTypeSchema = z.enum(['PERCENTAGE', 'FIXED'])
const expenseAttachmentTypeSchema = z.enum([
  'RECEIPT',
  'INVOICE',
  'CONTRACT',
  'SUPPORTING_DOCUMENT',
  'OTHER',
])

/** Money on the wire: integer minor units as a decimal string, never a number. */
const moneySchema = z.string()

/** Decimal rates/quantities on the wire: decimal strings, never numbers. */
const decimalWireSchema = z.string()

/** The schema for an expense line. Mirrors the Billing API's `expenseLineSchema`. */
export const ExpenseLineSchema = z.strictObject({
  object: z.literal('expense-line'),
  id: z.string().min(1),
  chartAccountId: z.string().min(1),
  itemId: z.string().nullable(),
  description: z.string().nullable(),
  quantity: decimalWireSchema.nullable(),
  unitAmount: moneySchema,
  subtotalAmount: moneySchema,
  taxRateId: z.string().nullable(),
  taxRate: decimalWireSchema.nullable(),
  taxName: z.string().nullable(),
  taxAmount: moneySchema,
  taxInclusive: z.boolean(),
  recoverableTaxAmount: moneySchema,
  totalAmount: moneySchema,
  customerId: z.string().nullable(),
  projectId: z.string().nullable(),
  billable: z.boolean(),
  markupType: expenseMarkupTypeSchema.nullable(),
  markupValue: decimalWireSchema.nullable(),
  billingStatus: z.string(),
  invoiceId: z.string().nullable(),
  invoiceLineId: z.string().nullable(),
  invoicedAt: z.number().int().nullable(),
  position: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

/** The schema for an expense attachment. Mirrors the Billing API's `expenseAttachmentSchema`. */
export const ExpenseAttachmentSchema = z.strictObject({
  object: z.literal('expense-attachment'),
  id: z.string().min(1),
  fileId: z.string().min(1),
  type: expenseAttachmentTypeSchema,
  position: z.number().int(),
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
})

/** The schema for an expense. Mirrors the Billing API's `expenseSchema`. */
export const ExpenseSchema = z.strictObject({
  customFields: z.record(z.string(), customFieldValueSchema),
  object: z.literal('expense'),
  id: z.string().min(1),
  number: z.string(),
  expenseDate: z.number().int(),
  vendorId: z.string().nullable(),
  vendorName: z.string().nullable(),
  employeeId: z.string().nullable(),
  paymentChartAccountId: z.string().min(1),
  currency: z.string(),
  exchangeRate: decimalWireSchema,
  subtotalAmount: moneySchema,
  taxAmount: moneySchema,
  totalAmount: moneySchema,
  baseCurrencyTotal: moneySchema,
  baseCurrency: z.string(),
  customerId: z.string().nullable(),
  projectId: z.string().nullable(),
  billable: z.boolean(),
  billingStatus: expenseBillingStatusSchema,
  referenceNumber: z.string().nullable(),
  description: z.string().nullable(),
  source: expenseSourceSchema,
  accountingStatus: expenseAccountingStatusSchema,
  journalEntryId: z.string().nullable(),
  postedAt: z.number().int().nullable(),
  postedBy: z.string().nullable(),
  voidedAt: z.number().int().nullable(),
  voidedBy: z.string().nullable(),
  voidReason: z.string().nullable(),
  includeAttachmentOnInvoice: z.boolean(),
  metadata: z.unknown().nullable(),
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  lines: z.array(ExpenseLineSchema),
  attachments: z.array(ExpenseAttachmentSchema),
}) satisfies z.ZodType<Expense>

/** The schema for a deleted expense tombstone. */
export const ExpenseDeletedSchema = deletedResourceSchema(
  'expense'
) satisfies z.ZodType<ExpenseDeleted>

/** The schema for a deleted expense-attachment tombstone. */
export const ExpenseAttachmentDeletedSchema = z.strictObject({
  object: z.literal('expense-attachment'),
  id: z.string().min(1),
  deleted: z.literal(true),
}) satisfies z.ZodType<ExpenseAttachmentDeleted>

/** The schema for an unbilled expense line. Mirrors the Billing API's `unbilledExpenseLineSchema`. */
export const UnbilledExpenseLineSchema = z.strictObject({
  object: z.literal('expense-line'),
  id: z.string().min(1),
  expenseId: z.string().min(1),
  expenseNumber: z.string(),
  expenseDate: z.number().int(),
  vendorName: z.string().nullable(),
  currency: z.string(),
  chartAccountId: z.string().min(1),
  description: z.string().nullable(),
  quantity: decimalWireSchema.nullable(),
  unitAmount: moneySchema,
  subtotalAmount: moneySchema,
  taxAmount: moneySchema,
  totalAmount: moneySchema,
  billableAmount: moneySchema,
  billable: z.boolean(),
  billingStatus: z.string(),
  position: z.number().int(),
}) satisfies z.ZodType<UnbilledExpenseLine>

/** The schema for a list of expenses. */
export const ExpenseListSchema = listSchema(ExpenseSchema) satisfies z.ZodType<
  List<Expense>
>

/** The schema for a list of unbilled expense lines. */
export const UnbilledExpenseLineListSchema = listSchema(
  UnbilledExpenseLineSchema
)
