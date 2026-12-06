import { z } from 'zod'
import { fetchGuardedJson } from './catalog-fetch.js'

export const MODELS_DEV_CATALOG_URL = 'https://models.dev/catalog.json'
export const MODELS_DEV_FETCH_TIMEOUT_MS = 30_000
export const MODELS_DEV_MAX_BYTES = 32 * 1024 * 1024

const reasoningEffortOptionSchema = z.looseObject({
  type: z.literal('effort'),
  values: z.array(z.string().nullable()),
})

const reasoningToggleOptionSchema = z.looseObject({
  type: z.literal('toggle'),
})

const reasoningBudgetOptionSchema = z.looseObject({
  type: z.literal('budget_tokens'),
  min: z.number().optional(),
  max: z.number().optional(),
})

const reasoningUnknownOptionSchema = z.looseObject({
  type: z.string().min(1),
})

export const modelsDevReasoningOptionSchema = z.union([
  reasoningEffortOptionSchema,
  reasoningToggleOptionSchema,
  reasoningBudgetOptionSchema,
  reasoningUnknownOptionSchema,
])

export type ModelsDevReasoningOption =
  | { type: 'effort'; values: (string | null)[] }
  | { type: 'toggle' }
  | { type: 'budget_tokens'; min?: number; max?: number }
  | { type: string }

const modelsDevLimitSchema = z.looseObject({
  context: z.number(),
  output: z.number().optional(),
  input: z.number().optional(),
})

export type ModelsDevLimit = {
  context: number
  output?: number
  input?: number
}

const modelsDevModalitiesSchema = z.looseObject({
  input: z.array(z.string()),
  output: z.array(z.string()),
})

export type ModelsDevModalities = {
  input: string[]
  output: string[]
}

const modelsDevCostValuesSchema = z.looseObject({
  input: z.number().optional(),
  output: z.number().optional(),
  cache_read: z.number().optional(),
  cache_write: z.number().optional(),
  reasoning: z.number().optional(),
  input_audio: z.number().optional(),
  output_audio: z.number().optional(),
})

export type ModelsDevCostValues = {
  input?: number
  output?: number
  cache_read?: number
  cache_write?: number
  reasoning?: number
  input_audio?: number
  output_audio?: number
}

const modelsDevCostTierSchema = modelsDevCostValuesSchema.extend({
  tier: z.looseObject({
    type: z.string(),
    size: z.number(),
  }),
})

export type ModelsDevCostTier = ModelsDevCostValues & {
  tier: { type: string; size: number }
}

const modelsDevCostSchema = modelsDevCostValuesSchema.extend({
  context_over_200k: modelsDevCostValuesSchema.optional(),
  tiers: z.array(modelsDevCostTierSchema).optional(),
})

export type ModelsDevCost = ModelsDevCostValues & {
  context_over_200k?: ModelsDevCostValues
  tiers?: ModelsDevCostTier[]
}

const modelsDevExperimentalSchema = z.looseObject({
  modes: z
    .record(
      z.string(),
      z.looseObject({
        cost: modelsDevCostValuesSchema.optional(),
      })
    )
    .optional(),
})

export const modelsDevCanonicalModelSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  family: z.string().min(1).optional(),
  attachment: z.boolean().optional(),
  reasoning: z.boolean().optional(),
  reasoning_options: z.array(modelsDevReasoningOptionSchema).optional(),
  tool_call: z.boolean().optional(),
  structured_output: z.boolean().optional(),
  temperature: z.boolean().optional(),
  knowledge: z.string().optional(),
  release_date: z.string().optional(),
  last_updated: z.string().optional(),
  modalities: modelsDevModalitiesSchema.optional(),
  open_weights: z.boolean().optional(),
  limit: modelsDevLimitSchema.optional(),
  status: z.string().optional(),
})

