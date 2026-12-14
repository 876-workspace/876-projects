import { z } from 'zod'

export const PROJECT_UPDATE_DIGEST_KEY = 'updates.weekly-digest'
export const statusUpdateFeedSubjectSchema = z.enum(['project', 'initiative'])
const ref = z.string().trim().min(1).max(128)

export const statusUpdateFeedQuerySchema = z.strictObject({
  mode: z.enum(['following', 'recent']).default('recent'),
  teamId: ref.optional(),
  projectId: ref.optional(),
  health: z.enum(['on-track', 'at-risk', 'off-track']).optional(),
  after: z.string().max(96).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const statusUpdateFeedItemSchema = z.strictObject({
  id: ref,
  subjectId: ref,
  subjectType: statusUpdateFeedSubjectSchema,
  subjectName: z.string(),
  health: z.string(),
  excerpt: z.string(),
  publishedAt: z.number().int(),
  followed: z.boolean(),
  directlyFollowed: z.boolean(),
})
export const statusUpdateFeedPageSchema = z.strictObject({
  items: z.array(statusUpdateFeedItemSchema),
  next: z.string().nullable(),
})
export const statusUpdateFeedChangeSchema = z.strictObject({
  subjectType: statusUpdateFeedSubjectSchema,
  subjectId: ref,
  following: z.boolean(),
})
export const statusUpdateFeedArticleSchema = statusUpdateFeedItemSchema.extend({
  body: z.string(),
  contentFormat: z.string(),
})
export type StatusUpdateFeedQuery = z.infer<typeof statusUpdateFeedQuerySchema>
export type StatusUpdateFeedItem = z.infer<typeof statusUpdateFeedItemSchema>
export type StatusUpdateFeedChange = z.infer<
  typeof statusUpdateFeedChangeSchema
>
export type StatusUpdateFeedArticle = z.infer<
  typeof statusUpdateFeedArticleSchema
>
