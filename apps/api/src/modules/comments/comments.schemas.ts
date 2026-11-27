import { z } from 'zod'

export const commentActorTypeSchema = z.enum([
  'user',
  'agent',
  'system',
  'integration',
  'untrusted-external',
])

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const issueParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

export const commentParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
  commentId: z.string().trim().min(1),
})

export const listCommentsQuerySchema = z
  .strictObject({
    order: z.enum(['oldest', 'newest']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    starting_after: z.string().trim().min(1).optional(),
    ending_before: z.string().trim().min(1).optional(),
  })
  .refine((query) => !(query.starting_after && query.ending_before), {
    message: 'starting_after and ending_before are mutually exclusive',
  })

const commentContentFields = {
  body: z.string().trim().min(1).max(10000).optional(),
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
}

export const createCommentBodySchema = z.strictObject({
  ...commentContentFields,
  authorUserId: z.string().trim().min(1).optional(),
})

export const updateCommentBodySchema = z.strictObject({
  ...commentContentFields,
})

export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>
export type CreateCommentBody = z.infer<typeof createCommentBodySchema>
export type UpdateCommentBody = z.infer<typeof updateCommentBodySchema>

export const commentVisibilityBodySchema = z.strictObject({
  clientVisible: z.boolean(),
})

export type CommentVisibilityBody = z.infer<typeof commentVisibilityBodySchema>