export type ModelsDevCanonicalModel = {
  id: string
  name: string
  description?: string
  family?: string
  attachment?: boolean
  reasoning?: boolean
  reasoning_options?: ModelsDevReasoningOption[]
  tool_call?: boolean
  structured_output?: boolean
  temperature?: boolean
  knowledge?: string
  release_date?: string
  last_updated?: string
  modalities?: ModelsDevModalities
  open_weights?: boolean
  limit?: ModelsDevLimit
  status?: string
}

export const modelsDevOfferingSchema = z.looseObject({
  id: z.string().min(1),
  canonical_model_id: z.string().min(1).optional(),
  reasoning_options: z.array(modelsDevReasoningOptionSchema).optional(),
  structured_output: z.boolean().optional(),
  limit: modelsDevLimitSchema.optional(),
  status: z.string().optional(),
  cost: modelsDevCostSchema.optional(),
  experimental: modelsDevExperimentalSchema.optional(),
})

export type ModelsDevOffering = {
  id: string
  canonical_model_id?: string
  reasoning_options?: ModelsDevReasoningOption[]
  structured_output?: boolean
  limit?: ModelsDevLimit
  status?: string
  cost?: ModelsDevCost
  fast_cost?: ModelsDevCostValues
}

export const modelsDevProviderSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  env: z.array(z.string()).default([]),
  npm: z.string().optional(),
  api: z.string().optional(),
  doc: z.string().optional(),
  models: z.record(z.string(), z.unknown()),
})

export type ModelsDevProvider = {
  id: string
  name: string
  env: string[]
  npm?: string
  api?: string
  doc?: string
  models: Record<string, ModelsDevOffering>
}

export type ModelsDevParseFailure = {
  entityType: 'provider' | 'model' | 'offering'
  id: string
  reason: string
}

export type ParsedModelsDevCatalog = {
  providers: Record<string, ModelsDevProvider>
  models: Record<string, ModelsDevCanonicalModel>
  failures: ModelsDevParseFailure[]
}

export type ModelsDevFetchResult =
  | { status: 'not-modified' }
  | {
      status: 'ok'
      etag: string | null
      contentHash: string
      body: unknown
    }

function cleanReasoningOptions(
  options: z.infer<typeof modelsDevReasoningOptionSchema>[] | undefined
): ModelsDevReasoningOption[] | undefined {
  if (!options) return undefined
  return options.map((entry) => {
    if (entry.type === 'effort' && 'values' in entry)
      return { type: 'effort', values: entry.values }
    if (entry.type === 'toggle') return { type: 'toggle' }
    if (entry.type === 'budget_tokens') {
      const cleaned: { type: 'budget_tokens'; min?: number; max?: number } = {
        type: 'budget_tokens',
      }
      if ('min' in entry && typeof entry.min === 'number')
        cleaned.min = entry.min
      if ('max' in entry && typeof entry.max === 'number')
        cleaned.max = entry.max
      return cleaned
    }
    return { type: entry.type }
  })
}

function cleanCostValues(
  raw: z.infer<typeof modelsDevCostValuesSchema> | undefined
): ModelsDevCostValues | undefined {
  if (!raw) return undefined
  const out: ModelsDevCostValues = {}
  if (raw.input !== undefined) out.input = raw.input
  if (raw.output !== undefined) out.output = raw.output
  if (raw.cache_read !== undefined) out.cache_read = raw.cache_read
  if (raw.cache_write !== undefined) out.cache_write = raw.cache_write
  if (raw.reasoning !== undefined) out.reasoning = raw.reasoning
  if (raw.input_audio !== undefined) out.input_audio = raw.input_audio
  if (raw.output_audio !== undefined) out.output_audio = raw.output_audio
  return out
}

function cleanCost(
  raw: z.infer<typeof modelsDevCostSchema> | undefined
): ModelsDevCost | undefined {
  if (!raw) return undefined
  const out: ModelsDevCost = cleanCostValues(raw) ?? {}
  const over200k = cleanCostValues(raw.context_over_200k)
  if (over200k) out.context_over_200k = over200k
  if (raw.tiers && raw.tiers.length > 0) {
    out.tiers = raw.tiers.map((t) => ({
      ...(cleanCostValues(t) ?? {}),
      tier: { type: t.tier.type, size: t.tier.size },
    }))
  }
  return out
}

