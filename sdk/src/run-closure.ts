import { z } from 'zod'

/** A Run the server closed because nothing was left to do on it. */
export const closedRunSchema = z.object({
  id: z.string(),
  result: z.enum(['completed', 'canceled']),
})
export type ClosedRun = z.infer<typeof closedRunSchema>

/**
 * One open Run and what closing it did, or with `dryRun` would do. `ids` names
 * what holds an open Run: Issues, sessions or Briefs, the kinds of completion
 * blockers, or the code of a refused write.
 */
export const closeFinishedRunOutcomeSchema = z.object({
  runId: z.string(),
  issueId: z.string(),
  issueKey: z.string(),
  action: z.enum(['completed', 'canceled', 'open']),
  reason: z
    .enum([
      'issue-open',
      'session-running',
      'brief-open',
      'completion-blocked',
      'refused',
    ])
    .optional(),
  ids: z.array(z.string()),
})
export type CloseFinishedRunOutcome = z.infer<
  typeof closeFinishedRunOutcomeSchema
>

export const closeFinishedRunsResultSchema = z.object({
  runs: z.array(closeFinishedRunOutcomeSchema),
  /** Pass as `cursor` for the next page; null on the last one. */
  nextCursor: z.string().nullable(),
})
export type CloseFinishedRunsResult = z.infer<
  typeof closeFinishedRunsResultSchema
>

export type CloseFinishedRunsInput = {
  dryRun?: boolean
  limit?: number
  cursor?: string
}
