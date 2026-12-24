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

const closerSchema = z.discriminatedUnion('kind', [
  homeCloserPersonSchema.extend({ kind: z.literal('person') }),
  z.object({
    kind: z.literal('agent'),
    model: homeCloserCatalogEntitySchema,
    harness: homeCloserCatalogEntitySchema.nullable(),
  }),
])

export const recentlyCompletedSchema = z.object({
  windowSeconds: z.literal(86400),
  scope: completedScopeSchema,
  /** The views this viewer may pick, in order. The first is their default. */
  scopes: z.array(completedScopeOptionSchema),
  counts: z.object({ total: count, agents: count, people: count }),
  rows: z
    .array(
      z.object({
        kind: z.enum(['issue', 'group']),
        actor: closerSchema.nullable(),
        project: homeDashboardProjectSummarySchema
          .pick({ id: true, key: true, name: true })
          .nullable(),
        completedAt: count,
        count,
        issues: z.array(closedIssueSchema).min(1),
      })
    )
    .max(5),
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
