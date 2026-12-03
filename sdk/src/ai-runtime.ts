import { z } from 'zod'

import { accountRefInputSchema } from './accounts.js'
import { canonicalReasoningEffortSchema } from './delivery-enums.js'
import { createListSchema } from './list-schema.js'

export const AI_MODEL_KEY_MAX = 200
export const AI_HARNESS_KEY_MAX = 100
export const AI_ROUTE_KEY_MAX = 100
export const AI_RAW_MODEL_IDENTIFIER_MAX = 300
export const aiRuntimeSelectionValueSchema = z.union([
  z.string().max(300),
  z.boolean(),
  z.number().finite(),
])
export type AiRuntimeSelectionValue = z.infer<
  typeof aiRuntimeSelectionValueSchema
>

// AI Runtime Catalogue shared contracts.
//
// The catalogue separates four layers that a single model slug must never
// conflate: MODEL IDENTITY (AiModel), HARNESS IDENTITY (AiHarness), ROUTE
// (AiRoute), and EXECUTION CONFIGURATION (the per-execution snapshot below).
// Reasoning controls are model-specific AND harness-specific, so they live on
// AiHarnessModel option descriptors, not as one global enum on the model.

export const AI_LIFECYCLES = [
  'preview',
  'active',
  'legacy',
  'deprecated',
  'retired',
  'restricted',
  'observed',
  'unresolved',
  'unknown',
] as const
export const aiLifecycleSchema = z.enum(AI_LIFECYCLES)
export type AiLifecycle = z.infer<typeof aiLifecycleSchema>

export const CATALOG_RECORD_CLASSES = [
  'canonical',
  'legacy',
  'restricted',
  'observed',
  'custom',
] as const
export const catalogRecordClassSchema = z.enum(CATALOG_RECORD_CLASSES)
export type CatalogRecordClass = z.infer<typeof catalogRecordClassSchema>

export const VERIFICATION_STATUSES = [
  'authoritative',
  'verified',
  'ecosystem-observed',
  'unverified',
] as const
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES)
export type VerificationStatus = z.infer<typeof verificationStatusSchema>

// Semantic option classifications. Every descriptor also preserves its
// native/raw key so cross-harness analytics never erase the original
// representation (e.g. semantic `reasoning.effort` with raw `effort` vs raw
// `reasoningEffort` vs raw `thinking_level` are different API controls).
export const SEMANTIC_OPTION_KEYS = [
  'reasoning.effort',
  'reasoning.mode',
  'reasoning.enabled',
  'reasoning.thinking-level',
  'reasoning.token-budget',
  'runtime.variant',
  'harness.mode',
  'service-tier',
  'speed-mode',
  'interaction-mode',
  'agent-mode',
  'context-window',
  'custom',
] as const
export const semanticOptionKeySchema = z.enum(SEMANTIC_OPTION_KEYS)
export type SemanticOptionKey = z.infer<typeof semanticOptionKeySchema>

// Provenance for every execution option. These states are NOT equivalent:
// unsupported (model/runtime has no such control) vs unreported (harness
// failed to say) vs defaulted (model/harness/provider default applied) vs
// explicit (user chose it, including an explicit `none`).
export const OPTION_SOURCES = [
  'explicit',
  'model-default',
  'harness-default',
  'project-default',
  'inherited',
  'provider-default',
  'fallback',
  'unsupported',
  'unreported',
] as const
export const optionSourceSchema = z.enum(OPTION_SOURCES)
export type OptionSource = z.infer<typeof optionSourceSchema>

export const OPTION_REPORTERS = [
  'harness',
  'provider',
  'adapter',
  'projects',
] as const
export const optionReporterSchema = z.enum(OPTION_REPORTERS)
export type OptionReporter = z.infer<typeof optionReporterSchema>

export const selectOptionValueSchema = z.strictObject({
  value: z.string().trim().min(1).max(100),
  label: z.string().trim().min(1).max(200).nullable().optional(),
  canonicalValue: z.string().trim().min(1).max(100).nullable().optional(),
})
export type SelectOptionValue = z.infer<typeof selectOptionValueSchema>

const runtimeOptionBaseSchema = z.strictObject({
  semanticKey: semanticOptionKeySchema,
  rawKey: z.string().trim().min(1).max(100),
  label: z.string().trim().min(1).max(200).nullable().optional(),
})

