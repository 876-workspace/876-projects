/** Next Issue suggestions: ready Issues that unblock the most open work. */
import { z } from 'zod'

export const NEXT_ISSUE_SCOPES = ['project', 'goal', 'user'] as const
/** How many identifiers of the unblocked work a suggestion names. */
export const NEXT_ISSUE_CHAIN_LIMIT = 5
export const NEXT_ISSUE_LIMIT_DEFAULT = 5
export const NEXT_ISSUE_LIMIT_MAX = 20

export const nextIssueSuggestionSchema = z.object({
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    priority: z.string(),
    /** `null` for a workspace Issue that belongs to no Project. */
    projectKey: z.string().nullable(),
  }),
  /** Open Issues held up by this one, directly or transitively. */
  unblocks: z.number().int().positive(),
  /** Identifiers of the unblocked Issues, nearest first. */
  chain: z.array(z.string()).max(NEXT_ISSUE_CHAIN_LIMIT),
  reason: z.string(),
})

export const nextIssueSuggestionsSchema = z.object({
  object: z.literal('projects.next-issue-suggestions'),
  data: z.array(nextIssueSuggestionSchema),
  /** Circular dependencies, each as the identifiers of its Issues. */
  cycles: z.array(z.array(z.string())),
})

export type NextIssueScope = (typeof NEXT_ISSUE_SCOPES)[number]
export type NextIssueSuggestion = z.infer<typeof nextIssueSuggestionSchema>
export type NextIssueSuggestions = z.infer<typeof nextIssueSuggestionsSchema>
export type NextIssuesQuery = {
  scope: NextIssueScope
  id: string
  limit?: number
}