function cleanCanonicalModel(
  raw: z.infer<typeof modelsDevCanonicalModelSchema>
): ModelsDevCanonicalModel {
  const out: ModelsDevCanonicalModel = {
    id: raw.id,
    name: raw.name,
  }
  if (raw.description !== undefined) out.description = raw.description
  if (raw.family !== undefined) out.family = raw.family
  if (raw.attachment !== undefined) out.attachment = raw.attachment
  if (raw.reasoning !== undefined) out.reasoning = raw.reasoning
  const reasoningOptions = cleanReasoningOptions(raw.reasoning_options)
  if (reasoningOptions !== undefined) out.reasoning_options = reasoningOptions
  if (raw.tool_call !== undefined) out.tool_call = raw.tool_call
  if (raw.structured_output !== undefined)
    out.structured_output = raw.structured_output
  if (raw.temperature !== undefined) out.temperature = raw.temperature
  if (raw.knowledge !== undefined) out.knowledge = raw.knowledge
  if (raw.release_date !== undefined) out.release_date = raw.release_date
  if (raw.last_updated !== undefined) out.last_updated = raw.last_updated
  if (raw.modalities !== undefined)
    out.modalities = {
      input: [...raw.modalities.input],
      output: [...raw.modalities.output],
    }
  if (raw.open_weights !== undefined) out.open_weights = raw.open_weights
  if (raw.limit !== undefined) {
    const limit: ModelsDevLimit = { context: raw.limit.context }
    if (raw.limit.output !== undefined) limit.output = raw.limit.output
    if (raw.limit.input !== undefined) limit.input = raw.limit.input
    out.limit = limit
  }
  if (raw.status !== undefined) out.status = raw.status
  return out
}

