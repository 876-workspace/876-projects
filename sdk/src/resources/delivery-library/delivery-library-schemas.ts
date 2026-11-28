import { z } from 'zod'

export const DOCUMENT_CATEGORIES = [
  'brand assets',
  'content',
  'access',
  'references',
] as const

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]

export const REQUIREMENT_PRIORITIES = [
  'urgent',
  'high',
  'medium',
  'low',
] as const

export type RequirementPriority = (typeof REQUIREMENT_PRIORITIES)[number]

export const PINNED_RESOURCE_KINDS = [
  'stack',
  'starter',
  'skill',
  'component',
  'quality',
] as const

export type PinnedResourceKind = (typeof PINNED_RESOURCE_KINDS)[number]

export const OFFERING_KINDS = [
  'website',
  'application',
  'integration',
  'consulting',
] as const
export const OFFERING_STATUSES = ['active', 'retired'] as const
export const CAPABILITY_KINDS = ['base', 'addon', 'integration'] as const
export const PRICING_MODES = ['fixed', 'per_unit'] as const

const FORBIDDEN_VERSION_KEYS = new Set(['version', 'schemaVersion'])

function findForbiddenVersionKeys(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findForbiddenVersionKeys(item, `${path}[${index}]`)
    )
  }
  if (!value || typeof value !== 'object') {
    return []
  }

  const hits: string[] = []
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = `${path}.${key}`
    if (FORBIDDEN_VERSION_KEYS.has(key)) {
      hits.push(nextPath)
    }
    hits.push(...findForbiddenVersionKeys(entry, nextPath))
  }
  return hits
}

function rejectVersionKeys<T extends z.ZodTypeAny>(schema: T): T {
  return z
    .unknown()
    .superRefine((value, ctx) => {
      const hits = findForbiddenVersionKeys(value)
      if (hits.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: `Forbidden version/schemaVersion key(s) detected at ${hits.join(', ')}`,
        })
      }
    })
    .pipe(schema) as unknown as T
}

export const documentCategorySchema = z.enum(DOCUMENT_CATEGORIES)
export const requirementPrioritySchema = z.enum(REQUIREMENT_PRIORITIES)
export const pinnedResourceKindSchema = z.enum(PINNED_RESOURCE_KINDS)

export const pinnedLibraryResourceSchema = rejectVersionKeys(
  z.object({
    kind: pinnedResourceKindSchema,
    key: z.string(),
    path: z.string(),
    commitSha: z.string(),
    checksum: z.string(),
    sourceRepositoryId: z.string(),
    upstreamSourceUrl: z.string().optional(),
    upstreamLicense: z.string().optional(),
    upstreamCommitSha: z.string().optional(),
  })
)

export type PinnedLibraryResource = z.infer<typeof pinnedLibraryResourceSchema>

export const deliveryLibraryResourceDtoSchema = rejectVersionKeys(
  z.object({
    kind: pinnedResourceKindSchema,
    key: z.string(),
    title: z.string(),
    summary: z.string(),
    path: z.string(),
    commitSha: z.string(),
    checksum: z.string(),
    sourceRepositoryId: z.string(),
    upstreamSourceUrl: z.string().optional(),
    upstreamLicense: z.string().optional(),
    upstreamCommitSha: z.string().optional(),
  })
)

export type DeliveryLibraryResourceDto = z.infer<
  typeof deliveryLibraryResourceDtoSchema
>

export const syncGuidanceItemResultSchema = rejectVersionKeys(
  z.object({
    slug: z.string(),
    kind: z.enum(['template', 'skill', 'guide', 'reference']),
    guidanceId: z.string().nullable(),
    revisionId: z.string().nullable(),
    action: z.enum([
      'created',
      'updated',
      'unchanged',
      'planned-create',
      'planned-update',
      'skipped',
    ]),
    commitSha: z.string(),
    checksum: z.string(),
  })
)

export type SyncGuidanceItemResult = z.infer<
  typeof syncGuidanceItemResultSchema
>

export const syncLibraryResultDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('delivery-library-sync'),
    organizationId: z.string(),
    repositoryId: z.string(),
    headCommitSha: z.string(),
    channel: z.enum(['stable', 'canary']),
    dryRun: z.boolean(),
    guidanceAvailable: z.boolean(),
    guidance: z.array(syncGuidanceItemResultSchema),
    counts: z.object({
      guidanceCreated: z.number(),
      guidanceUpdated: z.number(),
      guidanceUnchanged: z.number(),
    }),
  })
)

