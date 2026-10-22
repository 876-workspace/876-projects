import { z } from 'zod'
import { docsCollectorSnapshotSchema } from './docs-collectors'
import { projectIdentityObservationSchema } from '../project-identity'

export * from './docs-provenance'

import { docsSourceEvidenceSchema } from './docs-publication'
export * from './docs-publication'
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

export const projectSourceObservationSchema = z.strictObject({
  key: z.string().min(1).max(200),
  kind: z.enum([
    'workspace',
    'git',
    'package',
    'service',
    'runtime',
    'shared',
    'other',
  ]),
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
export const docsCheckpointInputSchema = z.strictObject({
  runId: z.string().min(1),
  checkpoint: z.enum([
    'segment',
    'pre-commit',
    'post-verification',
    'completion',
  ]),
  changes: z.array(docsChangeKindSchema).max(30),
  topics: z.array(z.string().trim().min(1).max(160)).max(20),
  paths: z.array(z.string().min(1).max(1024)).max(200),
  intent: z.enum([
    'implementation',
    'explanation',
    'brainstorm',
    'accepted-decision',
  ]),
  implemented: z.boolean(),
  acceptedLocalCommit: z.string().trim().min(1).max(200).optional(),
  source: projectSourceObservationSchema.optional(),
  references: z.array(docsCollectorSnapshotSchema).max(4).optional(),
  referenceFailures: z.array(z.string().min(1).max(1600)).max(5).optional(),
})
export type DocsCheckpointInput = z.infer<typeof docsCheckpointInputSchema>

export const docsCheckpointResultSchema = z.object({
  object: z.literal('projects.docs-checkpoint'),
  dirty: z.boolean(),
  status: z.enum([
    'updated',
    'reviewed-no-change',
    'needs-attention',
    'pending',
  ]),
  published: z.array(z.string()),
  warnings: z.array(z.string()),
  additionalMcpCalls: z.literal(0),
})
export type DocsCheckpointResult = z.infer<typeof docsCheckpointResultSchema>
export const docsPendingObservationSchema = z.strictObject({
  dirty: z.boolean(),
  source: projectSourceObservationSchema.nullable(),
  references: z
    .array(
      z.strictObject({
        sourceId: z.string(),
        sourcePath: z.string().max(1024),
        collectorKey: z.enum(['openapi', '876-error-registry']),
        owner: z.string().max(300).nullable().optional(),
      })
    )
    .max(4),
})
