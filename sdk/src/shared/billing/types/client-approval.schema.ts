import { z } from 'zod'

import { listSchema } from './common.schema.js'

const statusSchema = z.enum(['draft', 'submitted', 'approved', 'rejected'])

export const ClientApprovalItemSchema = z.object({
  object: z.literal('billing-client-approval-item'),
  id: z.string(),
  timeBillingId: z.string(),
  projectId: z.string(),
  taskId: z.string().nullable(),
  workDate: z.number().int(),
  minutes: z.number().int(),
  createdAt: z.number().int(),
})

export const ClientApprovalSchema = z.object({
  object: z.literal('billing-client-approval'),
  id: z.string(),
  customerId: z.string(),
  name: z.string(),
  projectIds: z.array(z.string()),
  dueDate: z.number().int().nullable(),
  description: z.string().nullable(),
  shareNotes: z.boolean(),
  status: statusSchema,
  rejectionReason: z.string().nullable(),
  decidedAt: z.number().int().nullable(),
  decidedByContact: z.string().nullable(),
  items: z.array(ClientApprovalItemSchema),
  timeBillingIds: z.array(z.string()),
  totalMinutes: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const DeletedClientApprovalSchema = z.object({
  object: z.string(),
  id: z.string(),
  deleted: z.literal(true),
})

export const ClientApprovalListSchema = listSchema(ClientApprovalSchema)
