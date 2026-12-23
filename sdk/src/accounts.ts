import { z } from 'zod'

export const ACCOUNT_VISIBILITIES = ['private', 'organization'] as const
export const accountVisibilitySchema = z.enum(ACCOUNT_VISIBILITIES)
export type AccountVisibility = z.infer<typeof accountVisibilitySchema>

export const ACCOUNT_KINDS = ['subscription', 'api', 'install'] as const
export const accountKindSchema = z.enum(ACCOUNT_KINDS)
export type AccountKind = z.infer<typeof accountKindSchema>

export const ACCOUNT_STATUSES = [
  'active',
  'exhausted',
  'suspended',
  'disabled',
] as const
export const accountStatusSchema = z.enum(ACCOUNT_STATUSES)
export type AccountStatus = z.infer<typeof accountStatusSchema>

/** Per-account policy. Suggestions are never defaults for the model or effort. */
export const keepAliveSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  policy: z.enum(['after-reset', 'schedule', 'before-work']),
  model: z.string().trim().min(1).max(200).nullable(),
  effort: z.string().trim().min(1).max(100).nullable(),
  schedule: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)).max(1440),
})
export type KeepAliveSettings = z.infer<typeof keepAliveSettingsSchema>

export const DEFAULT_KEEP_ALIVE_SETTINGS: KeepAliveSettings = {
  enabled: false,
  policy: 'after-reset',
  model: null,
  effort: null,
  schedule: [],
}

export const accountKeepAliveResultSchema = z.object({
  keepAlive: keepAliveSettingsSchema,
  /** False when the server has no offered models recorded for the account, so the model was saved unchecked. */
  offeredModelsRecorded: z.boolean(),
})
export type AccountKeepAliveResult = z.infer<
  typeof accountKeepAliveResultSchema
>

/** Finds an account by any stored reference, malformed ones included. */
export const accountRefInputSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((value) => !value.includes('|'), 'accountRef must not contain "|".')

/** Every computed account reference is a SHA-256 digest in lowercase hex. */
export const ACCOUNT_REF_PATTERN = /^[0-9a-f]{64}$/

export const INVALID_ACCOUNT_REF_MESSAGE =
  'accountRef must be the full 64-character reference.'

export const isAccountRef = (
  value: string | null | undefined
): value is string =>
  typeof value === 'string' && ACCOUNT_REF_PATTERN.test(value)

/** The reference a write may store; reads and deletes keep the looser schema so a malformed record can still be found. */
const writtenAccountRefSchema = z
  .string()
  .trim()
  .regex(ACCOUNT_REF_PATTERN, INVALID_ACCOUNT_REF_MESSAGE)

const maskedAccountNameSchema = z
  .string()
  .max(200)
  .regex(/^[^\s@…]{1,2}…@[^\s@…]+$/)

export const accountPlanPriceSchema = z.object({
  amount: z.string(),
  currency: z.string(),
  period: z.string(),
})
export type AccountPlanPrice = z.infer<typeof accountPlanPriceSchema>

export const accountPlanBucketSchema = z.object({
  key: z.string(),
  windowMinutes: z.number().int().positive().nullable(),
  notes: z.string().nullable(),
})
export type AccountPlanBucket = z.infer<typeof accountPlanBucketSchema>

export const accountPlanSummarySchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  prices: z.array(accountPlanPriceSchema),
  buckets: z.array(accountPlanBucketSchema),
})
export type AccountPlanSummary = z.infer<typeof accountPlanSummarySchema>

