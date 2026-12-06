import { z } from 'zod'
import { fetchGuardedJson } from './catalog-fetch.js'

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models'
export const OPENROUTER_FETCH_TIMEOUT_MS = 30_000
export const OPENROUTER_MAX_BYTES = 32 * 1024 * 1024

const openRouterArchitectureSchema = z.looseObject({
  input_modalities: z.array(z.string()).nullable().optional(),
  output_modalities: z.array(z.string()).nullable().optional(),
})

const openRouterTopProviderSchema = z.looseObject({
  context_length: z.number().nullable().optional(),
  max_completion_tokens: z.number().nullable().optional(),
})

const openRouterReasoningSchema = z.looseObject({
  mandatory: z.boolean().nullable().optional(),
  supported_efforts: z.array(z.string()).nullable().optional(),
  default_effort: z.string().nullable().optional(),
})

export const openRouterModelSchema = z.looseObject({
  id: z.string().min(1),
  canonical_slug: z.string().min(1).nullable().optional(),
  hugging_face_id: z.string().nullable().optional(),
  is_open_weight: z.boolean().nullable().optional(),
  name: z.string().min(1),
  created: z.number().nullable().optional(),
  description: z.string().nullable().optional(),
  context_length: z.number().nullable().optional(),
  architecture: openRouterArchitectureSchema.nullable().optional(),
  top_provider: openRouterTopProviderSchema.nullable().optional(),
  pricing: z.record(z.string(), z.unknown()).nullable().optional(),
  supported_parameters: z.array(z.string()).nullable().optional(),
  reasoning: openRouterReasoningSchema.nullable().optional(),
  expiration_date: z.string().nullable().optional(),
  knowledge_cutoff: z.string().nullable().optional(),
})

export type OpenRouterModel = {
  id: string
  canonical_slug: string | null
  hugging_face_id: string | null
  is_open_weight: boolean | null
  name: string
  created: number | null
  description: string | null
  context_length: number | null
  architecture: {
    input_modalities: string[]
    output_modalities: string[]
  } | null
  top_provider: {
    context_length: number | null
    max_completion_tokens: number | null
  } | null
  pricing: Record<string, unknown> | null
  supported_parameters: string[]
  reasoning: {
    mandatory: boolean | null
    supported_efforts: string[]
    default_effort: string | null
  } | null
  expiration_date: string | null
  knowledge_cutoff: string | null
}

export type OpenRouterParseFailure = {
  entityType: 'model'
  id: string
  reason: string
}

export type ParsedOpenRouterCatalog = {
  models: OpenRouterModel[]
  failures: OpenRouterParseFailure[]
}

export type OpenRouterFetchResult = {
  status: 'ok'
  contentHash: string
  body: unknown
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ')
}

function cleanOpenRouterModel(
  raw: z.infer<typeof openRouterModelSchema>
): OpenRouterModel {
  return {
    id: raw.id,
    canonical_slug: raw.canonical_slug?.trim() || null,
    hugging_face_id: raw.hugging_face_id?.trim() || null,
    is_open_weight:
      typeof raw.is_open_weight === 'boolean' ? raw.is_open_weight : null,
    name: raw.name,
    created:
      typeof raw.created === 'number' && Number.isFinite(raw.created)
        ? raw.created
        : null,
    description: raw.description?.trim() ? raw.description.trim() : null,
    context_length:
      typeof raw.context_length === 'number' &&
      Number.isFinite(raw.context_length)
        ? raw.context_length
        : null,
    architecture: raw.architecture
      ? {
          input_modalities: [...(raw.architecture.input_modalities ?? [])],
          output_modalities: [...(raw.architecture.output_modalities ?? [])],
        }
      : null,
    top_provider: raw.top_provider
      ? {
          context_length:
            typeof raw.top_provider.context_length === 'number' &&
            Number.isFinite(raw.top_provider.context_length)
              ? raw.top_provider.context_length
              : null,
          max_completion_tokens:
            typeof raw.top_provider.max_completion_tokens === 'number' &&
            Number.isFinite(raw.top_provider.max_completion_tokens)
              ? raw.top_provider.max_completion_tokens
              : null,
        }
      : null,
    pricing: raw.pricing ? { ...raw.pricing } : null,
    supported_parameters: [...(raw.supported_parameters ?? [])],
    reasoning: raw.reasoning
      ? {
          mandatory:
            typeof raw.reasoning.mandatory === 'boolean'
              ? raw.reasoning.mandatory
              : null,
          supported_efforts: [...(raw.reasoning.supported_efforts ?? [])],
          default_effort: raw.reasoning.default_effort?.trim() || null,
        }
      : null,
    expiration_date: raw.expiration_date?.trim() || null,
    knowledge_cutoff: raw.knowledge_cutoff?.trim() || null,
  }
}

export function parseOpenRouterCatalog(body: unknown): ParsedOpenRouterCatalog {
  if (!isPlainRecord(body) || !Array.isArray(body['data'])) {
    throw new Error(
      'Invalid OpenRouter catalog payload: expected { data: [...] } object'
    )
  }

  const models: OpenRouterModel[] = []
  const failures: OpenRouterParseFailure[] = []

  for (let index = 0; index < body['data'].length; index += 1) {
    const rawEntry = body['data'][index]
    const parsed = openRouterModelSchema.safeParse(rawEntry)
    if (!parsed.success) {
      const id =
        isPlainRecord(rawEntry) && typeof rawEntry['id'] === 'string'
          ? rawEntry['id']
          : `[${index}]`
      failures.push({
        entityType: 'model',
        id,
        reason: formatZodError(parsed.error),
      })
      continue
    }

    const slash = parsed.data.id.indexOf('/')
    if (slash <= 0 || slash === parsed.data.id.length - 1) {
      failures.push({
        entityType: 'model',
        id: parsed.data.id,
        reason: `OpenRouter model id "${parsed.data.id}" must be "<author>/<model>"`,
      })
      continue
    }

    models.push(cleanOpenRouterModel(parsed.data))
  }

  return { models, failures }
}

export async function fetchOpenRouterCatalog(options?: {
  fetcher?: typeof fetch
  url?: string
}): Promise<OpenRouterFetchResult> {
  const result = await fetchGuardedJson({
    url: options?.url ?? OPENROUTER_MODELS_URL,
    timeoutMs: OPENROUTER_FETCH_TIMEOUT_MS,
    maxBytes: OPENROUTER_MAX_BYTES,
    fetcher: options?.fetcher,
  })
  if (result.status !== 'ok') {
    throw new Error('Unexpected 304 response from OpenRouter')
  }
  return {
    status: 'ok',
    contentHash: result.contentHash,
    body: result.body,
  }
}
