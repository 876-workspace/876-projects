/** Projects-owned billing boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const billingCapabilitiesSchema = z.object({
  projections: z.boolean(),
  externalBilling: z.boolean(),
  projectInvoiceDrafts: z.boolean(),
})

export type BillingCapabilities = z.output<typeof billingCapabilitiesSchema>

export const projectsListOptions1ProjectionSchema = z.object({})

export const projectsListDataDataItemProjectionSchema = z.object({
  object: z.literal('billing-project'),
  id: z.string(),
  customerId: z.string(),
  name: z.string(),
  description: z.union([z.null(), z.string()]),
  status: z.union([
    z.literal('active'),
    z.literal('completed'),
    z.literal('cancelled'),
  ]),
  billingBasis: z.union([
    z.literal('fixed'),
    z.literal('non-billable'),
    z.literal('hourly'),
    z.literal('daily'),
  ]),
  rateSource: z.union([
    z.null(),
    z.literal('project'),
    z.literal('task'),
    z.literal('staff'),
  ]),
  currency: z.string(),
  fixedFeeMinor: z.union([z.null(), z.string()]),
  hoursPerDayMinutes: z.number(),
  projectsProjectId: z.union([z.null(), z.string()]),
  requiresCustomerApproval: z.boolean(),
  budgetMinutes: z.union([z.null(), z.number()]),
  budgetAmountMinor: z.union([z.null(), z.string()]),
  startDate: z.union([z.null(), z.number()]),
  endDate: z.union([z.null(), z.number()]),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const projectsListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(projectsListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  total_count: z.union([z.null(), z.number()]),
  url: z.string(),
})

export const projectsListArgsSchema = z.tuple([
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z.union([z.undefined(), projectsListOptions1ProjectionSchema]).optional()
  ),
])

export const projectsListDataSchema = projectsListDataProjectionSchema

export const projectsProfitabilityDataProjectionSchema = z.object({
  object: z.literal('billing-project-profitability'),
  projectId: z.string(),
  currency: z.string(),
  revenueMinor: z.string(),
  labourCostMinor: z.string(),
  unbilledWipMinor: z.string(),
  grossProfitMinor: z.string(),
})

export const projectsProfitabilityArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    z.union([z.undefined(), projectsListOptions1ProjectionSchema]).optional()
  ),
])

export const projectsProfitabilityDataSchema =
  projectsProfitabilityDataProjectionSchema

export type BillingOperations = {
  projects: {
    list: (
      ...args: z.output<typeof projectsListArgsSchema>
    ) => Promise<Result<z.output<typeof projectsListDataSchema>>>
    profitability: (
      ...args: z.output<typeof projectsProfitabilityArgsSchema>
    ) => Promise<Result<z.output<typeof projectsProfitabilityDataSchema>>>
  }
}

export type BillingHostOperations = BillingOperations & {
  capabilities(): Promise<Result<BillingCapabilities>>
}
