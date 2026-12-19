import { z } from 'zod'
import {
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  aiLifecycleSchema,
} from '@876/projects/ai-runtime'
import { aiCatalogSearchCapabilitySchema } from '@876/projects/contracts'

export const catalogParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const catalogEntryParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  key: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
})

export const MODEL_PRICES_BATCH_MAX = 100

export const catalogModelPricesQuerySchema = z.strictObject({
  models: z
    .string()
    .trim()
    .min(1)
    .transform((value) =>
      value
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean)
    )
    .pipe(
      z
        .array(z.string().max(AI_MODEL_KEY_MAX))
        .min(1)
        .max(MODEL_PRICES_BATCH_MAX)
    ),
})

export const harnessModelEntryParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1).max(200),
})

const catalogQueryValue = z.string().trim().min(1).max(200).optional()

export const catalogListQuerySchema = z.strictObject({
  q: catalogQueryValue,
  provider: catalogQueryValue,
  organization: catalogQueryValue,
  family: catalogQueryValue,
  lifecycle: catalogQueryValue,
  status: catalogQueryValue,
  kind: catalogQueryValue,
  capability: catalogQueryValue,
  harness: catalogQueryValue,
  route: catalogQueryValue,
  model: catalogQueryValue,
  supportsReasoning: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  starting_after: z.string().trim().min(1).max(200).optional(),
})

export type CatalogListQuery = z.infer<typeof catalogListQuerySchema>

const catalogSearchCapabilitiesParam = z
  .union([
    aiCatalogSearchCapabilitySchema,
    z.array(aiCatalogSearchCapabilitySchema),
  ])
  .transform((value) => (Array.isArray(value) ? value : [value]))
  .optional()

export const catalogSearchQuerySchema = z.strictObject({
  q: z.string().trim().max(200).optional(),
  developer: catalogQueryValue,
  family: catalogQueryValue,
  capability: catalogSearchCapabilitiesParam,
  lifecycle: aiLifecycleSchema.optional(),
  harness: catalogQueryValue,
  limit: z.coerce.number().int().min(1).max(50).optional(),
  starting_after: z.string().trim().min(1).max(500).optional(),
})

export type CatalogSearchQuery = z.infer<typeof catalogSearchQuerySchema>

export const catalogFamiliesQuerySchema = z.strictObject({
  developer: catalogQueryValue,
  parent: catalogQueryValue,
})

export type CatalogFamiliesQuery = z.infer<typeof catalogFamiliesQuerySchema>

export const catalogSearchCursorSchema = z.strictObject({
  d: z.union([z.literal(0), z.literal(1)]),
  u: z.number().int().nonnegative(),
  i: z.union([z.literal(0), z.literal(1)]),
  r: z.number().int().min(0).max(2),
  t: z.number().int().nullable(),
  k: z.string().min(1).max(AI_MODEL_KEY_MAX),
})

export type CatalogSearchCursor = {
  deprecated: boolean
  usage30d: number
  installed: boolean
  matchRank: number
  releasedAt: number | null
  key: string
}

export function encodeCatalogSearchCursor(cursor: CatalogSearchCursor): string {
  const payload = {
    d: cursor.deprecated ? 1 : 0,
    u: cursor.usage30d,
    i: cursor.installed ? 1 : 0,
    r: cursor.matchRank,
    t: cursor.releasedAt,
    k: cursor.key,
  }
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

export function decodeCatalogSearchCursor(
  raw: string
): CatalogSearchCursor | null {
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8')
    const parsed = catalogSearchCursorSchema.safeParse(JSON.parse(json))
    if (!parsed.success) return null
    return {
      deprecated: parsed.data.d === 1,
      usage30d: parsed.data.u,
      installed: parsed.data.i === 1,
      matchRank: parsed.data.r,
      releasedAt: parsed.data.t,
      key: parsed.data.k,
    }
  } catch {
    return null
  }
}

export const resolveAttributionBodySchema = z.strictObject({
  harnessKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_HARNESS_KEY_MAX)
    .nullable()
    .optional(),
  modelKey: z
    .string()
    .trim()
    .min(1)
    .max(AI_MODEL_KEY_MAX)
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

export type ResolveAttributionBody = z.infer<
  typeof resolveAttributionBodySchema
>

export const platformCatalogEntryParamsSchema = z.strictObject({
  key: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
})

export const platformSyncRunsQuerySchema = z.strictObject({
  source: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})

export type PlatformSyncRunsQuery = z.infer<typeof platformSyncRunsQuerySchema>
