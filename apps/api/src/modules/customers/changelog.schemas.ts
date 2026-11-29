import { z } from 'zod'

import { approvalDecisionSchema } from './approvals.schemas.js'

const nonEmptyIdSchema = z.string().trim().min(1).max(191)

export const getEngagementChangelogQuerySchema = z.object({
  projectId: nonEmptyIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type GetEngagementChangelogQueryInput = z.input<
  typeof getEngagementChangelogQuerySchema
>
export type GetEngagementChangelogQuery = z.output<
  typeof getEngagementChangelogQuerySchema
>

export const clientChangelogGoalSchema = z.object({
  id: z.string(),
  name: z.string(),
})

export type ClientChangelogGoalDto = z.infer<typeof clientChangelogGoalSchema>

export const clientChangelogReleaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  releaseDate: z.number().int().nullable(),
  releasedAt: z.number().int().nullable(),
})

export type ClientChangelogReleaseDto = z.infer<
  typeof clientChangelogReleaseSchema
>

export const clientChangelogIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
})

export type ClientChangelogIssueDto = z.infer<
  typeof clientChangelogIssueSchema
>

export const clientChangelogEntrySchema = z.object({
  deliverableId: z.string(),
  name: z.string(),
  description: z.string(),
  projectId: z.string(),
  acceptedAt: z.number().int(),
  approvalDecision: approvalDecisionSchema.nullable(),
  approvalExceptions: z.string().nullable(),
  previewUrl: z.string().nullable(),
  goal: clientChangelogGoalSchema.nullable(),
  release: clientChangelogReleaseSchema.nullable(),
  issues: z.array(clientChangelogIssueSchema),
})

export type ClientChangelogEntryDto = z.infer<
  typeof clientChangelogEntrySchema
>

export const engagementChangelogSchema = z.object({
  object: z.literal('projects.engagement-changelog'),
  engagementId: z.string(),
  engagementKey: z.string(),
  engagementName: z.string(),
  generatedAt: z.number().int(),
  entries: z.array(clientChangelogEntrySchema),
  hasMore: z.boolean(),
  totalCount: z.number().int(),
})

export type EngagementChangelogDto = z.infer<typeof engagementChangelogSchema>
