import { z } from 'zod'
import { listSchema } from './common.schema.js'

const statusSchema = z.enum(['active', 'completed', 'cancelled'])
const basisSchema = z.enum(['non-billable', 'fixed', 'hourly', 'daily'])
const rateSourceSchema = z.enum(['project', 'task', 'staff'])
const rateKindSchema = z.enum(['bill', 'cost'])
const rateUnitSchema = z.enum(['hour', 'day'])
const timeStatusSchema = z.enum(['unbilled', 'partially-billed', 'billed', 'written-off'])
const approvalSchema = z.enum(['not-required', 'pending', 'approved', 'rejected'])

export const BillingProjectSchema = z.object({
  object: z.literal('billing-project'),
  id: z.string(),
  customerId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: statusSchema,
  billingBasis: basisSchema,
  rateSource: rateSourceSchema.nullable(),
  currency: z.string(),
  fixedFeeMinor: z.string().nullable(),
  hoursPerDayMinutes: z.number().int(),
  projectsProjectId: z.string().nullable(),
  requiresCustomerApproval: z.boolean(),
  budgetMinutes: z.number().int().nullable(),
  budgetAmountMinor: z.string().nullable(),
  startDate: z.number().int().nullable(),
  endDate: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const BillingProjectTaskSchema = z.object({
  object: z.literal('billing-project-task'),
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  estimatedMinutes: z.number().int().nullable(),
  active: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const BillingProjectMemberSchema = z.object({
  object: z.literal('billing-project-member'),
  id: z.string(),
  projectId: z.string(),
  userId: z.string(),
  role: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const BillingProjectRateSchema = z.object({
  object: z.literal('billing-project-rate'),
  id: z.string(),
  projectId: z.string(),
  kind: rateKindSchema,
  unit: rateUnitSchema,
  taskId: z.string().nullable(),
  memberUserId: z.string().nullable(),
  amountMinor: z.string(),
  effectiveFrom: z.number().int(),
  effectiveTo: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const BillingTimeBillingSchema = z.object({
  object: z.literal('billing-time-billing'),
  id: z.string(),
  timeEntryId: z.string(),
  projectId: z.string(),
  taskId: z.string().nullable(),
  workerId: z.string(),
  workDate: z.number().int(),
  minutes: z.number().int(),
  billable: z.boolean(),
  status: timeStatusSchema,
  customerApprovalStatus: approvalSchema,
  allocatedMinutes: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const BillingTimeUnbilledSummarySchema = z.object({
  object: z.literal('billing-time-unbilled-summary'),
  projectId: z.string(),
  customerId: z.string(),
  currency: z.string(),
  unbilledMinutes: z.number().int(),
  unbilledHours: z.number(),
  unbilledAmountMinor: z.string(),
  unpricedCount: z.number().int(),
})

export const BillingProjectProfitabilitySchema = z.object({
  object: z.literal('billing-project-profitability'),
  projectId: z.string(),
  currency: z.string(),
  revenueMinor: z.string(),
  labourCostMinor: z.string(),
  unbilledWipMinor: z.string(),
  grossProfitMinor: z.string(),
})

export const InvoiceFromTimeResultSchema = z.object({
  object: z.literal('invoice'),
  id: z.string(),
  replayed: z.boolean(),
})

export const BillingTimeWriteOffResultSchema = z.object({
  object: z.literal('billing-time-write-off'),
  count: z.number().int(),
})

export const DeletedBillingProjectResourceSchema = z.object({
  object: z.string(),
  id: z.string(),
  deleted: z.literal(true),
})

export const BillingProjectListSchema = listSchema(BillingProjectSchema)
export const BillingProjectTaskListSchema = listSchema(BillingProjectTaskSchema)
export const BillingProjectMemberListSchema = listSchema(BillingProjectMemberSchema)
export const BillingProjectRateListSchema = listSchema(BillingProjectRateSchema)
export const BillingTimeBillingListSchema = listSchema(BillingTimeBillingSchema)
export const BillingTimeUnbilledSummaryListSchema = listSchema(BillingTimeUnbilledSummarySchema)
