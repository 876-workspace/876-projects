import { z } from 'zod'

/**
 * Contracts for the Project Runs and Verification tabs. Both are read-only
 * roll-ups derived from Runs, Executions, checks and acceptance criteria.
 */

const pullRequestSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string().nullable(),
  url: z.string(),
  state: z.string(),
  draft: z.boolean(),
  checksState: z.string(),
  reviewState: z.string(),
})

const executionSchema = z.object({
  id: z.string(),
  agentKey: z.string().nullable(),
  actorKind: z.string(),
  harnessKey: z.string().nullable(),
  status: z.string(),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  exitReason: z.string().nullable(),
})

const runItemSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  summary: z.string().nullable(),
  status: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    teamId: z.string().nullable(),
    teamName: z.string().nullable(),
    teamKey: z.string().nullable(),
  }),
  latestExecution: executionSchema.nullable(),
  executions: z.array(executionSchema),
  pullRequests: z.array(pullRequestSchema),
  verificationsCount: z.number().int(),
  failedVerificationsCount: z.number().int(),
})

export const projectRunsRollupSchema = z.object({
  object: z.literal('projects.project-runs'),
  truncated: z.boolean(),
  active: z.array(runItemSchema),
  needsAttention: z.array(runItemSchema),
  completed: z.array(runItemSchema),
  availableTeams: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  availableAgents: z.array(z.string()),
  availableIssues: z.array(
    z.object({ id: z.string(), identifier: z.string(), title: z.string() })
  ),
})
export type ProjectRunsGrouped = z.infer<typeof projectRunsRollupSchema>
export type ProjectRunItem = z.infer<typeof runItemSchema>
export type ProjectRunPullRequest = z.infer<typeof pullRequestSchema>
export type ProjectRunExecution = z.infer<typeof executionSchema>

export const projectRunsRollupQuerySchema = z.object({
  team: z.string().min(1).max(100).optional(),
  issue: z.string().min(1).max(100).optional(),
  agent: z.string().min(1).max(100).optional(),
})
export type ProjectRunsRollupQuery = z.infer<
  typeof projectRunsRollupQuerySchema
>

const verificationStatusSchema = z.enum([
  'passed',
  'pending',
  'failed',
  'waived',
  'skipped',
])

export const verificationTraceRowSchema = z.object({
  id: z.string(),
  kind: z.enum(['criterion', 'check']),
  title: z.string(),
  status: verificationStatusSchema,
  friendlyStatus: z.enum([
    'Verified',
    'Pending',
    'Failed',
    'Waived',
    'Not applicable',
  ]),
  isGitHubEvidence: z.boolean(),
  externalUrl: z.string().nullable(),
  criterion: z.object({ id: z.string(), description: z.string() }).nullable(),
  issue: z
    .object({ id: z.string(), identifier: z.string(), title: z.string() })
    .nullable(),
  run: z
    .object({
      id: z.string(),
      number: z.number().int(),
      title: z.string(),
      status: z.string(),
    })
    .nullable(),
  check: z
    .object({
      id: z.string(),
      name: z.string(),
      command: z.string().nullable(),
      durationMs: z.number().nullable(),
    })
    .nullable(),
  runTrace: z.enum(['approximate', 'exact', 'none']),
  updatedAt: z.number(),
})
export type VerificationTraceRow = z.infer<typeof verificationTraceRowSchema>

export const projectVerificationRollupSchema = z.object({
  object: z.literal('projects.project-verification'),
  counts: z.object({
    verified: z.number().int(),
    pending: z.number().int(),
    failed: z.number().int(),
    waived: z.number().int(),
  }),
  truncated: z.boolean(),
  rows: z.array(verificationTraceRowSchema),
  byBucket: z.object({
    verified: z.array(verificationTraceRowSchema),
    pending: z.array(verificationTraceRowSchema),
    failed: z.array(verificationTraceRowSchema),
    waived: z.array(verificationTraceRowSchema),
  }),
})
export type ProjectVerificationData = z.infer<
  typeof projectVerificationRollupSchema
>
