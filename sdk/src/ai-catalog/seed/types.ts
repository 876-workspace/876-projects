import { z } from 'zod'
import { harnessLaunchProfileSchema } from './harnesses/launch-profile.js'

import {
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  AI_RAW_MODEL_IDENTIFIER_MAX,
  aiHarnessKindSchema,
  aiHarnessStatusSchema,
  aiLifecycleSchema,
  catalogRecordClassSchema,
  modelAliasScopeSchema,
  aiRuntimeOptionDescriptorSchema,
  verificationStatusSchema,
} from '../../ai-runtime.js'
import {
  aiPlanFamilyInputSchema,
  aiPlanKindSchema,
  aiPlanStatusSchema,
  planBucketSchema,
  planKeySchema,
  planPriceSchema,
} from '../../plan-catalog.js'

// Typed bootstrap seed format for the AI Runtime Catalogue.
//
// Seeds are the starting point, not eternal authority: precedence is
// manual override > provider-native discovery > harness-native discovery >
// trusted ecosystem catalogue > bootstrap seed > runtime observation.
// The sync service upserts idempotently and never overwrites
// higher-confidence fields with seed values.

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD.')

export const seedOrganizationSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  legalName: z.string().trim().min(1).max(200).nullable().optional(),
  type: z
    .enum([
      'company',
      'research-lab',
      'foundation',
      'community',
      'academic',
      'other',
    ])
    .default('company'),
  status: z
    .enum(['active', 'inactive', 'acquired', 'unknown'])
    .default('active'),
  websiteUrl: z.string().trim().min(1).max(500).nullable().optional(),
  documentationUrl: z.string().trim().min(1).max(500).nullable().optional(),
  description: z.string().trim().min(1).max(2000).nullable().optional(),
  countryCode: z.string().trim().min(1).max(10).nullable().optional(),
  sourceKey: z.string().default('seed'),
  verificationStatus: verificationStatusSchema.default('unverified'),
  logoKey: z.string().nullable().optional(),
  lastVerifiedAt: dateSchema.nullable().optional(),
})
export type SeedOrganization = z.infer<typeof seedOrganizationSchema>

export const seedProviderSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  iconKey: z.string().trim().min(1).max(200).nullable().optional(),
  organizationKey: z.string().trim().min(1).max(100).nullable().optional(),
  websiteUrl: z.string().trim().min(1).max(500).nullable().optional(),
  documentationUrl: z.string().trim().min(1).max(500).nullable().optional(),
})
export type SeedProvider = z.infer<typeof seedProviderSchema>

export const seedRuntimeOptionSchema = aiRuntimeOptionDescriptorSchema
export type SeedRuntimeOption = z.infer<typeof seedRuntimeOptionSchema>

export const seedModelAliasSchema = z.strictObject({
  // Optional when nested inside a SeedModel (the parent key applies);
  // required for standalone harness-derived aliases.
  modelKey: z.string().trim().min(1).max(AI_MODEL_KEY_MAX).optional(),
  alias: z.string().trim().min(1).max(AI_RAW_MODEL_IDENTIFIER_MAX),
  scope: modelAliasScopeSchema.default('global'),
  harnessKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_HARNESS_KEY_MAX)
    .nullable()
    .optional(),
  routeKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_ROUTE_KEY_MAX)
    .nullable()
    .optional(),
})
export type SeedModelAlias = z.infer<typeof seedModelAliasSchema>

export const seedExternalRefSchema = z.strictObject({
  sourceKey: z.string().trim().min(1).max(100),
  externalId: z.string().trim().min(1).max(300),
  externalUrl: z.string().trim().min(1).max(1000).nullable().optional(),
})
export type SeedExternalRef = z.infer<typeof seedExternalRefSchema>

export const seedModelSchema = z.strictObject({
  key: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
  name: z.string().trim().min(1).max(200),
  family: z.string().trim().min(1).max(200).nullable().optional(),
  providerKey: z.string().trim().min(1).max(100),
  developerOrganizationKey: z.string().trim().min(1).max(100),
  lifecycle: aiLifecycleSchema,
  recordClass: catalogRecordClassSchema.default('canonical'),
  verificationStatus: verificationStatusSchema,
  capabilities: z.record(z.string(), z.boolean()).default({}),
  contextWindow: z.number().int().positive().nullable().optional(),
  maxOutputTokens: z.number().int().positive().nullable().optional(),
  runtimeOptions: z.array(seedRuntimeOptionSchema).default([]),
  aliases: z.array(seedModelAliasSchema).default([]),
  externalRefs: z.array(seedExternalRefSchema).default([]),
  iconKey: z.string().trim().min(1).max(200).nullable().optional(),
  documentationUrl: z.string().trim().min(1).max(500).nullable().optional(),
  sourceKey: z.string().trim().min(1).max(100),
  lastVerifiedAt: dateSchema,
})
export type SeedModel = z.infer<typeof seedModelSchema>