export const selectRuntimeOptionSchema = runtimeOptionBaseSchema.extend({
  type: z.literal('select'),
  options: z
    .array(
      z.union([z.string().trim().min(1).max(100), selectOptionValueSchema])
    )
    .min(1),
  defaultValue: z.string().trim().min(1).max(100).nullable().optional(),
})
export type SelectRuntimeOption = z.infer<typeof selectRuntimeOptionSchema>

export const booleanRuntimeOptionSchema = runtimeOptionBaseSchema.extend({
  type: z.literal('boolean'),
  defaultValue: z.boolean().nullable().optional(),
})
export type BooleanRuntimeOption = z.infer<typeof booleanRuntimeOptionSchema>

export const integerRuntimeOptionSchema = runtimeOptionBaseSchema.extend({
  type: z.literal('integer'),
  min: z.number().int().nullable().optional(),
  max: z.number().int().nullable().optional(),
  unit: z.string().trim().min(1).max(50).nullable().optional(),
  defaultValue: z.number().int().nullable().optional(),
})
export type IntegerRuntimeOption = z.infer<typeof integerRuntimeOptionSchema>

export const aiRuntimeOptionDescriptorSchema = z.discriminatedUnion('type', [
  selectRuntimeOptionSchema,
  booleanRuntimeOptionSchema,
  integerRuntimeOptionSchema,
])
export type AiRuntimeOptionDescriptor = z.infer<
  typeof aiRuntimeOptionDescriptorSchema
>

// Lifts shorthand string options (`['low','high']`) into value objects so
// seeds stay readable while the contract stays structured.
export function normalizeSelectOptions(
  options: SelectRuntimeOption['options']
): SelectOptionValue[] {
  return options.map((option) =>
    typeof option === 'string'
      ? { value: option, label: null, canonicalValue: null }
      : {
          value: option.value,
          label: option.label ?? null,
          canonicalValue: option.canonicalValue ?? null,
        }
  )
}

export function isEffortSupported(
  effort: string,
  supported: readonly string[]
): boolean {
  return supported.includes(effort)
}

export const aiExecutionOptionSchema = z.strictObject({
  semanticKey: semanticOptionKeySchema,
  rawKey: z.string().trim().min(1).max(100).nullable().optional(),
  requestedValue: aiRuntimeSelectionValueSchema.nullable().optional(),
  effectiveValue: aiRuntimeSelectionValueSchema.nullable().optional(),
  canonicalValue: aiRuntimeSelectionValueSchema.nullable().optional(),
  source: optionSourceSchema,
  reportedBy: optionReporterSchema,
})
export type AiExecutionOption = z.infer<typeof aiExecutionOptionSchema>

export const executionConfigurationSchema = z.strictObject({
  model: z.strictObject({
    modelKey: z.string().trim().min(1).max(AI_MODEL_KEY_MAX).nullable(),
    rawIdentifier: z
      .string()
      .min(1)
      .max(AI_RAW_MODEL_IDENTIFIER_MAX)
      .nullable(),
  }),
  harness: z.strictObject({
    harnessKey: z.string().trim().min(1).max(AI_HARNESS_KEY_MAX).nullable(),
    version: z.string().trim().min(1).max(100).nullable(),
    controllerHarnessKey: z
      .string()
      .trim()
      .min(1)
      .max(AI_HARNESS_KEY_MAX)
      .nullable()
      .optional(),
  }),
  route: z.strictObject({
    routeKey: z.string().trim().min(1).max(AI_ROUTE_KEY_MAX).nullable(),
    rawProfile: z.string().trim().min(1).max(100).nullable(),
  }),
  options: z.array(aiExecutionOptionSchema).max(50),
})
export type ExecutionConfiguration = z.infer<
  typeof executionConfigurationSchema
>

export const AI_ORGANIZATION_TYPES = [
  'company',
  'research-lab',
  'foundation',
  'community',
  'academic',
  'other',
] as const
export const aiOrganizationTypeSchema = z.enum(AI_ORGANIZATION_TYPES)
export type AiOrganizationType = z.infer<typeof aiOrganizationTypeSchema>

export const AI_ORGANIZATION_STATUSES = [
  'active',
  'inactive',
  'acquired',
  'unknown',
] as const
export const aiOrganizationStatusSchema = z.enum(AI_ORGANIZATION_STATUSES)
export type AiOrganizationStatus = z.infer<typeof aiOrganizationStatusSchema>

