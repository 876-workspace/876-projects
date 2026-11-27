import { pullRequestPreviewStateSchema } from '@876/projects/code'
import { z } from 'zod'

export const developmentLinkKindSchema = z.enum([
  'branch',
  'pull-request',
  'commit',
  'deploy',
  'deployment',
])

export const workItemDevelopmentLinkKindSchema = z.enum([
  ...developmentLinkKindSchema.options,
  'adoption',
])

export const developmentLinkStateSchema = z.enum([
  'open',
  'merged',
  'closed',
  'succeeded',
  'failed',
])

/**
 * Persisted `WorkItemDevelopmentLink.state` values: manual/PR states plus the
 * GitHub `deployment_status.state` values written by `upsertDeploymentLinksForSha`.
 */
export const workItemDevelopmentLinkStateSchema = z.enum([
  ...developmentLinkStateSchema.options,
  ...pullRequestPreviewStateSchema.options,
])

export const issueDevelopmentLinksParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

export const developmentLinkIdParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})

export const createDevelopmentLinkBodySchema = z.strictObject({
  kind: developmentLinkKindSchema,
  url: z.url(),
  label: z.string().trim().min(1).max(200).nullable().optional(),
  externalId: z.string().trim().min(1).max(200).nullable().optional(),
  state: developmentLinkStateSchema.nullable().optional(),
  runId: z.string().trim().min(1).nullable().optional(),
  executionId: z.string().trim().min(1).nullable().optional(),
  repositoryId: z.string().trim().min(1).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Manual links default to relation, which never fires automations. */
  tier: z.enum(['closing', 'non-closing', 'relation']).optional(),
})

export const updateDevelopmentLinkBodySchema = z
  .strictObject({
    label: z.string().trim().min(1).max(200).nullable().optional(),
    state: developmentLinkStateSchema.nullable().optional(),
    runId: z.string().trim().min(1).nullable().optional(),
    executionId: z.string().trim().min(1).nullable().optional(),
    repositoryId: z.string().trim().min(1).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    tier: z.enum(['closing', 'non-closing', 'relation']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one development link field must be provided.',
  })

export type CreateDevelopmentLinkBody = z.infer<
  typeof createDevelopmentLinkBodySchema
>
export type UpdateDevelopmentLinkBody = z.infer<
  typeof updateDevelopmentLinkBodySchema
>
