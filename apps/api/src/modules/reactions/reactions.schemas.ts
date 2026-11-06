import { z } from 'zod'

export const REACTION_SUBJECT_TYPES = [
  'issue_comment',
  'status_update',
  'status_update_comment',
  'discussion_post',
] as const

export type ReactionSubjectType = (typeof REACTION_SUBJECT_TYPES)[number]

export const EMOJI_MAX_LENGTH = 32

// A short code (":thumbsup:") or 1-16 emoji code points (ZWJ sequences, skin
// tones and flags included) containing at least one pictographic symbol.
const EMOJI_PATTERN =
  /^(?:(?=.*[\p{Extended_Pictographic}\p{Regional_Indicator}])[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️]{1,16}|:[a-z0-9_+-]{1,30}:)$/u

export const emojiSchema = z
  .string()
  .trim()
  .min(1)
  .max(EMOJI_MAX_LENGTH)
  .regex(EMOJI_PATTERN, 'Expected an emoji or a :short_code:')

export const reactionSubjectTypeSchema = z.enum(REACTION_SUBJECT_TYPES)

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const toggleReactionBodySchema = z.strictObject({
  subjectType: reactionSubjectTypeSchema,
  subjectId: z.string().trim().min(1),
  emoji: emojiSchema,
  /** Omit to flip; true/false sets the state idempotently. */
  active: z.boolean().optional(),
})

export const listReactionsQuerySchema = z.strictObject({
  subjectType: reactionSubjectTypeSchema,
  subjectId: z.string().trim().min(1),
})

export type ToggleReactionBody = z.infer<typeof toggleReactionBodySchema>
export type ListReactionsQuery = z.infer<typeof listReactionsQuerySchema>
