import { z } from 'zod'
import { DOCS_DEPTHS, DOCS_UNIT_KINDS } from '../docs-templates.js'
import { docsCollectorSnapshotSchema } from './docs-collectors.js'
import { projectIdentityObservationSchema } from '../project-identity.js'
import { decisionStatusSchema } from '../delivery-enums.js'
import {
  behaviourChangeSchema,
  knowledgeRiskSchema,
  softwareStatementSchema,
} from './knowledge.js'
import { shippedStateSchema } from './shipped.js'

export const docsWhySchema = z.object({
  object: z.literal('projects.docs-why'),
  decisions: z.array(
    z.object({
      id: z.string(),
      displayId: z.string().nullable(),
      title: z.string(),
      status: decisionStatusSchema,
      supersededBy: z
        .object({ id: z.string(), displayId: z.string().nullable() })
        .nullable(),
      background: z.array(
        z.object({
          documentId: z.string(),
          label: z.string(),
          planId: z.string().nullable(),
        })
      ),
    })
  ),
  statements: z.array(softwareStatementSchema).default([]),
  changedBy: z.array(
    z.object({
      runId: z.string(),
      title: z.string(),
      completedAt: z.number().int().nullable(),
      issueIdentifier: z.string().nullable(),
      shipped: shippedStateSchema.optional(),
      hasWalkthrough: z.boolean(),
    })
  ),
})
export type DocsWhy = z.infer<typeof docsWhySchema>

export const docsChangeEntrySchema = z.object({
  runId: z.string(),
  runTitle: z.string(),
  issueIdentifier: z.string().nullable(),
  shipped: shippedStateSchema.optional(),
  completedAt: z.number().int(),
  outcome: z.string().nullable(),
  howItWorks: z.string().nullable(),
  pages: z.array(
    z.object({
      unitKey: z.string(),
      title: z.string(),
      change: z.enum(['created', 'updated']),
    })
  ),
  decisions: z.array(
    z.object({
      id: z.string(),
      displayId: z.string().nullable(),
      title: z.string(),
    })
  ),
  behaviourChanges: z.array(behaviourChangeSchema).default([]),
})
export const docsChangesSchema = z.object({
  object: z.literal('projects.docs-changes'),
  entries: z.array(docsChangeEntrySchema),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
})
export const undecidedItemSchema = z.object({
  id: z.string(),
  source: z.enum(['undefined-rule', 'open-question', 'report-question']),
  question: z.string(),
  behaviour: z.string().nullable(),
  pageKey: z.string().nullable(),
  pageTitle: z.string().nullable(),
  entityId: z.string().nullable(),
  sourcePath: z.string().nullable(),
  proposedDecisionId: z.string().nullable(),
  // The Run a proposed Decision attaches to; null means no action is offered.
  runId: z.string().nullable(),
  statementId: z.string().nullable().optional(),
  recommendedAnswer: z.string().nullable().optional(),
  risk: knowledgeRiskSchema.nullable().optional(),
})
export const docsProposedDecisionSchema = z.object({
  object: z.literal('projects.docs-proposed-decision'),
  decisionId: z.string(),
  created: z.boolean(),
})
export const docsUndecidedSchema = z.object({
  object: z.literal('projects.docs-undecided'),
  items: z.array(undecidedItemSchema),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
})
export type UndecidedItem = z.infer<typeof undecidedItemSchema>
export type DocsProposedDecision = z.infer<typeof docsProposedDecisionSchema>
export type DocsUndecided = z.infer<typeof docsUndecidedSchema>
export type DocsChangeEntry = z.infer<typeof docsChangeEntrySchema>
export type DocsChanges = z.infer<typeof docsChangesSchema>

export * from './docs-provenance.js'

import { docsSourceEvidenceSchema } from './docs-publication.js'
export * from './docs-publication.js'
export const docsPublishInputSchema = z
  .strictObject({
    boundary: z.enum([
      'local-commit',
      'run-completion',
      'workspace-observation',
    ]),
    revision: z.string().trim().min(1).max(200).nullable(),
    sourceId: z.string().min(1).optional(),
    source: docsSourceEvidenceSchema.optional(),
  })
  .refine(
    (value) => value.boundary !== 'local-commit' || value.revision !== null,
    {
      message: 'Local commit publication requires an observed commit revision.',
      path: ['revision'],
    }
  )
