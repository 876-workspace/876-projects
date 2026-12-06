import { z } from 'zod'
import { accountRefInputSchema } from './accounts.js'

export const AI_PLAN_KINDS = [
  'consumer',
  'coding',
  'bundled',
  'api',
  'credits',
  'organization',
] as const
export const aiPlanKindSchema = z.enum(AI_PLAN_KINDS)
export type AiPlanKind = z.infer<typeof aiPlanKindSchema>

export const AI_PLAN_STATUSES = [
  'draft',
  'active',
  'renamed',
  'retired',
] as const
export const aiPlanStatusSchema = z.enum(AI_PLAN_STATUSES)
export type AiPlanStatus = z.infer<typeof aiPlanStatusSchema>

export const PRICE_PERIODS = ['day', 'week', 'month', 'year'] as const
export const pricePeriodSchema = z.enum(PRICE_PERIODS)
export type PricePeriod = z.infer<typeof pricePeriodSchema>

export const PLAN_BILLINGS = ['monthly', 'annual', 'usage'] as const
export const planBillingSchema = z.enum(PLAN_BILLINGS)
export type PlanBilling = z.infer<typeof planBillingSchema>

export const PLAN_PRICE_BASES = ['plan', 'seat'] as const
export const planPriceBasisSchema = z.enum(PLAN_PRICE_BASES)

/** A non-negative decimal carried as a string so no precision is lost on the wire. */
export const decimalAmountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,14}(\.\d{1,4})?$/, 'Amount must be a non-negative decimal.')

export const currencyCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, 'Currency must be a three-letter uppercase code.')

export const planKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9._-]*$/, 'Plan key must be a lowercase slug.')

export const planPriceSchema = z.strictObject({
  amount: decimalAmountSchema,
  currency: currencyCodeSchema,
  period: pricePeriodSchema,
  billing: planBillingSchema,
  basis: planPriceBasisSchema.default('plan'),
  label: z.string().trim().min(1).max(200).nullable().default(null),
})
export type PlanPrice = z.infer<typeof planPriceSchema>

/** A quota bucket as data. Every name is an open string, never an enum. */
export const planBucketSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  kind: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(40),
  windowMinutes: z.number().int().positive().nullable().default(null),
  scope: z.string().trim().min(1).max(40),
  poolKey: z.string().trim().min(1).max(100).nullable().default(null),
  notes: z.string().trim().max(1000).nullable().default(null),
})
export type PlanBucket = z.infer<typeof planBucketSchema>

const uniqueBucketKeys = (buckets: PlanBucket[]) =>
  new Set(buckets.map((bucket) => bucket.key)).size === buckets.length

export const aiPlanFamilySchema = z.object({
  familyKey: z.string(),
  familyName: z.string().nullable(),
  notes: z.string().nullable(),
})
export type AiPlanFamily = z.infer<typeof aiPlanFamilySchema>

export const aiPlanFamilyInputSchema = z.strictObject({
  familyKey: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(1000).nullable().optional(),
})
export type AiPlanFamilyInput = z.input<typeof aiPlanFamilyInputSchema>

const uniqueFamilyKeys = (families: Array<{ familyKey: string }>) =>
  new Set(families.map((family) => family.familyKey)).size === families.length

