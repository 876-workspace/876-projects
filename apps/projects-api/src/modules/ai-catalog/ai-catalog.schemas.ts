import { z } from 'zod'

export const catalogParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const resolveAttributionBodySchema = z.strictObject({
  harnessKey: z.string().trim().min(1).max(100).nullable().optional(),
  modelKey: z.string().trim().min(1).max(100).nullable().optional(),
  routeKey: z.string().trim().min(1).max(100).nullable().optional(),
})

export type ResolveAttributionBody = z.infer<
  typeof resolveAttributionBodySchema
>