export const seedHarnessSchema = z.strictObject({
  launchability: z
    .enum(['headless-cli', 'not-launchable', 'unverified'])
    .optional(),
  launchProfile: harnessLaunchProfileSchema.nullable().optional(),
  key: z.string().trim().min(1).max(AI_HARNESS_KEY_MAX),
  name: z.string().trim().min(1).max(200),
  organizationKey: z.string().trim().min(1).max(100).nullable().optional(),
  kind: aiHarnessKindSchema,
  status: aiHarnessStatusSchema.default('active'),
  // Supported capabilities only. Absent means unknown — never false.
  capabilities: z.record(z.string(), z.boolean()).default({}),
  providerKey: z.string().trim().min(1).max(100).nullable().optional(),
  iconKey: z.string().trim().min(1).max(200).nullable().optional(),
  websiteUrl: z.string().trim().min(1).max(500).nullable().optional(),
  documentationUrl: z.string().trim().min(1).max(500).nullable().optional(),
  openSource: z.boolean().nullable().optional(),
  repositoryUrl: z.string().trim().min(1).max(500).nullable().optional(),
  discoveryAdapter: z.string().trim().min(1).max(100).nullable().optional(),
  verificationStatus: verificationStatusSchema,
  sourceKey: z.string().trim().min(1).max(100),
  lastVerifiedAt: dateSchema,
})
export type SeedHarness = z.infer<typeof seedHarnessSchema>

export const seedRouteSchema = z.strictObject({
  key: z.string().trim().min(1).max(AI_ROUTE_KEY_MAX),
  name: z.string().trim().min(1).max(200),
  gatewayProviderKey: z.string().trim().min(1).max(100).nullable().optional(),
  kind: z
    .enum(['native', 'gateway', 'subscription', 'local'])
    .nullable()
    .optional(),
  status: z
    .enum(['active', 'deprecated', 'retired', 'observed', 'unknown'])
    .default('active'),
})
export type SeedRoute = z.infer<typeof seedRouteSchema>

export const seedHarnessRouteSchema = z.strictObject({
  harnessKey: z.string().trim().min(1).max(AI_HARNESS_KEY_MAX),
  routeKey: z.string().trim().min(1).max(AI_ROUTE_KEY_MAX),
  providerKey: z.string().trim().min(1).max(100).nullable().optional(),
})
export type SeedHarnessRoute = z.infer<typeof seedHarnessRouteSchema>

export const seedHarnessModelSchema = z.strictObject({
  harnessKey: z.string().trim().min(1).max(AI_HARNESS_KEY_MAX),
  modelKey: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
  routeKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_ROUTE_KEY_MAX)
    .nullable()
    .optional(),
  rawModelIdentifier: z.string().min(1).max(AI_RAW_MODEL_IDENTIFIER_MAX),
  displayName: z.string().trim().min(1).max(200).nullable().optional(),
  status: aiHarnessStatusSchema.default('active'),
  optionDescriptors: z.array(seedRuntimeOptionSchema).default([]),
  sourceKey: z.string().trim().min(1).max(100),
  lastVerifiedAt: dateSchema,
})
export type SeedHarnessModel = z.infer<typeof seedHarnessModelSchema>
export type SeedHarnessModelInput = z.input<typeof seedHarnessModelSchema>

export const seedPlanFamilySchema = aiPlanFamilyInputSchema
export type SeedPlanFamily = z.infer<typeof seedPlanFamilySchema>

export const seedPlanSchema = z.strictObject({
  providerKey: z.string().trim().min(1).max(100),
  modelDeveloperKey: z.string().trim().min(1).max(100).nullable().optional(),
  key: planKeySchema,
  name: z.string().trim().min(1).max(200),
  aliases: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  families: z
    .array(seedPlanFamilySchema)
    .max(50)
    .refine(
      (families) =>
        new Set(families.map((family) => family.familyKey)).size ===
        families.length,
      'Family keys must be unique within a plan.'
    )
    .default([]),
  kind: aiPlanKindSchema,
  status: aiPlanStatusSchema.default('active'),
  prices: z.array(planPriceSchema).max(30).default([]),
  buckets: z
    .array(planBucketSchema)
    .max(60)
    .refine(
      (buckets) =>
        new Set(buckets.map((bucket) => bucket.key)).size === buckets.length,
      'Bucket keys must be unique within a plan.'
    )
    .default([]),
  trainsOnInputsByDefault: z.boolean().nullable().optional(),
  optOutAvailable: z.boolean().nullable().optional(),
  zeroRetentionAvailable: z.boolean().nullable().optional(),
  supersedesPlanId: z.string().trim().min(1).max(200).nullable().optional(),
  effectiveFrom: dateSchema.nullable().optional(),
  effectiveTo: dateSchema.nullable().optional(),
  sourceUrl: z.string().trim().url().max(2000).nullable().optional(),
  checkedAt: dateSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
})
export type SeedPlan = z.infer<typeof seedPlanSchema>
export type SeedPlanInput = z.input<typeof seedPlanSchema>

// Input variants for seed authors: defaulted fields may be omitted in the
// dataset and are filled during validation.
export type SeedModelInput = z.input<typeof seedModelSchema>
export type SeedHarnessInput = z.input<typeof seedHarnessSchema>
export type SeedOrganizationInput = z.input<typeof seedOrganizationSchema>
export type SeedProviderInput = z.input<typeof seedProviderSchema>
