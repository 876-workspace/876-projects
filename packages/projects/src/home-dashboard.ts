import { z } from 'zod'

import { activeDeliveryWorkSchema, agentExecutionReportSummarySchema } from './delivery-provenance-types'

const count = z.number().int().nonnegative()

export const homeDashboardIssueSummarySchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']),
  dueDate: z.number().nullable(),
  startedAt: z.number().nullable(),
  updatedAt: z.number(),
  blocked: z.boolean(),
})
export type HomeDashboardIssueSummary = z.infer<
  typeof homeDashboardIssueSummarySchema
>

export const homeDashboardProjectSummarySchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  status: z.enum(['planned', 'active', 'paused', 'completed', 'canceled']),
  targetDate: z.number().nullable(),
  updatedAt: z.number(),
  liveRunCount: count,
  activeExecutionCount: count,
})
export type HomeDashboardProjectSummary = z.infer<
  typeof homeDashboardProjectSummarySchema
>

export const homeDashboardAttentionItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['blocked-run', 'verification-failure', 'failed-report']),
  issueIdentifier: z.string(),
  issueTitle: z.string(),
  runId: z.string().nullable(),
  runNumber: z.number().int().positive().nullable(),
  title: z.string(),
  summary: z.string(),
})
export type HomeDashboardAttentionItem = z.infer<
  typeof homeDashboardAttentionItemSchema
>

export const homeDashboardSchema = z.object({
  object: z.literal('projects.home-dashboard'),
  generatedAt: z.number().int().nonnegative(),
  summary: z.object({
    mine: count,
    open: count,
    activeRuns: count,
    activeExecutions: count,
    blockedRuns: count,
    verifyingRuns: count,
    dueSoon: count,
  }),
  activeWork: z.array(activeDeliveryWorkSchema),
  activeWorkHasMore: z.boolean(),
  attention: z.array(homeDashboardAttentionItemSchema),
  myIssues: z.array(homeDashboardIssueSummarySchema),
  projects: z.array(homeDashboardProjectSummarySchema),
  recentOutcomes: z.array(agentExecutionReportSummarySchema),
})
export type HomeDashboard = z.infer<typeof homeDashboardSchema>

export const homeDashboardQuerySchema = z.object({
  assigneeUserId: z.string().trim().min(1),
  includeDelivery: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
})
export type HomeDashboardQuery = z.infer<typeof homeDashboardQuerySchema>
