import { z } from 'zod'

export const docsEvidenceTrustSchema = z.enum([
  'provider-verified',
  'client-observed',
  'agent-attested',
])
export const docsProvenanceSchema = z.strictObject({
  origin: z.enum([
    'code-derived',
    'user-stated',
    'agent-inferred',
    'generated',
  ]),
  trust: docsEvidenceTrustSchema,
  sources: z
    .array(
      z.strictObject({
        sourceId: z.string().min(1).max(200).optional(),
        path: z.string().min(1).max(1024).optional(),
        symbol: z.string().min(1).max(300).optional(),
        revision: z.string().min(1).max(200).nullable().optional(),
      })
    )
    .max(100),
  verifiedAt: z.number().int().nonnegative(),
  decision: z.string().trim().max(2000).optional(),
  exampleOrigin: z
    .enum(['test', 'fixture', 'request', 'usage', 'agent-created'])
    .optional(),
  scope: z.enum(['orientation', 'area']).optional(),
  reviewState: z.enum(['unreviewed', 'reviewed']).optional(),
})
export type DocsProvenance = z.infer<typeof docsProvenanceSchema>
