import { z } from 'zod'
import {
  planArtifactCreateSchema,
  planArtifactUploadOpenSchema,
  planArtifactVersionCreateSchema,
} from '@876/projects/contracts'

export const artifactParamsSchema = z.strictObject({
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  artifactRef: z.string().min(1),
})

export const artifactVersionParamsSchema = artifactParamsSchema.extend({
  versionRef: z.string().regex(/^\d+$/, 'Expected a version number.'),
})

export const artifactQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  starting_after: z.string().min(1).optional(),
})

export const artifactCreateBodySchema = planArtifactCreateSchema
export const artifactUploadBodySchema = planArtifactUploadOpenSchema
export const artifactVersionBodySchema = planArtifactVersionCreateSchema
