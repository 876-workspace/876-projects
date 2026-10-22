import { z } from 'zod'

export const InvoiceSendScheduleSchema = z.object({
  object: z.literal('invoice-send-schedule'),
  id: z.string(),
  tenantId: z.string(),
  invoiceId: z.string(),
  sendAt: z.number().int(),
  timezone: z.string(),
  status: z.string(),
  revision: z.number().int(),
  createdBy: z.string().nullable(),
  cancelledAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
