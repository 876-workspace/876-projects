import type { RequestOptions, Result } from '../../types.js'
import {
  capabilityDtoSchema,
  catalogDtoSchema,
  createDeliveryLibraryListEnvelopeSchema,
  deletedDtoSchema,
  deliveryLibraryModuleRoot,
  deliveryLibraryResourceDtoSchema,
  discoveryDraftResultSchema,
  generationResultDtoSchema,
  offeringDetailDtoSchema,
  offeringDtoSchema,
  priceLinkDtoSchema,
  projectPinnedResourcesSummarySchema,
  selectionDtoSchema,
  selectionPreviewDtoSchema,
  starterLinkDtoSchema,
  syncLibraryResultDtoSchema,
  type CapabilityDto,
  type CatalogDto,
  type CatalogRequirement,
  type DeletedDto,
  type DeliveryLibraryListEnvelope,
  type DeliveryLibraryResourceDto,
  type DiscoveryDraftResultDto,
  type GenerationResultDto,
  type IntegrationTarget,
  type OfferingDetailDto,
  type OfferingDto,
  type PinnedResourceKind,
  type PriceLinkDto,
  type ProjectPinnedResourcesSummaryDto,
  type SelectionDto,
  type SelectionPreviewDto,
  type StarterLinkDto,
  type SyncLibraryResultDto,
} from './delivery-library-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListDeliveryResourcesInput = {
  kind?: PinnedResourceKind
  commitShaPin?: string
}

export type SyncDeliveryLibraryInput = {
  channel?: 'stable' | 'canary'
  dryRun?: boolean
  commitShaPin?: string
}

export type GenerateDiscoveryInput = {
  offeringId: string
  inquiry: string
  notes?: string[]
  answeredCapabilities?: string[]
}

export type CreateOfferingInput = {
  name: string
  kind: 'website' | 'application' | 'integration' | 'consulting'
  description: string
  status?: 'active' | 'retired'
}

export type UpdateOfferingInput = Partial<
  Omit<CreateOfferingInput, 'status'> & {
    status: 'active' | 'retired'
    baseCapabilityId: string | null
  }
>

export type CreateCapabilityInput = {
  offeringId?: string | null
  name: string
  description: string
  kind: 'base' | 'addon' | 'integration'
  requirements?: Array<
    Omit<CatalogRequirement, 'priority' | 'exclusions'> &
      Partial<Pick<CatalogRequirement, 'priority' | 'exclusions'>>
  >
  effortMinHours: number
  effortMaxHours: number
  integrationTarget?: IntegrationTarget | null
}

export type UpdateCapabilityInput = Partial<
  Omit<CreateCapabilityInput, 'offeringId'>
>

export type CreatePriceLinkInput = {
  billingItemId: string
  pricing: 'fixed' | 'per_unit'
  unitLabel?: string | null
}

export type CreateStarterLinkInput = {
  path: string
  commitSha: string
}

export type CreateSelectionInput = {
  engagementId: string
  offeringId: string
  capabilities: Array<{ capabilityId: string; quantity?: number }>
}

export type GenerateSelectionInput = {
  projectId?: string
  projectName?: string
  authorUserId?: string
}

export type GetCatalogInput = {
  offeringId?: string
  status?: 'active' | 'retired'
}

const libraryResourceListSchema = createDeliveryLibraryListEnvelopeSchema(
  deliveryLibraryResourceDtoSchema
)
const offeringListSchema =
  createDeliveryLibraryListEnvelopeSchema(offeringDtoSchema)
const capabilityListSchema =
  createDeliveryLibraryListEnvelopeSchema(capabilityDtoSchema)
const selectionListSchema =
  createDeliveryLibraryListEnvelopeSchema(selectionDtoSchema)

const root = (organizationId: string) => deliveryLibraryModuleRoot(organizationId)
const segment = (value: string) => encodeURIComponent(value)

function projectPinsPath(organizationId: string, projectId: string) {
  return `${root(organizationId)}/projects/${segment(projectId)}/pins`
}

/**
 * SDK client resource for the `delivery-library` Cloud module: the offering
 * and capability catalog with Billing-resolved prices, engagement selections
 * and generation, library resources, guidance sync, discovery drafts, and
 * persisted project commit-SHA pins.
 */
