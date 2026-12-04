import { savedReportDisplaySchema } from '@876/projects/reports'
import {
  RESOURCE_PIN_INTERNAL_TARGET_TYPES,
  SAVED_VIEW_SCOPE_TYPES,
  SAVED_VIEW_SUBJECT_TYPES,
  STATUS_UPDATE_HEALTHS,
  STATUS_UPDATE_SOURCES,
  savedDashboardDisplayShapeSchema,
  savedViewDisplaySchema,
} from '@876/projects/contracts'
import { z } from 'zod'

const id = z.string().trim().min(1)

/**
 * Project and Initiative routes share these controllers. The router stores
 * its subject type in `res.locals`; the id arrives as `projectId` or
 * `initiativeId` and is normalised to `projectId` (the subject reference).
 */
export const projectParamsSchema = z.strictObject({
  organizationId: id,
  projectId: id,
})
export const updateParamsSchema = projectParamsSchema.extend({
  updateId: id,
})
export const updateCommentParamsSchema = updateParamsSchema.extend({
  commentId: id,
})
export const pinParamsSchema = projectParamsSchema.extend({ pinId: id })
export const organizationParamsSchema = z.strictObject({ organizationId: id })
export const viewParamsSchema = organizationParamsSchema.extend({
  viewId: id,
})

const richContent = {
  body: z.string().max(20000).optional(),
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
}

export const listPageQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: id.optional(),
})

export const listUpdatesQuerySchema = listPageQuerySchema.extend({
  drafts: z.enum(['true', 'false']).optional(),
})

export const getDraftContextQuerySchema = z.strictObject({
  since: z.coerce.number().int().min(0).optional(),
})

export const createStatusUpdateBodySchema = z.strictObject({
  health: z.enum(STATUS_UPDATE_HEALTHS),
  ...richContent,
  source: z.enum(STATUS_UPDATE_SOURCES).optional(),
  requestId: z.string().uuid().optional(),
  authorUserId: id.optional(),
  authorExecutionId: id.optional(),
})

export const updateStatusUpdateBodySchema = z
  .strictObject({
    health: z.enum(STATUS_UPDATE_HEALTHS).optional(),
    ...richContent,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one field must be provided',
  })

export const createStatusUpdateCommentBodySchema = z.strictObject({
  ...richContent,
  requestId: z.string().uuid().optional(),
  authorUserId: id.optional(),
  authorExecutionId: id.optional(),
})

const position = z.number().int().min(0).max(1_000_000)
const title = z.string().trim().min(1).max(200)

export const createResourcePinBodySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('external-link'),
    url: z.string().trim().min(1).max(2048),
    title: title.optional(),
    position: position.optional(),
    authorUserId: id.optional(),
    authorExecutionId: id.optional(),
  }),
  z.strictObject({
    kind: z.literal('internal'),
    targetType: z.enum(RESOURCE_PIN_INTERNAL_TARGET_TYPES),
    targetId: id,
    title: title.optional(),
    position: position.optional(),
    authorUserId: id.optional(),
    authorExecutionId: id.optional(),
  }),
])

export const updateResourcePinBodySchema = z
  .strictObject({ title: title.optional(), position: position.optional() })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one field must be provided',
  })

// Which of the shapes applies depends on the subject type; the service checks.
const savedViewBodyDisplaySchema = z.union([
  savedViewDisplaySchema,
  savedReportDisplaySchema,
  savedDashboardDisplayShapeSchema,
])

export const listSavedViewsQuerySchema = z.strictObject({
  subjectType: z.enum(SAVED_VIEW_SUBJECT_TYPES).optional(),
  scopeType: z.enum(SAVED_VIEW_SCOPE_TYPES).optional(),
  scopeId: id.optional(),
})

export const createSavedViewBodySchema = z.strictObject({
  subjectType: z.enum(SAVED_VIEW_SUBJECT_TYPES),
  scopeType: z.enum(SAVED_VIEW_SCOPE_TYPES),
  scopeId: id.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  // Validated per subject type in the service.
  filters: z.unknown(),
  display: savedViewBodyDisplaySchema.optional(),
  position: position.optional(),
  visibility: z.enum(['personal', 'shared']).optional(),
})

export const updateSavedViewBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    filters: z.unknown().optional(),
    display: savedViewBodyDisplaySchema.optional(),
    position: position.optional(),
    visibility: z.enum(['personal', 'shared']).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one field must be provided',
  })

export type ListPageQuery = z.infer<typeof listPageQuerySchema>
export type ListUpdatesQuery = z.infer<typeof listUpdatesQuerySchema>
export type GetDraftContextQuery = z.infer<typeof getDraftContextQuerySchema>
export type CreateStatusUpdateBody = z.infer<
  typeof createStatusUpdateBodySchema
>
export type UpdateStatusUpdateBody = z.infer<
  typeof updateStatusUpdateBodySchema
>
export type CreateStatusUpdateCommentBody = z.infer<
  typeof createStatusUpdateCommentBodySchema
>
export type CreateResourcePinBody = z.infer<typeof createResourcePinBodySchema>
export type UpdateResourcePinBody = z.infer<typeof updateResourcePinBodySchema>
export type ListSavedViewsQuery = z.infer<typeof listSavedViewsQuerySchema>
export type CreateSavedViewBody = z.infer<typeof createSavedViewBodySchema>
export type UpdateSavedViewBody = z.infer<typeof updateSavedViewBodySchema>