export const aiPlanSchema = z.object({
  id: z.string(),
  tenantId: z.string().nullable(),
  shared: z.boolean(),
  providerKey: z.string(),
  modelDeveloperKey: z.string().nullable(),
  key: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  families: z.array(aiPlanFamilySchema),
  kind: aiPlanKindSchema,
  status: aiPlanStatusSchema,
  prices: z.array(planPriceSchema),
  buckets: z.array(planBucketSchema),
  trainsOnInputsByDefault: z.boolean().nullable(),
  optOutAvailable: z.boolean().nullable(),
  zeroRetentionAvailable: z.boolean().nullable(),
  supersedesPlanId: z.string().nullable(),
  effectiveFrom: z.number().int().nullable(),
  effectiveTo: z.number().int().nullable(),
  sourceUrl: z.string().nullable(),
  checkedAt: z.number().int().nullable(),
  notes: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type AiPlan = z.infer<typeof aiPlanSchema>

export const aiPlanListSchema = z.object({ plans: z.array(aiPlanSchema) })
export type AiPlanList = z.infer<typeof aiPlanListSchema>

/**
 * One plan to create or update, matched on provider and key. Omitted fields stay
 * as they are; `null` clears a nullable field. `supersedesKey` names the plan
 * this one replaces: that plan becomes `renamed` and its names become aliases.
 */
export const upsertAiPlanInputSchema = z.strictObject({
  providerKey: z.string().trim().min(1).max(100),
  modelDeveloperKey: z.string().trim().min(1).max(100).nullable().optional(),
  key: planKeySchema.optional(),
  name: z.string().trim().min(1).max(200),
  aliases: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  families: z
    .array(aiPlanFamilyInputSchema)
    .max(50)
    .refine(uniqueFamilyKeys, 'Family keys must be unique within a plan.')
    .optional(),
  kind: aiPlanKindSchema,
  status: aiPlanStatusSchema.optional(),
  prices: z.array(planPriceSchema).max(30).optional(),
  buckets: z
    .array(planBucketSchema)
    .max(60)
    .refine(uniqueBucketKeys, 'Bucket keys must be unique within a plan.')
    .optional(),
  trainsOnInputsByDefault: z.boolean().nullable().optional(),
  optOutAvailable: z.boolean().nullable().optional(),
  zeroRetentionAvailable: z.boolean().nullable().optional(),
  supersedesKey: planKeySchema.optional(),
  effectiveFrom: z.number().int().nullable().optional(),
  effectiveTo: z.number().int().nullable().optional(),
  sourceUrl: z.string().trim().url().max(2000).nullable().optional(),
  checkedAt: z.number().int().nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
})
export type UpsertAiPlanInput = z.input<typeof upsertAiPlanInputSchema>

export const updateAiPlanInputSchema = z
  .strictObject({
    modelDeveloperKey: z.string().trim().min(1).max(100).nullable().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    aliases: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
    families: z
      .array(aiPlanFamilyInputSchema)
      .max(50)
      .refine(uniqueFamilyKeys, 'Family keys must be unique within a plan.')
      .optional(),
    kind: aiPlanKindSchema.optional(),
    status: aiPlanStatusSchema.optional(),
    prices: z.array(planPriceSchema).max(30).optional(),
    buckets: z
      .array(planBucketSchema)
      .max(60)
      .refine(uniqueBucketKeys, 'Bucket keys must be unique within a plan.')
      .optional(),
    trainsOnInputsByDefault: z.boolean().nullable().optional(),
    optOutAvailable: z.boolean().nullable().optional(),
    zeroRetentionAvailable: z.boolean().nullable().optional(),
    effectiveFrom: z.number().int().nullable().optional(),
    effectiveTo: z.number().int().nullable().optional(),
    sourceUrl: z.string().trim().url().max(2000).nullable().optional(),
    checkedAt: z.number().int().nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((entry) => entry !== undefined),
    'Plan update requires at least one field.'
  )
export type UpdateAiPlanInput = z.input<typeof updateAiPlanInputSchema>

export const importAiPlansInputSchema = z.strictObject({
  plans: z.array(upsertAiPlanInputSchema).min(1).max(200),
})
export type ImportAiPlansInput = z.input<typeof importAiPlansInputSchema>

export const AI_PLAN_OUTCOMES = ['created', 'updated', 'unchanged'] as const
export const aiPlanOutcomeSchema = z.enum(AI_PLAN_OUTCOMES)

export const aiPlanResultSchema = z.object({
  outcome: aiPlanOutcomeSchema,
  plan: aiPlanSchema,
})
export type AiPlanResult = z.infer<typeof aiPlanResultSchema>

export const importAiPlansResultSchema = z.object({
  results: z.array(aiPlanResultSchema),
})
export type ImportAiPlansResult = z.infer<typeof importAiPlansResultSchema>

export const listAiPlansQuerySchema = z.strictObject({
  providerKey: z.string().trim().min(1).max(100).optional(),
  kind: aiPlanKindSchema.optional(),
  status: aiPlanStatusSchema.optional(),
  /** Matches a plan's name or any of its aliases, ignoring case. */
  name: z.string().trim().min(1).max(200).optional(),
})
export type ListAiPlansQuery = z.input<typeof listAiPlansQuerySchema>

export const ACCOUNT_SUBSCRIPTION_CHANGE_KINDS = [
  'created',
  'updated',
  'cancelled',
] as const
export const accountSubscriptionChangeKindSchema = z.enum(
  ACCOUNT_SUBSCRIPTION_CHANGE_KINDS
)

export const accountSubscriptionSchema = z.object({
  id: z.string(),
  accountRef: z.string(),
  planId: z.string(),
  priceAmount: decimalAmountSchema,
  currency: currencyCodeSchema,
  period: pricePeriodSchema,
  startedAt: z.number().int(),
  renewsAt: z.number().int().nullable(),
  renew: z.boolean(),
  cancelledAt: z.number().int().nullable(),
  notes: z.string().nullable(),
  revision: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type AccountSubscription = z.infer<typeof accountSubscriptionSchema>

export const accountSubscriptionHistoryEntrySchema = z.object({
  revision: z.number().int(),
  changeKind: accountSubscriptionChangeKindSchema,
  planId: z.string(),
  priceAmount: decimalAmountSchema,
  currency: currencyCodeSchema,
  period: pricePeriodSchema,
  startedAt: z.number().int(),
  renewsAt: z.number().int().nullable(),
  renew: z.boolean(),
  cancelledAt: z.number().int().nullable(),
  notes: z.string().nullable(),
  changedAt: z.number().int(),
})
export type AccountSubscriptionHistoryEntry = z.infer<
  typeof accountSubscriptionHistoryEntrySchema
>

export const accountSubscriptionWithHistorySchema =
  accountSubscriptionSchema.extend({
    history: z.array(accountSubscriptionHistoryEntrySchema),
  })
export type AccountSubscriptionWithHistory = z.infer<
  typeof accountSubscriptionWithHistorySchema
>

export const accountSubscriptionListSchema = z.object({
  subscriptions: z.array(accountSubscriptionSchema),
})
export type AccountSubscriptionList = z.infer<
  typeof accountSubscriptionListSchema
>

export const createAccountSubscriptionInputSchema = z.strictObject({
  accountRef: accountRefInputSchema,
  planId: z.string().trim().min(1).max(200),
  priceAmount: decimalAmountSchema,
  currency: currencyCodeSchema,
  period: pricePeriodSchema,
  startedAt: z.number().int(),
  renewsAt: z.number().int().nullable().optional(),
  renew: z.boolean().default(true),
  notes: z.string().trim().max(2000).nullable().optional(),
})
export type CreateAccountSubscriptionInput = z.input<
  typeof createAccountSubscriptionInputSchema
>

export const updateAccountSubscriptionInputSchema = z
  .strictObject({
    planId: z.string().trim().min(1).max(200).optional(),
    priceAmount: decimalAmountSchema.optional(),
    currency: currencyCodeSchema.optional(),
    period: pricePeriodSchema.optional(),
    renewsAt: z.number().int().nullable().optional(),
    renew: z.boolean().optional(),
    cancelledAt: z.number().int().nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((entry) => entry !== undefined),
    'Subscription update requires at least one field.'
  )
export type UpdateAccountSubscriptionInput = z.input<
  typeof updateAccountSubscriptionInputSchema
>

export const ACCOUNT_SUBSCRIPTION_STATES = ['active', 'cancelled'] as const
export const listAccountSubscriptionsQuerySchema = z.strictObject({
  accountRef: accountRefInputSchema.optional(),
  planId: z.string().trim().min(1).max(200).optional(),
  state: z.enum(ACCOUNT_SUBSCRIPTION_STATES).optional(),
})
export type ListAccountSubscriptionsQuery = z.input<
  typeof listAccountSubscriptionsQuerySchema
>
