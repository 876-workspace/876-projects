import { z } from 'zod'
import { projectIdentitySchema } from './project-identity'

import {
  activeDeliveryWorkSchema,
  executionReportSummarySchema,
} from './delivery-provenance-types'
import { activeDeliveryScopeSchema } from './active-delivery-scope'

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
  liveRunCount: count,
  activeExecutionCount: count,
})
export type HomeDashboardProjectSummary = z.infer<
  typeof homeDashboardProjectSummarySchema
>

export const homeDashboardSchema = z.object({
  object: z.literal('projects.home-dashboard'),
  generatedAt: z.number().int().nonnegative(),
  summary: z.object({
    mine: count,
    open: count,
    activeRuns: count,
    activeExecutions: count,
    dueSoon: count,
    liveScopes: count.optional(),
    liveAgents: count.optional(),
  }),
  liveNow: z.array(activeDeliveryWorkSchema),
  liveNowHasMore: z.boolean(),
  liveScopes: z.array(activeDeliveryScopeSchema).default([]),
  liveScopesHasMore: z.boolean().default(false),
  myIssues: z.array(homeDashboardIssueSummarySchema),
  projects: z.array(homeDashboardProjectSummarySchema),
  recentReports: z.array(executionReportSummarySchema),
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
