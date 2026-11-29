import { brandingSchema, brandingUpdateSchema } from '../../core/lib/branding/index.js'
import { z } from 'zod'
import type { Branding } from './branding.js'

export const brandingUpdateBodySchema = brandingUpdateSchema
export const brandingResourceSchema = z.strictObject({
  object: z.literal('branding'),
  ...brandingSchema.shape,
  updatedAt: z.number().int().nullable(),
}) satisfies z.ZodType<Branding>
