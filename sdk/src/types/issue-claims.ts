import { z } from 'zod'

/** Error codes a claim can fail with (HTTP 409). Pass `join: true` (CLI `--join`) to share a claimed Issue. */
export const ISSUE_CLAIM_ERROR_CODES = ['ISSUE_CLAIMED', 'SCOPE_CONFLICT'] as const
export type IssueClaimErrorCode = (typeof ISSUE_CLAIM_ERROR_CODES)[number]

/** One agent session's live hold on an Issue. */
export const issueClaimSchema = z.object({
  id: z.string(),
  issueId: z.string(),
  projectId: z.string(),
  sessionId: z.string(),
  parentSessionId: z.string().nullable(),
  runId: z.string(),
  harness: z.string().nullable(),
  accountLabel: z.string().nullable(),
  machineId: z.string().nullable(),
  scopePaths: z.array(z.string()),
  repository: z.string().nullable(),
  branch: z.string().nullable(),
  joined: z.boolean(),
  startedAt: z.number(),
  lastHeartbeatAt: z.number(),
})
export type IssueClaim = z.infer<typeof issueClaimSchema>

/** A live claim as one line, for the context digest: `PROJ-12 claude on hz-main 14m src/**`. */
export const issueClaimLineSchema = issueClaimSchema.extend({
  issueIdentifier: z.string(),
  line: z.string(),
})
export type IssueClaimLine = z.infer<typeof issueClaimLineSchema>
