import { z } from 'zod'

import { REPORT_ROUTES } from './pins.js'
import { reportQuerySchema } from './query.js'

export { REPORT_ROUTES }

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const savedReportVisibilitySchema = z.enum(['private', 'organization'])

export const savedReportSchema = z.strictObject({
  object: z.literal('saved-report'),
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  baseReportKey: kebabKeySchema,
  baseReportVersion: z.number().int().positive(),
  config: reportQuerySchema,
  visibility: savedReportVisibilitySchema,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
})

export type SavedReport = z.infer<typeof savedReportSchema>

export const savedReportCreateParamsSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  baseReportKey: kebabKeySchema,
  baseReportVersion: z.number().int().positive(),
  config: reportQuerySchema,
  visibility: savedReportVisibilitySchema.default('private'),
})

export type SavedReportCreateParams = z.infer<
  typeof savedReportCreateParamsSchema
>

export const savedReportUpdateParamsSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    config: reportQuerySchema.optional(),
    visibility: savedReportVisibilitySchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update.')

export type SavedReportUpdateParams = z.infer<
  typeof savedReportUpdateParamsSchema
>
