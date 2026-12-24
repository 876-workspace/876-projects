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

export const homeCloserCatalogEntitySchema = z.object({
  key: z.string(),
  name: z.string(),
})

export const homeCloserPersonSchema = z.object({
  userId: z.string(),
  name: z.string(),
  avatar: z.string().nullable(),
})

export const completedScopeSchema = z.enum(['everyone', 'projects', 'mine'])
export type CompletedScope = z.infer<typeof completedScopeSchema>

const closedIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  completedAt: count,
})

const attributionSchema = z.object({
  people: z.array(homeCloserPersonSchema).max(3),
  peopleCount: count,
  models: z.array(homeCloserCatalogEntitySchema).max(3),
  modelCount: count,
  team: z
    .object({
      id: z.string(),
      name: z.string(),
      icon: z.string().nullable(),
      color: z.string().nullable(),
    })
    .nullable(),
  teamCount: count,
})

const completedProjectSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  identity: projectIdentitySchema.optional(),
})

const goalRefSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
})

const completedRowBase = {
  key: z.string(),
  project: completedProjectSchema.nullable(),
  completedAt: count,
  attribution: attributionSchema,
}

export const completedRowSchema = z.discriminatedUnion('type', [
  z.object({
    ...completedRowBase,
    type: z.literal('issue'),
    issue: closedIssueSchema,
  }),
  z.object({
    ...completedRowBase,
    type: z.literal('rollup'),
    goal: goalRefSchema.nullable(),
    count,
    issues: z.array(closedIssueSchema).min(3).max(10),
  }),
])

export const recentlyCompletedSchema = z.object({
  windowSeconds: z.literal(86400),
  scope: completedScopeSchema,
  counts: z.object({ issues: count, agents: count, people: count }),
  rows: z.array(completedRowSchema).max(5),
})
export type RecentlyCompleted = z.infer<typeof recentlyCompletedSchema>

export const homeDashboardSchema = z.object({
  object: z.literal('projects.home-dashboard'),
  generatedAt: z.number().int().nonnegative(),
  summary: z.object({
    mine: count,
    open: count,
    dueSoon: count,
  }),
  recentlyCompleted: recentlyCompletedSchema,
  myIssues: z.array(homeDashboardIssueSummarySchema),
  projects: z.array(homeDashboardProjectSummarySchema),
})
export type HomeDashboard = z.infer<typeof homeDashboardSchema>

export const homeDashboardQuerySchema = z.object({
  assigneeUserId: z.string().trim().min(1),
  completedScope: completedScopeSchema.default('everyone'),
})
export type HomeDashboardQuery = Omit<
  z.output<typeof homeDashboardQuerySchema>,
  'completedScope'
> & { completedScope?: CompletedScope }