export const aiOrganizationSchema = z.strictObject({
  object: z.literal('projects.ai-organization'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  legalName: z.string().nullable(),
  type: aiOrganizationTypeSchema,
  status: aiOrganizationStatusSchema,
  websiteUrl: z.string().nullable(),
  documentationUrl: z.string().nullable(),
  description: z.string().nullable(),
  countryCode: z.string().nullable(),
  logoKey: z.string().nullable(),
  sourceKey: z.string().nullable(),
  verificationStatus: verificationStatusSchema,
  lastVerifiedAt: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiOrganization = z.infer<typeof aiOrganizationSchema>
export const aiOrganizationListSchema = createListSchema(aiOrganizationSchema)
export type AiOrganizationList = z.infer<typeof aiOrganizationListSchema>

export const MODEL_ORGANIZATION_ROLES = [
  'developer',
  'owner',
  'publisher',
  'collaborator',
] as const
export const modelOrganizationRoleSchema = z.enum(MODEL_ORGANIZATION_ROLES)
export type ModelOrganizationRole = z.infer<typeof modelOrganizationRoleSchema>

export const HARNESS_ORGANIZATION_ROLES = [
  'developer',
  'owner',
  'steward',
] as const
export const harnessOrganizationRoleSchema = z.enum(HARNESS_ORGANIZATION_ROLES)
export type HarnessOrganizationRole = z.infer<
  typeof harnessOrganizationRoleSchema
>

export const AI_HARNESS_KINDS = [
  'coding-agent',
  'ide-agent',
  'terminal-agent',
  'cloud-agent',
  'controller',
  'host',
  'general-ai-surface',
] as const
export const aiHarnessKindSchema = z.enum(AI_HARNESS_KINDS)
export type AiHarnessKind = z.infer<typeof aiHarnessKindSchema>

export const AI_HARNESS_STATUSES = [
  'active',
  'deprecated',
  'retired',
  'observed',
  'unknown',
] as const
export const aiHarnessStatusSchema = z.enum(AI_HARNESS_STATUSES)
export type AiHarnessStatus = z.infer<typeof aiHarnessStatusSchema>

// Harness + route + exposed model binding. The same canonical model may be
// exposed with different controls by different harnesses without creating
// fake AiModel records.
export const aiHarnessModelSchema = z.strictObject({
  object: z.literal('projects.ai-harness-model'),
  id: z.string(),
  harnessKey: z.string(),
  modelKey: z.string(),
  routeKey: z.string().nullable(),
  rawModelIdentifier: z.string(),
  displayName: z.string().nullable(),
  status: aiHarnessStatusSchema,
  optionDescriptors: z.array(aiRuntimeOptionDescriptorSchema).max(50),
  sourceKey: z.string().nullable(),
  firstSeenAt: z.number().nullable(),
  lastSeenAt: z.number().nullable(),
  lastVerifiedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiHarnessModel = z.infer<typeof aiHarnessModelSchema>
export const aiHarnessModelListSchema = createListSchema(aiHarnessModelSchema)
export type AiHarnessModelList = z.infer<typeof aiHarnessModelListSchema>

export const aiProviderModelSchema = aiHarnessModelSchema
  .omit({ harnessKey: true, displayName: true })
  .extend({
    object: z.literal('projects.ai-provider-model'),
    providerKey: z.string(),
  })
export type AiProviderModel = z.infer<typeof aiProviderModelSchema>
export const aiProviderModelListSchema = createListSchema(aiProviderModelSchema)
export const aiCatalogUsageKindSchema = z.enum([
  'model',
  'harness',
  'organization',
  'provider',
  'route',
])
export type AiCatalogUsageKind = z.infer<typeof aiCatalogUsageKindSchema>
export const aiCatalogUsageSummarySchema = z.strictObject({
  object: z.literal('projects.ai-catalog-usage-summary'),
  from: z.number(),
  to: z.number(),
  executions: z.number().int().nonnegative(),
  harnessVersions: z.array(
    z.strictObject({
      version: z.string().nullable(),
      executions: z.number().int().nonnegative(),
    })
  ),
  routes: z.array(
    z.strictObject({
      routeKey: z.string().nullable(),
      executions: z.number().int().nonnegative(),
    })
  ),
  controllers: z.array(
    z.strictObject({
      harnessKey: z.string().nullable(),
      executions: z.number().int().nonnegative(),
    })
  ),
})
export const aiRuntimeOptionsResolutionSchema = z.strictObject({
  harness: z.string(),
  model: z.string(),
  route: z.string().nullable(),
  source: z.enum(['harness', 'provider', 'unknown']),
  descriptors: z.array(aiRuntimeOptionDescriptorSchema),
})
export type AiRuntimeOptionsResolution = z.infer<
  typeof aiRuntimeOptionsResolutionSchema
>

export const MODEL_ALIAS_SCOPES = ['global', 'harness', 'tenant'] as const
export const modelAliasScopeSchema = z.enum(MODEL_ALIAS_SCOPES)
export type ModelAliasScope = z.infer<typeof modelAliasScopeSchema>

export const aiModelAliasSchema = z.strictObject({
  object: z.literal('projects.ai-model-alias'),
  id: z.string(),
  modelKey: z.string(),
  alias: z.string(),
  scope: modelAliasScopeSchema,
  tenantId: z.string().nullable(),
  harnessKey: z.string().nullable(),
  routeKey: z.string().nullable(),
  sourceKey: z.string().nullable(),
  createdAt: z.number(),
  lastSeenAt: z.number(),
})
export type AiModelAlias = z.infer<typeof aiModelAliasSchema>

export const aiCatalogExternalRefSchema = z.strictObject({
  object: z.literal('projects.ai-catalog-external-ref'),
  id: z.string(),
  entityType: z.enum(['model', 'harness', 'provider', 'route']),
  entityKey: z.string(),
  sourceKey: z.string(),
  externalId: z.string(),
  externalUrl: z.string().nullable(),
  firstSeenAt: z.number(),
  lastSeenAt: z.number(),
})
export type AiCatalogExternalRef = z.infer<typeof aiCatalogExternalRefSchema>

export const OBSERVATION_STATUSES = [
  'unresolved',
  'pending',
  'resolved',
  'rejected',
] as const
export const observationStatusSchema = z.enum(OBSERVATION_STATUSES)
export type ObservationStatus = z.infer<typeof observationStatusSchema>

export const aiObservationResolutionInputSchema = z.discriminatedUnion(
  'action',
  [
    z.strictObject({
      action: z.literal('resolve'),
      modelKey: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
      note: z.string().trim().max(2000).optional(),
    }),
    z.strictObject({
      action: z.literal('reject'),
      note: z.string().trim().max(2000).optional(),
    }),
    z.strictObject({
      action: z.literal('reopen'),
      note: z.string().trim().max(2000).optional(),
    }),
    z.strictObject({
      action: z.literal('review'),
      note: z.string().trim().max(2000).optional(),
    }),
  ]
)
export type AiObservationResolutionInput = z.infer<
  typeof aiObservationResolutionInputSchema
>

export const aiModelEnrichmentSchema = z.strictObject({
  checkedAt: z.number(),
  failures: z.array(z.string()),
  candidates: z.array(
    z.strictObject({
      source: z.enum(['models.dev', 'vercel', 'huggingface']),
      sourceModelId: z.string(),
      name: z.string().nullable(),
      servingProviderKey: z.string().nullable(),
      revision: z.string().nullable(),
    })
  ),
})

export const aiModelObservationSchema = z.strictObject({
  object: z.literal('projects.ai-model-observation'),
  id: z.string(),
  tenantId: z.string().nullable(),
  rawModelIdentifier: z.string(),
  normalizedIdentifier: z.string().nullable(),
  harnessKey: z.string().nullable(),
  routeKey: z.string().nullable(),
  reportedProviderKey: z.string().nullable(),
  enrichment: aiModelEnrichmentSchema.optional(),
  firstSeenAt: z.number(),
  lastSeenAt: z.number(),
  occurrenceCount: z.number().int().nonnegative(),
  resolvedModelKey: z.string().nullable(),
  resolutionStatus: observationStatusSchema,
  resolvedAt: z.number().nullable().optional(),
  resolutionNote: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiModelObservation = z.infer<typeof aiModelObservationSchema>
export const aiModelObservationListSchema = createListSchema(
  aiModelObservationSchema
)
export type AiModelObservationList = z.infer<
  typeof aiModelObservationListSchema
>

export const DISCOVERED_MODEL_SOURCES = ['probe', 'config', 'launch'] as const
export const discoveredModelSourceSchema = z.enum(DISCOVERED_MODEL_SOURCES)
export type DiscoveredModelSource = z.infer<typeof discoveredModelSourceSchema>

export const DISCOVERED_MODEL_STATUSES = ['active', 'missing'] as const
export const discoveredModelStatusSchema = z.enum(DISCOVERED_MODEL_STATUSES)
export type DiscoveredModelStatus = z.infer<typeof discoveredModelStatusSchema>

export const DISCOVERED_MODELS_SYNC_MODES = ['snapshot', 'merge'] as const
export const discoveredModelsSyncModeSchema = z.enum(
  DISCOVERED_MODELS_SYNC_MODES
)
export type DiscoveredModelsSyncMode = z.infer<
  typeof discoveredModelsSyncModeSchema
>

export const aiDiscoveredHarnessModelSchema = z.strictObject({
  object: z.literal('projects.ai-discovered-harness-model'),
  id: z.string(),
  tenantId: z.string(),
  machineId: z.string(),
  harnessKey: z.string(),
  accountRef: z.string(),
  rawModelIdentifier: z.string(),
  canonicalModelKey: z.string().nullable(),
  observationId: z.string().nullable(),
  source: discoveredModelSourceSchema,
  harnessVersion: z.string().nullable(),
  loginFingerprint: z.string().nullable(),
  configLocation: z.string().nullable(),
  status: discoveredModelStatusSchema,
  firstSeenAt: z.number(),
  lastSeenAt: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiDiscoveredHarnessModel = z.infer<
  typeof aiDiscoveredHarnessModelSchema
>
export const aiDiscoveredHarnessModelListSchema = createListSchema(
  aiDiscoveredHarnessModelSchema
)
export type AiDiscoveredHarnessModelList = z.infer<
  typeof aiDiscoveredHarnessModelListSchema
>

export const aiDiscoveredModelEntryInputSchema = z.strictObject({
  rawModelIdentifier: z
    .string()
    .trim()
    .min(1)
    .max(AI_RAW_MODEL_IDENTIFIER_MAX)
    .refine(
      (value) => !value.startsWith('-') && !/[\s\0]/.test(value),
      'rawModelIdentifier must be a single non-empty token not starting with "-".'
    ),
  source: discoveredModelSourceSchema.default('probe'),
})
export type AiDiscoveredModelEntryInput = z.input<
  typeof aiDiscoveredModelEntryInputSchema
>

export const recordDiscoveredHarnessModelsInputSchema = z.strictObject({
  machineId: z.string().trim().min(1).max(200),
  harnessKey: z.string().trim().min(1).max(AI_HARNESS_KEY_MAX),
  accountRef: accountRefInputSchema,
  mode: discoveredModelsSyncModeSchema.default('snapshot'),
  models: z.array(aiDiscoveredModelEntryInputSchema).max(500),
  harnessVersion: z.string().trim().min(1).max(100).nullable().optional(),
  loginFingerprint: z.string().trim().min(1).max(100).nullable().optional(),
  configLocation: z.string().trim().min(1).max(500).nullable().optional(),
  discoveredAt: z.number().int().nonnegative().optional(),
})
export type RecordDiscoveredHarnessModelsInput = z.input<
  typeof recordDiscoveredHarnessModelsInputSchema
>

export const recordDiscoveredHarnessModelsResultSchema = z.strictObject({
  object: z.literal('projects.ai-discovered-harness-models-sync'),
  machineId: z.string(),
  harnessKey: z.string(),
  accountRef: z.string(),
  recorded: z.number().int().nonnegative(),
  markedMissing: z.number().int().nonnegative(),
  observationsCreatedOrUpdated: z.number().int().nonnegative(),
  items: z.array(aiDiscoveredHarnessModelSchema),
})
export type RecordDiscoveredHarnessModelsResult = z.infer<
  typeof recordDiscoveredHarnessModelsResultSchema
>

// Lookup normalization only; the raw identifier is always preserved on the
// execution and the observation for retroactive reconciliation.
export function normalizeRawModelIdentifier(raw: string): string {
  return raw.trim()
}

export type CanonicalReasoningResolution = {
  canonical: string | null
  raw: string | null
}

// Resolves a harness-reported reasoning value to the canonical scale.
// Unknown values (including legacy `ultra` without a known source mapping)
// resolve to `canonical: null` with the raw value preserved — never invented.
export function resolveCanonicalReasoningEffort(
  raw: string | null | undefined,
  knownMappings?: Readonly<Record<string, string>>
): CanonicalReasoningResolution {
  if (raw === null || raw === undefined) return { canonical: null, raw: null }
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { canonical: null, raw: null }
  const lowered = trimmed.toLowerCase()
  const mapped = knownMappings?.[lowered]
  if (mapped && canonicalReasoningEffortSchema.safeParse(mapped).success)
    return { canonical: mapped, raw: trimmed }
  if (canonicalReasoningEffortSchema.safeParse(lowered).success)
    return { canonical: lowered, raw: trimmed }
  return { canonical: null, raw: trimmed }
}
