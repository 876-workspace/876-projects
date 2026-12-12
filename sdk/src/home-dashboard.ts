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

export const homeRecentWorkCatalogEntitySchema = z.object({
  key: z.string(),
  name: z.string(),
})

export const homeRecentWorkPersonSchema = z.object({
  userId: z.string(),
  name: z.string(),
  avatar: z.string().nullable(),
})

export const homeRecentWorkSchema = z.object({
  executionId: z.string(),
  /** The report shown for this work: the worker's own when it filed one. */
  reportId: z.string().nullable(),
  /** Null when the session ran without a real Issue. */
  issueIdentifier: z.string().nullable(),
  issueSummary: z.string().nullable(),
  projectKey: z.string(),
  title: z.string(),
  harness: homeRecentWorkCatalogEntitySchema.nullable(),
  model: homeRecentWorkCatalogEntitySchema.nullable(),
  person: homeRecentWorkPersonSchema.nullable(),
  /** False when 876 wrote the only report because the worker filed none. */
  ownReport: z.boolean(),
  changedPaths: z.array(z.string()),
  changedPathCount: count,
  finishedAt: z.number().int().nonnegative(),
})
export type HomeRecentWork = z.infer<typeof homeRecentWorkSchema>


export const completedScopeSchema = z.enum(['everyone', 'projects', 'mine'])
export type CompletedScope = z.infer<typeof completedScopeSchema>

const closedIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  completedAt: count,
})

const closerSchema = z.discriminatedUnion('kind', [
  homeRecentWorkPersonSchema.extend({ kind: z.literal('person') }),
  z.object({
    kind: z.literal('agent'),
    model: homeRecentWorkCatalogEntitySchema,
    harness: homeRecentWorkCatalogEntitySchema.nullable(),
  }),
])

export const recentlyCompletedSchema = z.object({
  windowSeconds: z.literal(86400),
  scope: completedScopeSchema,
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
  recentWork: z.object({
    items: z.array(homeRecentWorkSchema),
  }),
})
export type HomeDashboard = z.infer<typeof homeDashboardSchema>

export const homeDashboardQuerySchema = z.object({
  assigneeUserId: z.string().trim().min(1),
  completedScope: completedScopeSchema.default('everyone'),
  includeDelivery: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
})
export type HomeDashboardQuery = Omit<
  z.output<typeof homeDashboardQuerySchema>,
  'completedScope'
> & { completedScope?: CompletedScope }
