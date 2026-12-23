import { z } from 'zod'
import { customFieldValueSchema } from './custom-field.schema.js'

import { listSchema } from './common.schema.js'
import { exchangeSnapshotFields } from './exchange-snapshot.schema.js'
import { DocumentDiscountSchema } from './invoice.schema.js'
import type { SalesReceipt, SalesReceiptList } from './sales-receipt.js'

export const SalesReceiptSchema = z
  .strictObject({
    customFields: z.record(z.string(), customFieldValueSchema),
    object: z.literal('sales_receipt'),
    id: z.string().min(1),
    number: z.string().min(1),
    status: z.enum(['PAID', 'VOID']),
    refundStatus: z.enum(['NONE', 'PARTIALLY_REFUNDED', 'REFUNDED']),
    currency: z.string().min(1),
    totalAmount: z.string(),
    creditedAmount: z.string(),
    refundedAmount: z.string(),
    refundableAmount: z.string(),
    receiptAt: z.number().int(),
    discounts: z.array(DocumentDiscountSchema).optional(),
    opportunityId: z.string().nullable().optional(),
    locationId: z.string().nullable().optional(),
    sourceChannelId: z.string().nullable().optional(),
    ...exchangeSnapshotFields,
  })
  .passthrough() satisfies z.ZodType<SalesReceipt>

export const SalesReceiptListSchema = listSchema(
  SalesReceiptSchema
) satisfies z.ZodType<SalesReceiptList>
