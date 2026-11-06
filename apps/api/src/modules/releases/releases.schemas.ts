import { z } from 'zod'

export const RELEASE_STATUSES = ['planned', 'released', 'archived'] as const
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number]

export const releaseStatusSchema = z.enum(RELEASE_STATUSES)

export const projectReleasesParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const releaseIdParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  releaseId: z.string().trim().min(1),
})

export const listReleasesQuerySchema = z.strictObject({
  status: releaseStatusSchema.optional(),
  starting_after: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const createReleaseBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  status: releaseStatusSchema.optional(),
  startDate: z.number().int().nullable().optional(),
  releaseDate: z.number().int().nullable().optional(),
  releasedAt: z.number().int().nullable().optional(),
})

export const updateReleaseBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    status: releaseStatusSchema.optional(),
    startDate: z.number().int().nullable().optional(),
    releaseDate: z.number().int().nullable().optional(),
    releasedAt: z.number().int().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a release.',
  })

export type CreateReleaseInput = z.infer<typeof createReleaseBodySchema>
export type UpdateReleaseInput = z.infer<typeof updateReleaseBodySchema>
export type ListReleasesQuery = z.infer<typeof listReleasesQuerySchema>