function cleanOffering(
  raw: z.infer<typeof modelsDevOfferingSchema>
): ModelsDevOffering {
  const out: ModelsDevOffering = { id: raw.id }
  if (raw.canonical_model_id !== undefined)
    out.canonical_model_id = raw.canonical_model_id
  const reasoningOptions = cleanReasoningOptions(raw.reasoning_options)
  if (reasoningOptions !== undefined) out.reasoning_options = reasoningOptions
  if (raw.structured_output !== undefined)
    out.structured_output = raw.structured_output
  if (raw.limit !== undefined) {
    const limit: ModelsDevLimit = { context: raw.limit.context }
    if (raw.limit.output !== undefined) limit.output = raw.limit.output
    if (raw.limit.input !== undefined) limit.input = raw.limit.input
    out.limit = limit
  }
  if (raw.status !== undefined) out.status = raw.status
  const cost = cleanCost(raw.cost)
  if (cost !== undefined) out.cost = cost
  const fastCost = cleanCostValues(raw.experimental?.modes?.fast?.cost)
  if (fastCost !== undefined) out.fast_cost = fastCost
  return out
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ')
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseModelsDevCatalog(body: unknown): ParsedModelsDevCatalog {
  if (
    !isPlainRecord(body) ||
    !isPlainRecord(body['providers']) ||
    !isPlainRecord(body['models'])
  ) {
    throw new Error(
      'Invalid models.dev catalog payload: expected { providers, models } objects'
    )
  }

  const failures: ModelsDevParseFailure[] = []
  const providers: Record<string, ModelsDevProvider> = {}
  const models: Record<string, ModelsDevCanonicalModel> = {}

  for (const [providerKey, rawProvider] of Object.entries(body['providers'])) {
    const parsedProvider = modelsDevProviderSchema.safeParse(rawProvider)
    if (!parsedProvider.success) {
      failures.push({
        entityType: 'provider',
        id: providerKey,
        reason: formatZodError(parsedProvider.error),
      })
      continue
    }

    const offerings: Record<string, ModelsDevOffering> = {}
    for (const [offeringKey, rawOffering] of Object.entries(
      parsedProvider.data.models
    )) {
      const parsedOffering = modelsDevOfferingSchema.safeParse(rawOffering)
      if (!parsedOffering.success) {
        failures.push({
          entityType: 'offering',
          id: `${parsedProvider.data.id}/${offeringKey}`,
          reason: formatZodError(parsedOffering.error),
        })
        continue
      }
      const cleaned = cleanOffering(parsedOffering.data)
      // Preserve trimmed snapshot format if `fast_cost` was already flattened.
      if (
        !cleaned.fast_cost &&
        isPlainRecord(rawOffering) &&
        isPlainRecord(rawOffering['fast_cost'])
      ) {
        const parsedFast = modelsDevCostValuesSchema.safeParse(
          rawOffering['fast_cost']
        )
        if (parsedFast.success) {
          cleaned.fast_cost = cleanCostValues(parsedFast.data)
        }
      }
      offerings[offeringKey] = cleaned
    }

    const providerEntry: ModelsDevProvider = {
      id: parsedProvider.data.id,
      name: parsedProvider.data.name,
      env: [...parsedProvider.data.env],
      models: offerings,
    }
    if (parsedProvider.data.npm !== undefined)
      providerEntry.npm = parsedProvider.data.npm
    if (parsedProvider.data.api !== undefined)
      providerEntry.api = parsedProvider.data.api
    if (parsedProvider.data.doc !== undefined)
      providerEntry.doc = parsedProvider.data.doc

    providers[parsedProvider.data.id] = providerEntry
  }

  for (const [modelKey, rawModel] of Object.entries(body['models'])) {
    const parsedModel = modelsDevCanonicalModelSchema.safeParse(rawModel)
    if (!parsedModel.success) {
      failures.push({
        entityType: 'model',
        id: modelKey,
        reason: formatZodError(parsedModel.error),
      })
      continue
    }
    const slash = parsedModel.data.id.indexOf('/')
    if (slash <= 0 || slash === parsedModel.data.id.length - 1) {
      failures.push({
        entityType: 'model',
        id: modelKey,
        reason: `Canonical model id "${parsedModel.data.id}" must be "<lab>/<model>"`,
      })
      continue
    }
    models[parsedModel.data.id] = cleanCanonicalModel(parsedModel.data)
  }

  return { providers, models, failures }
}

export async function fetchModelsDevCatalog(options?: {
  etag?: string | null
  fetcher?: typeof fetch
  url?: string
}): Promise<ModelsDevFetchResult> {
  const result = await fetchGuardedJson({
    url: options?.url ?? MODELS_DEV_CATALOG_URL,
    timeoutMs: MODELS_DEV_FETCH_TIMEOUT_MS,
    maxBytes: MODELS_DEV_MAX_BYTES,
    etag: options?.etag,
    fetcher: options?.fetcher,
  })
  if (result.status === 'not-modified') return { status: 'not-modified' }
  return {
    status: 'ok',
    etag: result.etag,
    contentHash: result.contentHash,
    body: result.body,
  }
}

export type ModelsDevSnapshotPayload = {
  generatedAt: string
  providers: Record<string, ModelsDevProvider>
  models: Record<string, ModelsDevCanonicalModel>
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      const next = value[key]
      if (next !== undefined) out[key] = sortKeysDeep(next)
    }
    return out
  }
  return value
}

export function buildModelsDevSnapshot(
  body: unknown,
  generatedAt: string = new Date().toISOString()
): { snapshot: ModelsDevSnapshotPayload; failures: ModelsDevParseFailure[] } {
  const parsed = parseModelsDevCatalog(body)
  const snapshot = sortKeysDeep({
    generatedAt,
    providers: parsed.providers,
    models: parsed.models,
  }) as ModelsDevSnapshotPayload
  return { snapshot, failures: parsed.failures }
}