export type SyncLibraryResultDto = z.infer<typeof syncLibraryResultDtoSchema>

export const discoveryQuestionSchema = rejectVersionKeys(
  z.object({
    topic: z.string(),
    question: z.string(),
    whyItMatters: z.string(),
    blueprintCapability: z.string().nullable(),
  })
)

export type DiscoveryQuestion = z.infer<typeof discoveryQuestionSchema>

export const discoveryDocumentRequestSchema = rejectVersionKeys(
  z.object({
    type: documentCategorySchema,
    reason: z.string(),
    docType: z.string().optional(),
    title: z.string().optional(),
    required: z.boolean().optional(),
  })
)

export type DiscoveryDocumentRequest = z.infer<
  typeof discoveryDocumentRequestSchema
>

export const discoveryDraftResultSchema = rejectVersionKeys(
  z.object({
    offeringId: z.string(),
    mode: z.enum(['ai', 'catalog-baseline']),
    status: z.literal('draft'),
    requiresHumanReview: z.literal(true),
    questions: z.array(discoveryQuestionSchema),
    assumptionsToConfirm: z.array(z.string()),
    documentsToRequest: z.array(discoveryDocumentRequestSchema),
  })
)

export type DiscoveryDraftResultDto = z.infer<typeof discoveryDraftResultSchema>
export type DiscoveryDraftResult = DiscoveryDraftResultDto

export const projectPinnedResourcesSummarySchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.project-pins'),
    projectId: z.string(),
    pinnedResources: z.array(pinnedLibraryResourceSchema),
    pinIds: z.array(z.string()),
  })
)

export type ProjectPinnedResourcesSummaryDto = z.infer<
  typeof projectPinnedResourcesSummarySchema
>
export type ProjectPinnedResourcesSummary = ProjectPinnedResourcesSummaryDto

// Catalog: offerings, capabilities, price links and starter links (D18).
// Amounts only ever appear on resolved prices read from Billing.

export const catalogRequirementSchema = rejectVersionKeys(
  z.object({
    title: z.string(),
    summary: z.string(),
    acceptanceCriteria: z.array(z.string()),
    priority: requirementPrioritySchema,
    exclusions: z.array(z.string()),
  })
)
export type CatalogRequirement = z.infer<typeof catalogRequirementSchema>

export const integrationTargetSchema = rejectVersionKeys(
  z.object({ name: z.string(), setup: z.string(), access: z.string() })
)
export type IntegrationTarget = z.infer<typeof integrationTargetSchema>

export const offeringDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.offering'),
    id: z.string(),
    name: z.string(),
    kind: z.string(),
    description: z.string(),
    baseCapabilityId: z.string().nullable(),
    status: z.string(),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
)
export type OfferingDto = z.infer<typeof offeringDtoSchema>

export const priceLinkDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.capability-price'),
    id: z.string(),
    capabilityId: z.string(),
    billingItemId: z.string(),
    pricing: z.enum(PRICING_MODES),
    unitLabel: z.string().nullable(),
  })
)
export type PriceLinkDto = z.infer<typeof priceLinkDtoSchema>

export const starterLinkDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.capability-starter'),
    id: z.string(),
    capabilityId: z.string(),
    path: z.string(),
    commitSha: z.string(),
  })
)
export type StarterLinkDto = z.infer<typeof starterLinkDtoSchema>

const capabilityFields = {
  object: z.literal('projects.delivery-library.capability'),
  id: z.string(),
  offeringId: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  kind: z.enum(CAPABILITY_KINDS),
  requirements: z.array(catalogRequirementSchema),
  effortMinHours: z.number(),
  effortMaxHours: z.number(),
  integrationTarget: integrationTargetSchema.nullable(),
  starters: z.array(starterLinkDtoSchema),
  createdAt: z.number(),
  updatedAt: z.number(),
}

export const capabilityDtoSchema = rejectVersionKeys(
  z.object({ ...capabilityFields, prices: z.array(priceLinkDtoSchema) })
)
export type CapabilityDto = z.infer<typeof capabilityDtoSchema>

export const resolvedPriceDtoSchema = rejectVersionKeys(
  z.object({
    ...priceLinkDtoSchema.shape,
    itemName: z.string().nullable(),
    unitAmount: z.string().nullable(),
    currency: z.string().nullable(),
    available: z.boolean(),
  })
)
export type ResolvedPriceDto = z.infer<typeof resolvedPriceDtoSchema>

