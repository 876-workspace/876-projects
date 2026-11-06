import { z } from 'zod'

import {
  BillingItemListSchema,
  BillingItemMediaListSchema,
  BillingItemPreferencesSchema,
  BillingItemSchema,
  BillingItemVariantListSchema,
  BillingItemVariantSchema,
  BillingItemSalesSummarySchema,
  DeletedBillingItemMediaSchema,
  DeletedBillingItemSchema,
  BillingItemIdentifierSchema,
  BillingItemIdentifierListSchema,
  DeletedBillingItemIdentifierSchema,
  BillingStockLocationSchema,
  BillingStockLocationListSchema,
  BillingStockLevelSchema,
  BillingStockLevelListSchema,
  BillingItemStockMovementListSchema,
} from '../schemas.js'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
import type {
  BillingItem,
  BillingItemCreateParams,
  BillingItemList,
  BillingItemListParams,
  BillingItemMediaAttachParams,
  BillingItemMediaList,
  BillingItemMediaReorderParams,
  BillingItemPreferences,
  BillingItemPreferencesUpdateParams,
  BillingItemSalesSummary,
  BillingItemSalesSummaryParams,
  BillingStockLevel,
  BillingStockLevelAdjustParams,
  BillingStockLevelSetParams,
  BillingItemUpdateParams,
  BillingItemVariant,
  BillingItemVariantGenerateParams,
  BillingItemVariantList,
  BillingItemVariantListParams,
  BillingItemVariantUpdateParams,
  DeletedBillingItem,
  DeletedBillingItemMedia,
  IntegrationCreateOptions,
  BillingItemIdentifier,
  BillingItemIdentifierList,
  BillingItemIdentifierParams,
  DeletedBillingItemIdentifier,
  BillingStockLocation,
  BillingStockLocationList,
  BillingStockLocationCreateParams,
  BillingStockLocationUpdateParams,
  BillingStockLevelList,
  BillingItemStockMovementList,
} from '../types/index.js'

const itemMutationSchema = z.strictObject({
  object: z.literal('item'),
  id: z.string().min(1),
})

function collectionPath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/items`
}

function itemPath(organizationId: string, itemId: string) {
  return `${collectionPath(organizationId)}/${encodeURIComponent(itemId)}`
}

function variantPath(
  organizationId: string,
  itemId: string,
  variantId: string
) {
  return `${itemPath(organizationId, itemId)}/variants/${encodeURIComponent(variantId)}`
}

function preferencesPath(organizationId: string) {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/item-preferences`
}

function variantSearchPath(organizationId: string) {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/item-variants`
}

function identifierPath(
  organizationId: string,
  itemId: string,
  variantId: string
) {
  return `${variantPath(organizationId, itemId, variantId)}/identifiers`
}

function locationsPath(organizationId: string) {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/stock-locations`
}

