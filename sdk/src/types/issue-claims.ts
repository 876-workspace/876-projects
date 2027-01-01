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
  /** On an independent orchestrator's claim: the session that launched it. */
  launchedBySessionId: z.string().optional(),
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

export const DEFECT_CLAIM_FINDINGS = [
  'owned_defect',
  'operational',
  'unverified',
] as const
export type DefectClaimFinding = (typeof DEFECT_CLAIM_FINDINGS)[number]

/** `issue.claim_or_create`: the caller's session claims the open Issue with this fingerprint, or creates and claims one. */
export interface ClaimOrCreateInput {
  /** The caller's own session. */
  sessionId: string
  projectId?: string
  projectKey?: string
  /** From `computeDefectFingerprint`. */
  fingerprint: string
  /** The readable normalized parts of the fingerprint. */
  normalized: string
  title: string
  finding: DefectClaimFinding
  scope?: string[]
  /** One line of evidence; kept as a comment when another session already holds the Issue. */
  evidence: string
  join?: boolean
  repository?: string
  branch?: string
  machineId?: string
  accountLabel?: string
  /** Shown to teammates as the holder name. */
  holderName?: string
}
export const claimOrCreateResultSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('created'),
    issue: z.object({ id: z.string(), identifier: z.string() }),
    claimId: z.string(),
    line: z.string(),
  }),
  z.object({
    outcome: z.literal('claimed'),
    issue: z.object({ id: z.string(), identifier: z.string() }),
    claimId: z.string(),
    line: z.string(),
  }),
  z.object({
    outcome: z.literal('not_recorded'),
    issue: z.null(),
    claimId: z.null(),
    line: z.string(),
  }),
])
export type ClaimOrCreateResult = z.infer<typeof claimOrCreateResultSchema>

/** Where a session works, added to the claims it already holds. */
export interface ClaimLocationInput {
  repository: string
  branch?: string
  machineId?: string
}
export const claimLocationResultSchema = z.object({ claims: z.number() })
export type ClaimLocationResult = z.infer<typeof claimLocationResultSchema>

export interface PathCheckInput {
  /** Repository-relative path being edited. */
  path: string
  repository: string
  branch?: string
  machineId?: string
  /** Hash of the caller's checkout path. */
  checkout?: string
}
const viewedHolderSchema = z.object({
  kind: z.enum(['issue', 'uncommitted']),
  issue: z.string().nullable(),
  holder: z.string(),
  repository: z.string(),
  branch: z.string().nullable(),
  paths: z.array(z.string()),
  ageSeconds: z.number(),
  machine: z.string().optional(),
  account: z.string().optional(),
  harness: z.string().optional(),
  privateMachine: z.boolean(),
  lastSeenSeconds: z.number().optional(),
})
export const pathCheckResultSchema = z.object({
  decision: z.enum(['allow', 'extend', 'block']),
  line: z.string().nullable(),
  holder: viewedHolderSchema.nullable(),
  warnings: z.array(viewedHolderSchema),
})
export type PathCheckResult = z.infer<typeof pathCheckResultSchema>

const pathHolderSchema = z.object({
  kind: z.enum(['issue', 'uncommitted']),
  issueIdentifier: z.string().nullable(),
  executionId: z.string().nullable(),
  parentExecutionId: z.string().nullable(),
  runId: z.string().nullable(),
  ownerUserId: z.string().nullable(),
  ownerName: z.string().nullable(),
  harness: z.string().nullable(),
  accountLabel: z.string().nullable(),
  machineId: z.string().nullable(),
  machineLabel: z.string().nullable(),
  machinePrivate: z.boolean(),
  checkout: z.string().nullable(),
  repository: z.string(),
  branch: z.string().nullable(),
  paths: z.array(z.string()),
  startedAt: z.number(),
  lastSeenAt: z.number(),
})
export const pathIndexSchema = z.object({
  version: z.string(),
  viewerUserId: z.string().nullable(),
  holders: z.array(pathHolderSchema),
})