export const accountSchema = z.object({
  id: z.string(),
  accountRef: z.string(),
  ownerUserId: z.string().nullable(),
  visibility: accountVisibilitySchema,
  providerKey: z.string(),
  label: z.string(),
  displayName: maskedAccountNameSchema.nullable().optional(),
  kind: accountKindSchema,
  planId: z.string().nullable(),
  planLabel: z.string().nullable(),
  /** Owner-set override of whether the provider trains on this account's inputs. `null` defers to the plan. */
  trainsOnInputs: z.boolean().nullable(),
  /** Owner-set override of whether the provider keeps no copy of this account's inputs. */
  zeroRetention: z.boolean().nullable(),
  status: accountStatusSchema,
  renewsAt: z.number().int().nullable(),
  renew: z.string().nullable(),
  notes: z.string().nullable(),
  keepAlive: keepAliveSettingsSchema.optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type Account = z.infer<typeof accountSchema>

export const accountInstanceSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountRef: z.string(),
  machineId: z.string(),
  harnessKey: z.string(),
  configLocation: z.string(),
  t3InstanceId: z.string().nullable(),
  harnessInstallationId: z.string().nullable().optional(),
  lastSeenAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type AccountInstance = z.infer<typeof accountInstanceSchema>

export const accountWithInstancesSchema = accountSchema.extend({
  instances: z.array(accountInstanceSchema),
})
export type AccountWithInstances = z.infer<typeof accountWithInstancesSchema>

export const accountListSchema = z.object({
  accounts: z.array(accountWithInstancesSchema),
})
export type AccountList = z.infer<typeof accountListSchema>

export const upsertAccountInputSchema = z.strictObject({
  accountRef: writtenAccountRefSchema,
  ownerUserId: z.string().trim().min(1).max(200).nullable().optional(),
  visibility: accountVisibilitySchema.optional(),
  providerKey: z.string().trim().min(1).max(100),
  label: z.string().trim().min(1).max(200),
  displayName: maskedAccountNameSchema.nullable().optional(),
  kind: accountKindSchema,
  planId: z.string().trim().min(1).max(200).nullable().optional(),
  planLabel: z.string().trim().min(1).max(200).nullable().optional(),
  status: accountStatusSchema.optional(),
  renewsAt: z.number().int().nullable().optional(),
  renew: z.string().trim().min(1).max(60).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
})
export type UpsertAccountInput = z.input<typeof upsertAccountInputSchema>

export const updateAccountInputSchema = z
  .strictObject({
    ownerUserId: z.string().trim().min(1).max(200).nullable().optional(),
    visibility: accountVisibilitySchema.optional(),
    label: z.string().trim().min(1).max(200).optional(),
    displayName: maskedAccountNameSchema.nullable().optional(),
    kind: accountKindSchema.optional(),
    planId: z.string().trim().min(1).max(200).nullable().optional(),
    planLabel: z.string().trim().min(1).max(200).nullable().optional(),
    trainsOnInputs: z.boolean().nullable().optional(),
    zeroRetention: z.boolean().nullable().optional(),
    /** The user making the change; required to match the owner when the change sets data treatment on an owned Account. */
    actorUserId: z.string().trim().min(1).max(200).optional(),
    status: accountStatusSchema.optional(),
    renewsAt: z.number().int().nullable().optional(),
    renew: z.string().trim().min(1).max(60).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    ({ actorUserId: _actorUserId, ...fields }) =>
      Object.values(fields).some((entry) => entry !== undefined),
    'Account update requires at least one field.'
  )
export type UpdateAccountInput = z.input<typeof updateAccountInputSchema>

export const listAccountsQuerySchema = z.strictObject({
  providerKey: z.string().trim().min(1).max(100).optional(),
  kind: accountKindSchema.optional(),
  visibility: accountVisibilitySchema.optional(),
  status: accountStatusSchema.optional(),
})
export type ListAccountsQuery = z.input<typeof listAccountsQuerySchema>

export const upsertAccountInstanceInputSchema = z.strictObject({
  accountRef: writtenAccountRefSchema,
  machineId: z.string().trim().min(1).max(200),
  harnessKey: z.string().trim().min(1).max(100),
  configLocation: z.string().trim().min(1).max(500),
  t3InstanceId: z.string().trim().min(1).max(200).nullable().optional(),
  lastSeenAt: z.number().int().nullable().optional(),
})
export type UpsertAccountInstanceInput = z.input<
  typeof upsertAccountInstanceInputSchema
>

/** Canonical identity string for machine-local install or fallback accounts without a provider id. */
export function buildInstallAccountIdentity(
  machineId: string,
  configLocation: string
): string {
  return `install:${machineId.trim()}:${configLocation.trim()}`
}

/** Null-delimited hash preimage shared by accountRef generators so salt, provider, and identity never collide. */
export function formatAccountRefPayload(input: {
  salt: string
  providerKey: string
  identity: string
}): string {
  const salt = input.salt.trim()
  const providerKey = input.providerKey.trim()
  const identity = input.identity.trim()
  if (!salt || !providerKey || !identity) {
    throw new Error(
      'Account ref requires non-empty salt, providerKey, and identity.'
    )
  }
  return `${salt}\0${providerKey}\0${identity}`
}
