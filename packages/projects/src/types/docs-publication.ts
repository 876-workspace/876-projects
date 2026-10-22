import { z } from 'zod'

export const docsPublicationBoundarySchema = z.enum([
  'provider-merge',
  'local-commit',
  'run-completion',
  'workspace-observation',
])
export const docsSourceEvidenceSchema = z.object({
  key: z.string().min(1).max(200),
  rootPath: z.string().max(1024).nullable(),
  vcs: z
    .object({
      provider: z.enum(['github', 'gitlab', 'bitbucket', 'other']).nullable(),
      branch: z.string().max(300).nullable(),
      revision: z.string().max(200).nullable(),
    })
    .nullable(),
  worktree: z
    .strictObject({
      clean: z.boolean(),
      scope: z.string().max(1024).nullable(),
    })
    .nullable()
    .optional(),
  trust: z.literal('client-observed'),
  observedAt: z.number().int().nonnegative(),
})
export const docsPublicationEvidenceSchema = z.strictObject({
  boundary: docsPublicationBoundarySchema,
  sourceId: z.string().nullable().optional(),
  sourceKey: z.string().nullable().optional(),
  observedAt: z.number().int().nonnegative().nullable().optional(),
  vcs: docsSourceEvidenceSchema.shape.vcs.optional(),
  worktree: docsSourceEvidenceSchema.shape.worktree,
  runId: z.string().nullable().optional(),
  runCompletedAt: z.number().int().nonnegative().nullable().optional(),
  areaSessionId: z.string().nullable().optional(),
  providerMergeRevision: z.string().nullable().optional(),
  observationFingerprint: z.string().nullable().optional(),
  completionSource: docsSourceEvidenceSchema.optional(),
  sourceStateChanged: z.boolean().optional(),
})
export type DocsPublicationEvidence = z.infer<
  typeof docsPublicationEvidenceSchema
>
export type DocsSourceEvidence = z.infer<typeof docsSourceEvidenceSchema>
export type DocsPublicationBoundary = z.infer<
  typeof docsPublicationBoundarySchema
>
