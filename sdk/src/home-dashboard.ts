import { z } from 'zod'
import { projectIdentitySchema } from './project-identity.js'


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
  identity: projectIdentitySchema.optional(),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  status: z.enum(['planned', 'active', 'paused', 'completed', 'canceled']),
  targetDate: z.number().nullable(),
  updatedAt: z.number(),
})
export type HomeDashboardProjectSummary = z.infer<
  typeof homeDashboardProjectSummarySchema
>

export const HOME_RECENT_WORK_OUTCOMES = [
  'completed',
  'partial',
  'failed',
  'cancelled',
  'killed',
] as const
export const homeRecentWorkSchema = z.object({
  executionId: z.string(),
  /** The report shown for this work: the worker's own when it filed one. */
  reportId: z.string().nullable(),
  issueIdentifier: z.string(),
  projectKey: z.string(),
  title: z.string(),
  outcome: z.enum(HOME_RECENT_WORK_OUTCOMES),
  /** Why a killed worker was killed, such as `memory`. */
  outcomeDetail: z.string().nullable(),
  worker: z.string().nullable(),
  /** False when 876 wrote the only report because the worker filed none. */
  ownReport: z.boolean(),
  summary: z.string(),
  changedPaths: z.array(z.string()),
  changedPathCount: count,
  finishedAt: z.number().int().nonnegative(),
})
export type HomeRecentWork = z.infer<typeof homeRecentWorkSchema>

export const homeDashboardSchema = z.object({
  object: z.literal('projects.home-dashboard'),
  generatedAt: z.number().int().nonnegative(),
  summary: z.object({
    mine: count,
    open: count,
    dueSoon: count,
  }),
  myIssues: z.array(homeDashboardIssueSummarySchema),
  projects: z.array(homeDashboardProjectSummarySchema),
  recentWork: z.object({
    items: z.array(homeRecentWorkSchema),
    /** Workers cancelled while queued; they never ran, so they get no row. */
    cancelledBeforeStart: count,
  }),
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
