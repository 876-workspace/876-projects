import { z } from 'zod'

export const REACTION_SUBJECT_TYPES = [
  'issue_comment',
  'status_update',
  'status_update_comment',
  'discussion_post',
] as const
export const reactionSubjectTypeSchema = z.enum(REACTION_SUBJECT_TYPES)
export type ReactionSubjectType = z.infer<typeof reactionSubjectTypeSchema>

export const reactionSummarySchema = z.object({
  emoji: z.string(),
  count: z.number().int(),
  reactedByMe: z.boolean(),
  /** The first reactors (oldest first), for tooltips. */
  userIds: z.array(z.string()),
})
export type ReactionSummary = z.infer<typeof reactionSummarySchema>

/** Comment, Status Update and Post payloads carry this field. */
export const reactionsFieldSchema = z.array(reactionSummarySchema).optional()

export const reactionListSchema = z.array(reactionSummarySchema)

export const reactionToggleResultSchema = z.object({
  object: z.literal('projects.reaction'),
  subjectType: reactionSubjectTypeSchema,
  subjectId: z.string(),
  emoji: z.string(),
  active: z.boolean(),
  reactions: z.array(reactionSummarySchema),
})
export type ReactionToggleResult = z.infer<typeof reactionToggleResultSchema>

export interface ToggleReactionInput {
  subjectType: ReactionSubjectType
  subjectId: string
  /** A unicode emoji or a `:short_code:`, at most 32 characters. */
  emoji: string
  /** Omit to flip; true or false sets the state idempotently. */
  active?: boolean
}

export interface ListReactionsQuery {
  subjectType: ReactionSubjectType
  subjectId: string
}