export type DocsPublishInput = z.infer<typeof docsPublishInputSchema>

const sourceRemoteSchema = z
  .string()
  .url()
  .max(2000)
  .refine((value) => {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
  }, 'Source remote must be an HTTPS identity without credentials or query parameters.')

export const projectSourceKindSchema = z.enum([
  'workspace',
  'git',
  'package',
  'service',
  'runtime',
  'shared',
  'other',
])

export const projectSourceObservationSchema = z.strictObject({
  key: z.string().min(1).max(200),
  kind: projectSourceKindSchema,
  rootPath: z.string().max(1024).nullable(),
  worktree: docsSourceEvidenceSchema.shape.worktree,
  vcs: z
    .strictObject({
      provider: z.enum(['github', 'gitlab', 'bitbucket', 'other']).nullable(),
      remoteUrl: sourceRemoteSchema.nullable(),
      branch: z.string().max(300).nullable(),
      revision: z.string().max(200).nullable(),
    })
    .nullable(),
  packageIdentity: z.string().max(300).nullable(),
  manifests: projectIdentityObservationSchema.shape.manifests.max(10),
  workspaceEntries: z.array(z.string().max(200)).max(40).optional(),
  trust: z.literal('client-observed'),
  observedAt: z.number().int().nonnegative(),
})
export type ProjectSourceObservation = z.infer<
  typeof projectSourceObservationSchema
>

export const projectSourceSchema = projectSourceObservationSchema.extend({
  object: z.literal('projects.project-source'),
  id: z.string(),
  projectId: z.string(),
  providerConnectionId: z.string().nullable(),
})
export type ProjectSource = z.infer<typeof projectSourceSchema>

export const DURABLE_DOCS_CHANGES = [
  'business-rule',
  'public-behavior',
  'endpoint',
  'schema',
  'error',
  'permission',
  'configuration',
  'workflow',
  'job',
  'sdk',
  'event',
  'recovery',
] as const
export const docsChangeKindSchema = z.enum(DURABLE_DOCS_CHANGES)

export const DOCS_GAP_STATES = [
  'missing',
  'stub',
  'stale',
  'incomplete',
  'ok',
] as const
export const docsGapStateSchema = z.enum(DOCS_GAP_STATES)
export type DocsGapState = z.infer<typeof docsGapStateSchema>

export const docsGapSchema = z.strictObject({
  entityId: z.string(),
  entityKey: z.string(),
  entityName: z.string(),
  kind: z.enum(DOCS_UNIT_KINDS),
  unitKey: z.string().nullable(),
  suggestedUnitKey: z.string(),
  state: docsGapStateSchema,
  reason: z.string(),
  missingFields: z.array(z.string()),
  paths: z.array(z.string()).max(20),
  rule: z.string(),
})
export type DocsGap = z.infer<typeof docsGapSchema>

export const docsGapTotalsSchema = z.strictObject({
  missing: z.number().int().nonnegative(),
  stub: z.number().int().nonnegative(),
  stale: z.number().int().nonnegative(),
  incomplete: z.number().int().nonnegative(),
  ok: z.number().int().nonnegative(),
})
export type DocsGapTotals = z.infer<typeof docsGapTotalsSchema>

export const docsGapsResultSchema = z.strictObject({
  depth: z.enum(DOCS_DEPTHS),
  totals: docsGapTotalsSchema,
  unbound: z.array(
    z.strictObject({
      entityId: z.string(),
      entityKey: z.string(),
    })
  ),
  gaps: z.array(docsGapSchema),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
})
export type DocsGapsResult = z.infer<typeof docsGapsResultSchema>

export const docsGapsResponseSchema = docsGapsResultSchema.extend({
  templates: z.partialRecord(z.enum(DOCS_UNIT_KINDS), z.string()),
})
export type DocsGapsResponse = z.infer<typeof docsGapsResponseSchema>
