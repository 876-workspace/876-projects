import {
  softwareBindingInputSchema,
  softwareEntityInputSchema,
  softwareEntityKindSchema,
  softwareReviewStateSchema,
  softwareRelationInputSchema,
  softwareReconcileInputSchema,
  softwareReviewInputSchema,
  softwareBindingReviewInputSchema,
  softwareSeedInputSchema,
  softwareWorkLinkInputSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const entityParamsSchema = projectParamsSchema.extend({
  entityRef: z.string().trim().min(1),
})

export const relationParamsSchema = entityParamsSchema.extend({
  relationId: z.string().trim().min(1),
})

export const listEntitiesQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(160).optional(),
  kind: softwareEntityKindSchema.optional(),
  review_state: softwareReviewStateSchema.optional(),
  parent: z.string().trim().min(1).optional(),
  path: z.string().trim().min(1).max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  starting_after: z.string().trim().min(1).optional(),
})

export const upsertEntityBodySchema = softwareEntityInputSchema
export const seedBodySchema = softwareSeedInputSchema
export const relationBodySchema = softwareRelationInputSchema
export const bindingBodySchema = softwareBindingInputSchema
export const workLinkBodySchema = softwareWorkLinkInputSchema
export const reconcileBodySchema = softwareReconcileInputSchema
export const reviewBodySchema = softwareReviewInputSchema
export const bindingReviewBodySchema = softwareBindingReviewInputSchema
export const changeTourQuerySchema = z.strictObject({
  issue: z.string().min(1),
  run: z.string().min(1).optional(),
})
