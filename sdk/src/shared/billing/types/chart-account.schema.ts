import { z } from 'zod'

import type { List } from './common.js'
import { deletedResourceSchema, listSchema } from './common.schema.js'
import type { ChartAccount, ChartAccountDeleted } from './chart-account.js'

const chartAccountClassificationSchema = z.enum([
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'INCOME',
  'EXPENSE',
])
const chartAccountTypeSchema = z.enum([
  'BANK',
  'CASH',
  'ACCOUNTS_RECEIVABLE',
  'OTHER_CURRENT_ASSET',
  'INVENTORY_ASSET',
  'FIXED_ASSET',
  'OTHER_ASSET',
  'ACCOUNTS_PAYABLE',
  'CREDIT_CARD',
  'OTHER_CURRENT_LIABILITY',
  'LONG_TERM_LIABILITY',
  'OTHER_LIABILITY',
  'EQUITY',
  'INCOME',
  'OTHER_INCOME',
  'COST_OF_GOODS_SOLD',
  'EXPENSE',
  'OTHER_EXPENSE',
])
const chartAccountPostingPolicySchema = z.enum([
  'POSTABLE',
  'NON_POSTABLE',
  'LOCKED',
])
const chartAccountStatusSchema = z.enum(['ACTIVE', 'INACTIVE'])

/** The schema for a chart account. Mirrors the Billing API's `chartAccountSchema`. */
export const ChartAccountSchema = z.strictObject({
  object: z.literal('chart-account'),
  id: z.string().min(1),
  tenantId: z.string().min(1),
  code: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  classification: chartAccountClassificationSchema,
  type: chartAccountTypeSchema,
  detailType: z.string().nullable(),
  parentId: z.string().nullable(),
  isContra: z.boolean(),
  systemRole: z.string().nullable(),
  isSystemAccount: z.boolean(),
  isUserCreated: z.boolean(),
  status: chartAccountStatusSchema,
  postingPolicy: chartAccountPostingPolicySchema,
  currency: z.string().nullable(),
  showOnDashboard: z.boolean(),
  exposeToInvoiceExpenses: z.boolean(),
  exposeToExpenseClaims: z.boolean(),
  version: z.number().int(),
  createdBy: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  normalBalance: z.enum(['DEBIT', 'CREDIT']),
  warnings: z.array(z.string()),
}) satisfies z.ZodType<ChartAccount>

/** The schema for a deleted chart-account tombstone. */
export const ChartAccountDeletedSchema = deletedResourceSchema(
  'chart-account'
) satisfies z.ZodType<ChartAccountDeleted>

/** The schema for a list of chart accounts. */
export const ChartAccountListSchema = listSchema(
  ChartAccountSchema
) satisfies z.ZodType<List<ChartAccount>>
