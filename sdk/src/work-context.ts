import { z } from 'zod'

/** Lives here, not in types.ts, to avoid an import cycle between the two. */
export const briefScopeOverlapSchema = z.object({
  briefId: z.string(),
  briefKey: z.string(),
  title: z.string(),
  phaseNumber: z.number().int().optional(),
  paths: z.array(z.string()),
})
export type BriefScopeOverlap = z.infer<typeof briefScopeOverlapSchema>

/** Compact records a successor reads to continue Plan or phase work. */
export const compactDecisionSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.string(),
  status: z.string(),
  scope: z.enum(['run', 'plan', 'phase']),
  /** True for accepted decisions, which a successor must follow. */
  binding: z.boolean(),
  bodyMarkdown: z.string(),
})
export type CompactDecision = z.infer<typeof compactDecisionSchema>

export const compactPhaseNoteSchema = z.object({
  id: z.string(),
  kind: z.string(),
  bodyMarkdown: z.string(),
  briefRevision: z.number().int().positive().nullable().optional(),
  resolvedAt: z.number().nullable().optional(),
  authorExecutionId: z.string().nullable(),
  authorUserId: z.string().nullable(),
  createdAt: z.number(),
})
export type CompactPhaseNote = z.infer<typeof compactPhaseNoteSchema>

export const compactAttemptSchema = z.object({
  executionId: z.string(),
  runId: z.string(),
  briefId: z.string().nullable(),
  briefTitle: z.string().nullable(),
  role: z.string(),
  harness: z.string().nullable(),
  status: z.string(),
  outcome: z.string().nullable(),
  endReason: z.string().nullable(),
  reportSummary: z.string().nullable(),
  accepted: z.boolean(),
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
})
export type CompactAttempt = z.infer<typeof compactAttemptSchema>

/** The bounded `phase` section of projects_context. */
export const briefPhaseContextSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  name: z.string(),
  title: z.string(),
  objectiveMarkdown: z.string(),
  status: z.string(),
  issues: z.array(
    z.object({ id: z.string(), identifier: z.string(), title: z.string() })
  ),
  decisions: z.array(compactDecisionSchema),
  notes: z.array(compactPhaseNoteSchema),
  attempts: z.array(compactAttemptSchema),
  verifyNotice: z.string(),
})
export type BriefPhaseContext = z.infer<typeof briefPhaseContextSchema>

export const planCoordinatorEntrySchema = z.object({
  id: z.string(),
  planId: z.string(),
  executionId: z.string().nullable(),
  userId: z.string().nullable(),
  reason: z.string(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
})
export type PlanCoordinatorEntry = z.infer<typeof planCoordinatorEntrySchema>

export const planCoordinatorSummarySchema = z.object({
  current: planCoordinatorEntrySchema.nullable(),
  recentChanges: z.array(planCoordinatorEntrySchema),
})
export type PlanCoordinatorSummary = z.infer<
  typeof planCoordinatorSummarySchema
>

export const workContextSchema = z.object({
  object: z.literal('projects.work-context'),
  plan: z.object({
    id: z.string(),
    projectId: z.string(),
    title: z.string(),
    summary: z.string().nullable(),
  }),
  focusPhaseId: z.string().nullable(),
  phases: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      name: z.string(),
      title: z.string(),
      status: z.string(),
      objectiveMarkdown: z.string(),
      issueIds: z.array(z.string()),
      issues: z
        .array(
          z.object({
            id: z.string(),
            identifier: z.string(),
            title: z.string(),
          })
        )
        .default([]),
      currentBrief: z
        .object({
          id: z.string(),
          title: z.string(),
          status: z.string(),
          runId: z.string().nullable(),
        })
        .nullable(),
      latestNote: compactPhaseNoteSchema.nullable(),
      needsSuccessor: z.boolean(),
      /** Its Decisions: made in the phase, or naming it. */
      decisions: z
        .array(
          z.object({
            id: z.string(),
            number: z.number().int().nullable(),
            displayId: z.string().nullable(),
            title: z.string(),
            status: z.string(),
            /** An open question: stored as proposed, and it holds the phase back. */
            open: z.boolean().default(false),
          })
        )
        .default([]),
      overlaps: z.array(briefScopeOverlapSchema).default([]),
      sessions: z.array(
        z.object({
          executionId: z.string(),
          title: z.string().nullable(),
          harness: z.string().nullable(),
          status: z.string(),
          live: z.boolean(),
        })
      ),
    })
  ),
  decisions: z.array(compactDecisionSchema),
  reviewObligations: z.array(compactAttemptSchema),
  coordinator: planCoordinatorSummarySchema,
  verifyNotice: z.string(),
  markdown: z.string(),
})
export type WorkContext = z.infer<typeof workContextSchema>

export type ClaimPlanCoordinatorInput = {
  executionId: string
  reason: string
}