/** `$876.billing.items.*` — shared finance catalog integrations. */
export function createIntegrationItemsResource(runtime: IntegrationRuntime) {
  return {
    listIdentifiers(organizationId: string, itemId: string, variantId: string) {
      return IntegrationRequest<BillingItemIdentifierList>(
        runtime,
        {
          method: 'GET',
          path: identifierPath(organizationId, itemId, variantId),
        },
        BillingItemIdentifierListSchema
      )
    },
    retrieveIdentifier(
      organizationId: string,
      itemId: string,
      variantId: string,
      identifierId: string
    ) {
      return IntegrationRequest<BillingItemIdentifier>(
        runtime,
        {
          method: 'GET',
          path: `${identifierPath(organizationId, itemId, variantId)}/${encodeURIComponent(identifierId)}`,
        },
        BillingItemIdentifierSchema
      )
    },
    createIdentifier(
      organizationId: string,
      itemId: string,
      variantId: string,
      params: BillingItemIdentifierParams
    ) {
      return IntegrationRequest<BillingItemIdentifier>(
        runtime,
        {
          method: 'POST',
          path: identifierPath(organizationId, itemId, variantId),
          body: params,
        },
        BillingItemIdentifierSchema
      )
    },
    updateIdentifier(
      organizationId: string,
      itemId: string,
      variantId: string,
      identifierId: string,
      params: BillingItemIdentifierParams
    ) {
      return IntegrationRequest<BillingItemIdentifier>(
        runtime,
        {
          method: 'PATCH',
          path: `${identifierPath(organizationId, itemId, variantId)}/${encodeURIComponent(identifierId)}`,
          body: params,
        },
        BillingItemIdentifierSchema
      )
    },
    deleteIdentifier(
      organizationId: string,
      itemId: string,
      variantId: string,
      identifierId: string
    ) {
      return IntegrationRequest<DeletedBillingItemIdentifier>(
        runtime,
        {
          method: 'DELETE',
          path: `${identifierPath(organizationId, itemId, variantId)}/${encodeURIComponent(identifierId)}`,
        },
        DeletedBillingItemIdentifierSchema
      )
    },
    listStockLocations(organizationId: string) {
      return IntegrationRequest<BillingStockLocationList>(
        runtime,
        { method: 'GET', path: locationsPath(organizationId) },
        BillingStockLocationListSchema
      )
    },
    createStockLocation(
      organizationId: string,
      params: BillingStockLocationCreateParams
    ) {
      return IntegrationRequest<BillingStockLocation>(
        runtime,
        { method: 'POST', path: locationsPath(organizationId), body: params },
        BillingStockLocationSchema
      )
    },
    updateStockLocation(
      organizationId: string,
      locationId: string,
      params: BillingStockLocationUpdateParams
    ) {
      return IntegrationRequest<BillingStockLocation>(
        runtime,
        {
          method: 'PATCH',
          path: `${locationsPath(organizationId)}/${encodeURIComponent(locationId)}`,
          body: params,
        },
        BillingStockLocationSchema
      )
    },
    listStockLevels(organizationId: string, itemId: string) {
      return IntegrationRequest<BillingStockLevelList>(
        runtime,
        {
          method: 'GET',
          path: `${itemPath(organizationId, itemId)}/stock-levels`,
        },
        BillingStockLevelListSchema
      )
    },
    listStockMovements(
      organizationId: string,
      itemId: string,
      params: {
        startingAfter?: string
        endingBefore?: string
        limit?: number
      } = {}
    ) {
      return IntegrationRequest<BillingItemStockMovementList>(
        runtime,
        {
          method: 'GET',
          path: `${itemPath(organizationId, itemId)}/stock-movements`,
          query: {
            starting_after: params.startingAfter,
            ending_before: params.endingBefore,
            limit: params.limit,
          },
        },
        BillingItemStockMovementListSchema
      )
    },
    list(organizationId: string, params: BillingItemListParams = {}) {
      return IntegrationRequest<BillingItemList>(
        runtime,
        {
          method: 'GET',
          path: collectionPath(organizationId),
          query: { active: params.active, q: params.q, limit: params.limit },
        },
        BillingItemListSchema
      )
    },

    retrieve(organizationId: string, itemId: string) {
      return IntegrationRequest<BillingItem>(
        runtime,
        { method: 'GET', path: itemPath(organizationId, itemId) },
        BillingItemSchema
      )
    },

    create(
      organizationId: string,
      params: BillingItemCreateParams,
      options: IntegrationCreateOptions
    ) {
      return IntegrationRequest<z.infer<typeof itemMutationSchema>>(
        runtime,
        {
          method: 'POST',
          path: collectionPath(organizationId),
          body: params,
          headers: { 'Idempotency-Key': options.idempotencyKey },
        },
        itemMutationSchema
      )
    },

    update(
      organizationId: string,
      itemId: string,
      params: BillingItemUpdateParams
    ) {
      return IntegrationRequest<z.infer<typeof itemMutationSchema>>(
        runtime,
        {
          method: 'PATCH',
          path: itemPath(organizationId, itemId),
          body: params,
        },
        itemMutationSchema
      )
    },

    setStockLevel(
      organizationId: string,
      itemId: string,
      locationId: string,
      params: BillingStockLevelSetParams
    ) {
      return IntegrationRequest<BillingStockLevel>(
        runtime,
        {
          method: 'PUT',
          path: `${itemPath(organizationId, itemId)}/stock-levels/${encodeURIComponent(locationId)}`,
          body: params,
        },
        BillingStockLevelSchema
      )
    },

    adjustStockLevel(
      organizationId: string,
      itemId: string,
      params: BillingStockLevelAdjustParams
    ) {
      return IntegrationRequest<BillingStockLevel>(
        runtime,
        {
          method: 'POST',
          path: `${itemPath(organizationId, itemId)}/stock-adjustments`,
          body: params,
        },
        BillingStockLevelSchema
      )
    },

    getPreferences(organizationId: string) {
      return IntegrationRequest<BillingItemPreferences>(
        runtime,
        { method: 'GET', path: preferencesPath(organizationId) },
        BillingItemPreferencesSchema
      )
    },

    updatePreferences(
      organizationId: string,
      params: BillingItemPreferencesUpdateParams
    ) {
      return IntegrationRequest<BillingItemPreferences>(
        runtime,
        {
          method: 'PATCH',
          path: preferencesPath(organizationId),
          body: params,
        },
        BillingItemPreferencesSchema
      )
    },

    listVariants(
      organizationId: string,
      itemId: string,
      params: Pick<BillingItemVariantListParams, 'active'> = {}
    ) {
      return IntegrationRequest<BillingItemVariantList>(
        runtime,
        {
          method: 'GET',
          path: `${itemPath(organizationId, itemId)}/variants`,
          query: { active: params.active },
        },
        BillingItemVariantListSchema
      )
    },

    searchVariants(
      organizationId: string,
      params: BillingItemVariantListParams = {}
    ) {
      return IntegrationRequest<BillingItemVariantList>(
        runtime,
        {
          method: 'GET',
          path: variantSearchPath(organizationId),
          query: { active: params.active, q: params.q, limit: params.limit },
        },
        BillingItemVariantListSchema
      )
    },

    retrieveVariant(organizationId: string, itemId: string, variantId: string) {
      return IntegrationRequest<BillingItemVariant>(
        runtime,
        {
          method: 'GET',
          path: variantPath(organizationId, itemId, variantId),
        },
        BillingItemVariantSchema
      )
    },

    generateVariants(
      organizationId: string,
      itemId: string,
      params: BillingItemVariantGenerateParams
    ) {
      return IntegrationRequest<BillingItem>(
        runtime,
        {
          method: 'POST',
          path: `${itemPath(organizationId, itemId)}/variants/generate`,
          body: params,
        },
        BillingItemSchema
      )
    },

    updateVariant(
      organizationId: string,
      itemId: string,
      variantId: string,
      params: BillingItemVariantUpdateParams
    ) {
      return IntegrationRequest<BillingItemVariant>(
        runtime,
        {
          method: 'PATCH',
          path: variantPath(organizationId, itemId, variantId),
          body: params,
        },
        BillingItemVariantSchema
      )
    },

    setVariantStockLevel(
      organizationId: string,
      itemId: string,
      variantId: string,
      locationId: string,
      params: BillingStockLevelSetParams
    ) {
      return IntegrationRequest<BillingStockLevel>(
        runtime,
        {
          method: 'PUT',
          path: `${variantPath(organizationId, itemId, variantId)}/stock-levels/${encodeURIComponent(locationId)}`,
          body: params,
        },
        BillingStockLevelSchema
      )
    },

    adjustVariantStockLevel(
      organizationId: string,
      itemId: string,
      variantId: string,
      params: BillingStockLevelAdjustParams
    ) {
      return IntegrationRequest<BillingStockLevel>(
        runtime,
        {
          method: 'POST',
          path: `${variantPath(organizationId, itemId, variantId)}/stock-adjustments`,
          body: params,
        },
        BillingStockLevelSchema
      )
    },

    listMedia(organizationId: string, itemId: string) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        { method: 'GET', path: `${itemPath(organizationId, itemId)}/media` },
        BillingItemMediaListSchema
      )
    },

    attachMedia(
      organizationId: string,
      itemId: string,
      params: BillingItemMediaAttachParams
    ) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        {
          method: 'POST',
          path: `${itemPath(organizationId, itemId)}/media`,
          body: params,
        },
        BillingItemMediaListSchema
      )
    },

    reorderMedia(
      organizationId: string,
      itemId: string,
      params: BillingItemMediaReorderParams
    ) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        {
          method: 'PUT',
          path: `${itemPath(organizationId, itemId)}/media`,
          body: params,
        },
        BillingItemMediaListSchema
      )
    },

    removeMedia(organizationId: string, itemId: string, fileId: string) {
      return IntegrationRequest<DeletedBillingItemMedia>(
        runtime,
        {
          method: 'DELETE',
          path: `${itemPath(organizationId, itemId)}/media/${encodeURIComponent(fileId)}`,
        },
        DeletedBillingItemMediaSchema
      )
    },

    listVariantMedia(
      organizationId: string,
      itemId: string,
      variantId: string
    ) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        {
          method: 'GET',
          path: `${variantPath(organizationId, itemId, variantId)}/media`,
        },
        BillingItemMediaListSchema
      )
    },

    attachVariantMedia(
      organizationId: string,
      itemId: string,
      variantId: string,
      params: BillingItemMediaAttachParams
    ) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        {
          method: 'POST',
          path: `${variantPath(organizationId, itemId, variantId)}/media`,
          body: params,
        },
        BillingItemMediaListSchema
      )
    },

    reorderVariantMedia(
      organizationId: string,
      itemId: string,
      variantId: string,
      params: BillingItemMediaReorderParams
    ) {
      return IntegrationRequest<BillingItemMediaList>(
        runtime,
        {
          method: 'PUT',
          path: `${variantPath(organizationId, itemId, variantId)}/media`,
          body: params,
        },
        BillingItemMediaListSchema
      )
    },

    removeVariantMedia(
      organizationId: string,
      itemId: string,
      variantId: string,
      fileId: string
    ) {
      return IntegrationRequest<DeletedBillingItemMedia>(
        runtime,
        {
          method: 'DELETE',
          path: `${variantPath(organizationId, itemId, variantId)}/media/${encodeURIComponent(fileId)}`,
        },
        DeletedBillingItemMediaSchema
      )
    },

    delete(organizationId: string, itemId: string) {
      return IntegrationRequest<DeletedBillingItem>(
        runtime,
        { method: 'DELETE', path: itemPath(organizationId, itemId) },
        DeletedBillingItemSchema
      )
    },

    salesSummary(
      organizationId: string,
      itemId: string,
      params: BillingItemSalesSummaryParams = {}
    ) {
      return IntegrationRequest<BillingItemSalesSummary>(
        runtime,
        {
          method: 'GET',
          path: `${itemPath(organizationId, itemId)}/sales-summary`,
          query: { from: params.from, to: params.to },
        },
        BillingItemSalesSummarySchema
      )
    },
  }
}