export const resolvedCapabilityDtoSchema = rejectVersionKeys(
  z.object({ ...capabilityFields, prices: z.array(resolvedPriceDtoSchema) })
)
export type ResolvedCapabilityDto = z.infer<typeof resolvedCapabilityDtoSchema>

export const offeringDetailDtoSchema = rejectVersionKeys(
  z.object({
    ...offeringDtoSchema.shape,
    capabilities: z.array(capabilityDtoSchema),
  })
)
export type OfferingDetailDto = z.infer<typeof offeringDetailDtoSchema>

export const catalogDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.catalog'),
    offerings: z.array(
      z.object({
        ...offeringDtoSchema.shape,
        capabilities: z.array(resolvedCapabilityDtoSchema),
      })
    ),
    sharedCapabilities: z.array(resolvedCapabilityDtoSchema),
  })
)
export type CatalogDto = z.infer<typeof catalogDtoSchema>

const selectedCapabilitySchema = z.object({
  capabilityId: z.string(),
  quantity: z.number(),
})

export const selectionDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.engagement-selection'),
    id: z.string(),
    engagementId: z.string(),
    offeringId: z.string(),
    capabilities: z.array(selectedCapabilitySchema),
    starters: z.array(
      z.object({ capabilityId: z.string(), path: z.string(), commitSha: z.string() })
    ),
    catalogRows: z.object({
      offeringId: z.string(),
      capabilityIds: z.array(z.string()),
      priceLinkIds: z.array(z.string()),
      starterIds: z.array(z.string()),
    }),
    status: z.enum(['selected', 'generating', 'generated', 'superseded']),
    supersedesId: z.string().nullable(),
    projectId: z.string().nullable(),
    baselineId: z.string().nullable(),
    quoteId: z.string().nullable(),
    changeOrderId: z.string().nullable(),
    generated: z
      .object({
        goals: z.array(
          z.object({
            id: z.string(),
            key: z.string(),
            name: z.string(),
            capabilityId: z.string(),
          })
        ),
        issues: z.array(
          z.object({
            issueId: z.string(),
            identifier: z.string(),
            title: z.string(),
            capabilityId: z.string(),
            acceptanceCriterionIds: z.array(z.string()),
          })
        ),
        resourcePinIds: z.array(z.string()),
        pinsCreated: z.boolean(),
      })
      .nullable(),
    createdAt: z.number(),
    updatedAt: z.number(),
  })
)
export type SelectionDto = z.infer<typeof selectionDtoSchema>

export const selectionPreviewDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.selection-preview'),
    selectionId: z.string(),
    lines: z.array(
      z.object({
        capabilityId: z.string(),
        capabilityName: z.string(),
        priceLinkId: z.string(),
        billingItemId: z.string(),
        itemName: z.string().nullable(),
        pricing: z.enum(PRICING_MODES),
        unitLabel: z.string().nullable(),
        quantity: z.number(),
        unitAmount: z.string().nullable(),
        currency: z.string().nullable(),
        lineAmount: z.string().nullable(),
      })
    ),
    unpricedCapabilityIds: z.array(z.string()),
    totalsByCurrency: z.array(
      z.object({ currency: z.string(), amount: z.string() })
    ),
  })
)
export type SelectionPreviewDto = z.infer<typeof selectionPreviewDtoSchema>

export const generationResultDtoSchema = rejectVersionKeys(
  z.object({
    object: z.literal('projects.delivery-library.generation'),
    mode: z.enum(['initial', 'change-order']),
    alreadyGenerated: z.boolean(),
    selection: selectionDtoSchema,
    counts: z.object({
      goals: z.number(),
      issues: z.number(),
      acceptanceCriteria: z.number(),
      resourcePins: z.number(),
    }),
  })
)
export type GenerationResultDto = z.infer<typeof generationResultDtoSchema>

export function createDeliveryLibraryListEnvelopeSchema<T extends z.ZodType>(
  itemSchema: T
) {
  return rejectVersionKeys(
    z.object({
      object: z.literal('list'),
      data: z.array(itemSchema),
      has_more: z.boolean(),
      total_count: z.number().nullable(),
      url: z.string(),
    })
  )
}

export type DeliveryLibraryListEnvelope<T> = {
  object: 'list'
  data: T[]
  has_more: boolean
  total_count: number | null
  url: string
}

export function deliveryLibraryModuleRoot(organizationId: string): string {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/x/delivery-library`
}

export const deletedDtoSchema = rejectVersionKeys(
  z.object({ id: z.string(), deleted: z.literal(true) })
)
export type DeletedDto = z.infer<typeof deletedDtoSchema>