export function createDeliveryLibraryResource(runtime: ProjectsRuntime) {
  return {
    getCatalog(
      organizationId: string,
      query: GetCatalogInput = {},
      options: RequestOptions = {}
    ): Promise<Result<CatalogDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/catalog`,
          query,
          signal: options.signal,
        },
        catalogDtoSchema
      )
    },

    seedCatalog(
      organizationId: string,
      options: RequestOptions = {}
    ): Promise<Result<CatalogDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/catalog/seed`,
          body: {},
          signal: options.signal,
        },
        catalogDtoSchema
      )
    },

    listOfferings(
      organizationId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeliveryLibraryListEnvelope<OfferingDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/offerings`,
          signal: options.signal,
        },
        offeringListSchema
      )
    },

    getOffering(
      organizationId: string,
      offeringId: string,
      options: RequestOptions = {}
    ): Promise<Result<OfferingDetailDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/offerings/${segment(offeringId)}`,
          signal: options.signal,
        },
        offeringDetailDtoSchema
      )
    },

    createOffering(
      organizationId: string,
      body: CreateOfferingInput,
      options: RequestOptions = {}
    ): Promise<Result<OfferingDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/offerings`,
          body,
          signal: options.signal,
        },
        offeringDtoSchema
      )
    },

    updateOffering(
      organizationId: string,
      offeringId: string,
      body: UpdateOfferingInput,
      options: RequestOptions = {}
    ): Promise<Result<OfferingDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/offerings/${segment(offeringId)}`,
          body,
          signal: options.signal,
        },
        offeringDtoSchema
      )
    },

    deleteOffering(
      organizationId: string,
      offeringId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeletedDto>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/offerings/${segment(offeringId)}`,
          signal: options.signal,
        },
        deletedDtoSchema
      )
    },

    listCapabilities(
      organizationId: string,
      query: { offeringId?: string } = {},
      options: RequestOptions = {}
    ): Promise<Result<DeliveryLibraryListEnvelope<CapabilityDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/capabilities`,
          query,
          signal: options.signal,
        },
        capabilityListSchema
      )
    },

    createCapability(
      organizationId: string,
      body: CreateCapabilityInput,
      options: RequestOptions = {}
    ): Promise<Result<CapabilityDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/capabilities`,
          body,
          signal: options.signal,
        },
        capabilityDtoSchema
      )
    },

    updateCapability(
      organizationId: string,
      capabilityId: string,
      body: UpdateCapabilityInput,
      options: RequestOptions = {}
    ): Promise<Result<CapabilityDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}`,
          body,
          signal: options.signal,
        },
        capabilityDtoSchema
      )
    },

    deleteCapability(
      organizationId: string,
      capabilityId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeletedDto>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}`,
          signal: options.signal,
        },
        deletedDtoSchema
      )
    },

    addPriceLink(
      organizationId: string,
      capabilityId: string,
      body: CreatePriceLinkInput,
      options: RequestOptions = {}
    ): Promise<Result<PriceLinkDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}/prices`,
          body,
          signal: options.signal,
        },
        priceLinkDtoSchema
      )
    },

    removePriceLink(
      organizationId: string,
      capabilityId: string,
      priceLinkId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeletedDto>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}/prices/${segment(priceLinkId)}`,
          signal: options.signal,
        },
        deletedDtoSchema
      )
    },

    addStarterLink(
      organizationId: string,
      capabilityId: string,
      body: CreateStarterLinkInput,
      options: RequestOptions = {}
    ): Promise<Result<StarterLinkDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}/starters`,
          body,
          signal: options.signal,
        },
        starterLinkDtoSchema
      )
    },

    removeStarterLink(
      organizationId: string,
      capabilityId: string,
      starterLinkId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeletedDto>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/capabilities/${segment(capabilityId)}/starters/${segment(starterLinkId)}`,
          signal: options.signal,
        },
        deletedDtoSchema
      )
    },

    createSelection(
      organizationId: string,
      body: CreateSelectionInput,
      options: RequestOptions = {}
    ): Promise<Result<SelectionDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/selections`,
          body,
          signal: options.signal,
        },
        selectionDtoSchema
      )
    },

    listSelections(
      organizationId: string,
      engagementId: string,
      options: RequestOptions = {}
    ): Promise<Result<DeliveryLibraryListEnvelope<SelectionDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/selections`,
          query: { engagementId },
          signal: options.signal,
        },
        selectionListSchema
      )
    },

    getSelection(
      organizationId: string,
      selectionId: string,
      options: RequestOptions = {}
    ): Promise<Result<SelectionDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/selections/${segment(selectionId)}`,
          signal: options.signal,
        },
        selectionDtoSchema
      )
    },

    previewSelection(
      organizationId: string,
      selectionId: string,
      options: RequestOptions = {}
    ): Promise<Result<SelectionPreviewDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/selections/${segment(selectionId)}/preview`,
          signal: options.signal,
        },
        selectionPreviewDtoSchema
      )
    },

    generateSelection(
      organizationId: string,
      selectionId: string,
      body: GenerateSelectionInput = {},
      options: RequestOptions = {}
    ): Promise<Result<GenerationResultDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/selections/${segment(selectionId)}/generate`,
          body,
          signal: options.signal,
        },
        generationResultDtoSchema
      )
    },

    listResources(
      organizationId: string,
      query?: ListDeliveryResourcesInput,
      options: RequestOptions = {}
    ): Promise<
      Result<DeliveryLibraryListEnvelope<DeliveryLibraryResourceDto>>
    > {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/resources`,
          query,
          signal: options.signal,
        },
        libraryResourceListSchema
      )
    },

    syncLibrary(
      organizationId: string,
      body: SyncDeliveryLibraryInput = {},
      options: RequestOptions = {}
    ): Promise<Result<SyncLibraryResultDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/sync`,
          body,
          signal: options.signal,
        },
        syncLibraryResultDtoSchema
      )
    },

    generateDiscovery(
      organizationId: string,
      body: GenerateDiscoveryInput,
      options: RequestOptions = {}
    ): Promise<Result<DiscoveryDraftResultDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/discovery`,
          body,
          signal: options.signal,
        },
        discoveryDraftResultSchema
      )
    },

    getProjectPins(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ): Promise<Result<ProjectPinnedResourcesSummaryDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: projectPinsPath(organizationId, projectId),
          signal: options.signal,
        },
        projectPinnedResourcesSummarySchema
      )
    },
  }
}
