/** Projects-owned invoices boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const invoicesCreateParamsLinesItemProjectionSchema = z.object({
  itemId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  priceId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  description: z.union([z.undefined(), z.null(), z.string()]).optional(),
  quantity: z.union([z.undefined(), z.number()]).optional(),
  unitAmount: z
    .union([z.undefined(), z.null(), z.string(), z.number()])
    .optional(),
  taxAmount: z.union([z.undefined(), z.string(), z.number()]).optional(),
  discountAmount: z.union([z.undefined(), z.string(), z.number()]).optional(),
})

export const invoicesCreateParamsProjectionSchema = z.object({
  customerId: z.string(),
  subscriptionId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  salespersonId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  priceListId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  currency: z.union([z.undefined(), z.string()]).optional(),
  issueAt: z.union([z.undefined(), z.number()]).optional(),
  dueAt: z.union([z.undefined(), z.number()]).optional(),
  orderNumber: z.union([z.undefined(), z.null(), z.string()]).optional(),
  referenceNumber: z.union([z.undefined(), z.null(), z.string()]).optional(),
  subject: z.union([z.undefined(), z.null(), z.string()]).optional(),
  taxBehavior: z
    .union([z.undefined(), z.literal('EXCLUSIVE'), z.literal('INCLUSIVE')])
    .optional(),
  discountAmount: z.union([z.undefined(), z.string(), z.number()]).optional(),
  shippingAmount: z.union([z.undefined(), z.string(), z.number()]).optional(),
  adjustmentAmount: z.union([z.undefined(), z.string(), z.number()]).optional(),
  notes: z.union([z.undefined(), z.null(), z.string()]).optional(),
  terms: z.union([z.undefined(), z.null(), z.string()]).optional(),
  lines: z.array(invoicesCreateParamsLinesItemProjectionSchema),
  sourceExternalReference: z
    .union([z.undefined(), z.null(), z.string()])
    .optional(),
})

export const invoicesCreateOptionsProjectionSchema = z.object({
  idempotencyKey: z.string(),
})

export const invoicesCreateDataSource1ProjectionSchema = z.object({
  appId: z.string(),
  externalReference: z.union([z.null(), z.string()]),
})

export const invoicesCreateDataCustomer1ProjectionSchema = z.object({
  object: z.literal('customer'),
  id: z.string(),
  name: z.string(),
})

export const invoicesCreateDataLines1ItemProjectionSchema = z.object({
  object: z.literal('invoice_line'),
  id: z.string(),
  itemId: z.union([z.null(), z.string()]),
  priceId: z.union([z.null(), z.string()]),
  description: z.string(),
  unit: z.union([z.null(), z.string()]),
  position: z.number(),
  quantity: z.string(),
  unitAmount: z.string(),
  taxAmount: z.string(),
  discountAmount: z.string(),
  totalAmount: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const invoicesCreateDataDiscounts1ItemProjectionSchema = z.object({
  object: z.literal('document_discount'),
  id: z.string(),
  lineId: z.string(),
  promotionId: z.string(),
  couponId: z.string(),
  name: z.string(),
  code: z.union([z.null(), z.string()]),
  amount: z.string(),
})

export const invoicesCreateDataProjectionSchema = z.object({
  object: z.literal('invoice'),
  id: z.string(),
  source: z.union([z.null(), invoicesCreateDataSource1ProjectionSchema]),
  customerId: z.string(),
  quoteId: z.union([z.null(), z.string()]),
  subscriptionId: z.union([z.null(), z.string()]),
  number: z.string(),
  status: z.union([
    z.literal('DRAFT'),
    z.literal('PENDING_APPROVAL'),
    z.literal('OPEN'),
    z.literal('SENT'),
    z.literal('PARTIALLY_PAID'),
    z.literal('OVERDUE'),
    z.literal('PAID'),
    z.literal('UNCOLLECTIBLE'),
    z.literal('VOID'),
  ]),
  billingReason: z.string(),
  currency: z.string(),
  orderNumber: z.union([z.null(), z.string()]),
  referenceNumber: z.union([z.null(), z.string()]),
  subject: z.union([z.null(), z.string()]),
  taxBehavior: z.union([z.literal('EXCLUSIVE'), z.literal('INCLUSIVE')]),
  issueAt: z.union([z.null(), z.number()]),
  dueAt: z.union([z.null(), z.number()]),
  sentAt: z.union([z.null(), z.number()]),
  paidAt: z.union([z.null(), z.number()]),
  voidedAt: z.union([z.null(), z.number()]),
  subtotalAmount: z.string(),
  taxAmount: z.string(),
  discountAmount: z.string(),
  shippingAmount: z.string(),
  adjustmentAmount: z.string(),
  totalAmount: z.string(),
  amountDue: z.string(),
  amountPaid: z.string(),
  amountCredited: z.string(),
  amountWrittenOff: z.string(),
  notes: z.union([z.null(), z.string()]),
  terms: z.union([z.null(), z.string()]),
  metadata: z.unknown(),
  billingProjectId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  opportunityId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  locationId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  exchangeRate: z.union([z.undefined(), z.null(), z.string()]).optional(),
  baseCurrency: z.union([z.undefined(), z.null(), z.string()]).optional(),
  baseCurrencyTotal: z.union([z.undefined(), z.null(), z.string()]).optional(),
  discounts: z
    .union([
      z.undefined(),
      z.array(invoicesCreateDataDiscounts1ItemProjectionSchema),
    ])
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
  customer: z
    .union([z.undefined(), invoicesCreateDataCustomer1ProjectionSchema])
    .optional(),
  lines: z
    .union([
      z.undefined(),
      z.array(invoicesCreateDataLines1ItemProjectionSchema),
    ])
    .optional(),
})

export const invoicesCreateArgsSchema = z.tuple([
  z.string(),
  invoicesCreateParamsProjectionSchema,
  invoicesCreateOptionsProjectionSchema,
])

export const invoicesCreateDataSchema = invoicesCreateDataProjectionSchema

export const invoicesRetrieveArgsSchema = z.tuple([z.string(), z.string()])

export const invoicesRetrieveDataSchema = invoicesCreateDataProjectionSchema

export type InvoicesOperations = {
  invoices: {
    create: (
      ...args: z.output<typeof invoicesCreateArgsSchema>
    ) => Promise<Result<z.output<typeof invoicesCreateDataSchema>>>
    retrieve: (
      ...args: z.output<typeof invoicesRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof invoicesRetrieveDataSchema>>>
  }
}
