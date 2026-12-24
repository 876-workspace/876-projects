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

/** A completed-work view: a fixed one, or one Team's (`team:<teamId>`). */
export const completedScopeSchema = z.union([
  z.enum(['for-you', 'everyone', 'mine', 'projects']),
  z.templateLiteral(['team:', z.string().min(1)]),
])
export type CompletedScope = z.infer<typeof completedScopeSchema>

export const completedScopeOptionSchema = z.object({
  value: completedScopeSchema,
  label: z.string(),
  placement: z.enum(['tab', 'overflow']),
})
export type CompletedScopeOption = z.infer<typeof completedScopeOptionSchema>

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
  z.object({
    ...completedRowBase,
    type: z.literal('goal'),
    goal: goalRefSchema,
    issueCount: count,
  }),
  z.object({
    ...completedRowBase,
    type: z.literal('release'),
    releaseId: z.string(),
    name: z.string(),
    version: z.string(),
  }),
])

export const recentlyCompletedSchema = z.object({
  /** 24 hours, widened to 7 days when the day is too quiet to fill the card. */
  windowSeconds: z.union([z.literal(86400), z.literal(604800)]),
  scope: completedScopeSchema,
  /** The views this viewer may pick, in order. The first is their default. */
  scopes: z.array(completedScopeOptionSchema),
  counts: z.object({
    issues: count,
    goals: count,
    releases: count,
    agents: count,
    people: count,
  }),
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
  /** Left out, the server picks the viewer's default view. */
  completedScope: completedScopeSchema.optional(),
})
export type HomeDashboardQuery = z.output<typeof homeDashboardQuerySchema>
