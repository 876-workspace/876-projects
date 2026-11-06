import { z } from 'zod'

import { projectViewFilterSchema } from './coordination.js'
import { projectProgressSchema } from './project-progress.js'
import { projectSchema } from './types.js'

/**
 * Contracts for the read-only Project views the web app renders from the
 * Projects API: portfolio, activity union, docs readiness, docs page
 * provenance and Issue traces.
 */

export const portfolioProjectItemSchema = z.object({
  project: projectSchema,
  teams: z.array(
    z.object({
      teamId: z.string(),
      key: z.string(),
      name: z.string(),
      role: z.enum(['lead', 'contributor']),
    })
  ),
  memberUserIds: z.array(z.string()),
  progress: projectProgressSchema,
  blockedIssueCount: z.number().int(),
  lastUpdateAt: z.number().nullable(),
})
export type PortfolioProjectItem = z.infer<typeof portfolioProjectItemSchema>

export const projectPortfolioSchema = z.object({
  object: z.literal('projects.project-portfolio'),
  items: z.array(portfolioProjectItemSchema),
  availableTeams: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  availableCustomers: z.array(z.string()),
  appliedFilters: projectViewFilterSchema,
  truncated: z.boolean(),
  nextCursor: z.string().nullable(),
})
export type ProjectPortfolio = z.infer<typeof projectPortfolioSchema>

export const projectPortfolioQuerySchema = z.object({
  filters: projectViewFilterSchema.partial().optional(),
  cursor: z.string().min(1).max(500).optional(),
})
export type ProjectPortfolioQuery = z.infer<typeof projectPortfolioQuerySchema>

export const projectActivityActorKindSchema = z.enum([
  'human',
  'agent',
  'system',
])
export type ProjectActivityActorKind = z.infer<
  typeof projectActivityActorKindSchema
>

export const projectActivityUnionItemSchema = z.object({
  id: z.string(),
  entityType: z.enum(['project', 'issue', 'plan', 'run']),
  entityId: z.string(),
  entityLabel: z.string(),
  href: z.string(),
  eventType: z.string(),
  actorKind: projectActivityActorKindSchema,
  actorId: z.string().nullable(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  field: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.number(),
})
export type ProjectActivityUnionItem = z.infer<
  typeof projectActivityUnionItemSchema
>

export const projectActivityUnionSchema = z.object({
  object: z.literal('projects.project-activity-union'),
  projectId: z.string(),
  items: z.array(projectActivityUnionItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type ProjectActivityUnionFeed = z.infer<
  typeof projectActivityUnionSchema
>

export const projectActivityUnionQuerySchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).max(500).optional(),
})
export type ProjectActivityUnionQuery = z.infer<
  typeof projectActivityUnionQuerySchema
>

export const docProvenanceSchema = z.object({
  plan: z.object({ id: z.string(), title: z.string() }).nullable(),
  issue: z
    .object({ id: z.string(), identifier: z.string(), title: z.string() })
    .nullable(),
  run: z
    .object({ id: z.string(), number: z.number().int(), title: z.string() })
    .nullable(),
  report: z
    .object({ id: z.string(), title: z.string(), executionId: z.string() })
    .nullable(),
  entity: z
    .object({ id: z.string(), key: z.string(), name: z.string() })
    .nullable(),
})
export type DocProvenance = z.infer<typeof docProvenanceSchema>

export const docReadinessStateSchema = z.enum([
  'current',
  'needs-update',
  'missing',
  'under-review',
])
export type DocReadinessState = z.infer<typeof docReadinessStateSchema>

export const docReadinessFriendlyLabelSchema = z.enum([
  'Current',
  'Needs update',
  'Missing',
  'Under review',
])
export type DocReadinessFriendlyLabel = z.infer<
  typeof docReadinessFriendlyLabelSchema
>

export const projectDocReadinessRowSchema = z.object({
  id: z.string(),
  kind: z.enum(['docs-unit', 'obligation']),
  title: z.string(),
  pageKey: z.string().nullable(),
  unitKind: z.string().nullable(),
  rawStatus: z.string(),
  readiness: docReadinessStateSchema,
  friendlyReadiness: docReadinessFriendlyLabelSchema,
  provenance: docProvenanceSchema,
  updatedAt: z.number(),
})
export type ProjectDocReadinessRow = z.infer<
  typeof projectDocReadinessRowSchema
>

export const projectDocsReadinessSchema = z.object({
  object: z.literal('projects.project-docs-readiness'),
  projectId: z.string(),
  counts: z.object({
    current: z.number().int(),
    needsUpdate: z.number().int(),
    missing: z.number().int(),
    underReview: z.number().int(),
    pendingTotal: z.number().int(),
  }),
  truncated: z.boolean(),
  rows: z.array(projectDocReadinessRowSchema),
  byReadiness: z.object({
    current: z.array(projectDocReadinessRowSchema),
    needsUpdate: z.array(projectDocReadinessRowSchema),
    missing: z.array(projectDocReadinessRowSchema),
    underReview: z.array(projectDocReadinessRowSchema),
  }),
})
export type ProjectDocsReadinessData = z.infer<
  typeof projectDocsReadinessSchema
>

export const docsPageProvenanceSchema = docProvenanceSchema.extend({
  object: z.literal('projects.docs-page-provenance'),
  projectId: z.string(),
})

export const issueTracesSchema = z.object({
  object: z.literal('projects.issue-traces'),
  entityLinks: z.array(
    z.object({
      entity: z.object({ id: z.string(), key: z.string(), name: z.string() }),
    })
  ),
  planLinks: z.array(
    z.object({ plan: z.object({ id: z.string(), title: z.string() }) })
  ),
  runs: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      title: z.string(),
      status: z.string(),
      _count: z.object({ verifications: z.number().int() }),
    })
  ),
  criteriaCount: z.number().int(),
  docLinks: z.array(
    z.object({
      page: z.object({ id: z.string(), key: z.string(), title: z.string() }),
    })
  ),
})
export type IssueTraces = z.infer<typeof issueTracesSchema>
