import { z } from 'zod'

import {
  discoveryDraftResultSchema,
  generateDiscoveryInputSchema,
  projectPinnedResourcesSummarySchema,
} from './generator/index.js'
import {
  deliveryLibraryResourceDtoSchema,
  findForbiddenVersionKeys,
  gitCommitShaPinSchema,
  nonEmptyStringSchema,
  pinnedLibraryResourceSchema,
  pinnedResourceKindSchema,
  syncLibraryResultDtoSchema,
} from './types.js'

function withoutVersionKeys<T extends z.ZodTypeAny>(schema: T): T {
  return z
    .unknown()
    .superRefine((value, ctx) => {
      const hits = findForbiddenVersionKeys(value)
      if (hits.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Forbidden version/schemaVersion key(s) detected at ${hits.join(', ')}`,
        })
      }
    })
    .pipe(schema) as unknown as T
}

export const listResourcesQuerySchema = withoutVersionKeys(
  z.object({
    kind: pinnedResourceKindSchema.optional(),
    commitShaPin: gitCommitShaPinSchema.optional(),
  }),
)

export const syncLibraryRequestBodySchema = withoutVersionKeys(
  z.object({
    channel: z.enum(['stable', 'canary']).optional(),
    dryRun: z.boolean().optional(),
    commitShaPin: gitCommitShaPinSchema.optional(),
  }),
)

export const discoveryRequestBodySchema = withoutVersionKeys(
  z.object({
    offeringId: nonEmptyStringSchema,
    inquiry: z.string().trim().min(1).max(16_000),
    notes: z.array(z.string().trim().min(1).max(2_000)).max(50).optional(),
    answeredCapabilities: z.array(nonEmptyStringSchema).max(50).optional(),
  }),
)

export const idParamSchema = withoutVersionKeys(
  z.object({
    id: nonEmptyStringSchema,
  }),
)

export const linkParamSchema = withoutVersionKeys(
  z.object({
    id: nonEmptyStringSchema,
    linkId: nonEmptyStringSchema,
  }),
)

export const projectIdParamSchema = withoutVersionKeys(
  z.object({
    projectId: nonEmptyStringSchema,
  }),
)

export const organizationIdParamSchema = withoutVersionKeys(
  z.object({
    organizationId: nonEmptyStringSchema,
  }),
)

export {
  deliveryLibraryResourceDtoSchema,
  discoveryDraftResultSchema,
  generateDiscoveryInputSchema,
  gitCommitShaPinSchema,
  pinnedLibraryResourceSchema,
  pinnedResourceKindSchema,
  projectPinnedResourcesSummarySchema,
  syncLibraryResultDtoSchema,
}

export type ListResourcesQuery = z.infer<typeof listResourcesQuerySchema>
export type SyncLibraryRequestBody = z.infer<typeof syncLibraryRequestBodySchema>
export type DiscoveryRequestBody = z.infer<typeof discoveryRequestBodySchema>

export type DiscoveryDraftResultDto = z.infer<typeof discoveryDraftResultSchema>
export type ProjectPinnedResourcesSummaryDto = z.infer<
  typeof projectPinnedResourcesSummarySchema
>
export type DiscoveryDraftResult = DiscoveryDraftResultDto
export type ProjectPinnedResourcesSummary = ProjectPinnedResourcesSummaryDto

export type {
  DeliveryLibraryResourceDto,
  PinnedLibraryResource,
  PinnedResourceKind,
  SyncLibraryResultDto,
} from '../types.js'
