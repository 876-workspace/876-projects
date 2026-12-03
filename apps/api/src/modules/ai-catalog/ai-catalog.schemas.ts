import { z } from 'zod'
import {
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  discoveredModelSourceSchema,
  recordDiscoveredHarnessModelsInputSchema,
  type RecordDiscoveredHarnessModelsInput,
} from '@876/projects/ai-runtime'

export {
  recordDiscoveredHarnessModelsInputSchema,
  type RecordDiscoveredHarnessModelsInput,
}

export const catalogParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const catalogEntryParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  key: z.string().trim().min(1).max(AI_MODEL_KEY_MAX),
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
  machine: catalogQueryValue,
  account: catalogQueryValue,
  source: discoveredModelSourceSchema.optional(),
  supportsReasoning: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  starting_after: z.string().trim().min(1).max(200).optional(),
})

export type CatalogListQuery = z.infer<typeof catalogListQuerySchema>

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
