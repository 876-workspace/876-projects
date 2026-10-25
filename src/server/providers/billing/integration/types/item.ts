import type { List } from '@876/projects/shared/billing/types/index'
import type { BillingItemType } from './enums.js'

export type BillingItemVariantMode = 'single' | 'variant'
export type BillingWeightUnit = 'g' | 'kg' | 'lb' | 'oz'

export interface BillingSellablePhysicalFields {
  compareAtAmount: string | null
  requiresShipping: boolean | null
  weightValue: string | null
  weightUnit: BillingWeightUnit | null
  hsCode: string | null
  countryOfOrigin: string | null
}

export interface BillingSellablePhysicalParams {
  compareAtAmount?: number | string | null
  requiresShipping?: boolean | null
  weightValue?: string | null
  weightUnit?: BillingWeightUnit | null
  hsCode?: string | null
  countryOfOrigin?: string | null
}

/** This object represents a catalog item exposed through the integration API. */
export interface BillingItem extends BillingSellablePhysicalFields {
  requiresShipping: boolean
  object: 'item'
  id: string
  sourceAppId: string | null
  sourceExternalReference: string | null
  type: BillingItemType
  variantMode: BillingItemVariantMode
  name: string
  sku: string | null
  unit: string | null
  description: string | null
  imageUrl: string | null
  defaultSellingAmount: string | null
  defaultSellingCurrency: string | null
  defaultCostAmount: string | null
  defaultCostCurrency: string | null
  isTaxable: boolean
  taxCode: string | null
  trackStock: boolean
  /** Parent count for single Items; null for variant-mode Items. */
  stockQuantity: number | null
  lowStockThreshold: number | null
  allowOutOfStock: boolean
  isActive: boolean
  metadata: unknown | null
  minPriceAmount?: string | null
  maxPriceAmount?: string | null
  variantCount?: number
  activeVariantCount?: number
  totalAvailable?: number
  inStockVariantCount?: number
  stockNeedsDistribution?: boolean
  createdAt: number
  updatedAt: number
}

export interface BillingItemVariantOptionInput {
  name: string
  values: string[]
}

export interface BillingItemVariantStockAllocation {
  values: string[]
  quantity: number
}

export interface BillingItemVariantDetails extends BillingSellablePhysicalParams {
  values: string[]
  sku?: string | null
  defaultSellingAmount?: number | string | null
  defaultSellingCurrency?: string | null
  defaultCostAmount?: number | string | null
  defaultCostCurrency?: string | null
  inventoryPolicy?: 'deny' | 'continue' | null
  isTaxable?: boolean | null
  unitPriceQuantityValue?: string | null
  unitPriceQuantityUnit?: string | null
  unitPriceReferenceValue?: string | null
  unitPriceReferenceUnit?: string | null
}

export interface BillingItemCreateParams extends BillingSellablePhysicalParams {
  requiresShipping?: boolean
  type: BillingItemType
  variantMode?: BillingItemVariantMode
  /** Required when creating directly in variant mode. */
  variantOptions?: BillingItemVariantOptionInput[]
  variantDetails?: BillingItemVariantDetails[]
  name: string
  sku?: string | null
  unit?: string | null
  description?: string | null
  imageUrl?: string | null
  defaultSellingAmount?: number | string | null
  defaultSellingCurrency?: string | null
  defaultCostAmount?: number | string | null
  defaultCostCurrency?: string | null
  isTaxable?: boolean
  taxCode?: string | null
  trackStock?: boolean
  /** Opening parent stock for a single tracked Good only. */
  stockQuantity?: number
  lowStockThreshold?: number | null
  allowOutOfStock?: boolean
  sourceExternalReference?: string | null
}

/** Current stock quantity is changed through an auditable stock-adjustment operation. */
export type BillingItemUpdateParams = Partial<
  Omit<
    BillingItemCreateParams,
    | 'sourceExternalReference'
    | 'stockQuantity'
    | 'variantMode'
    | 'variantOptions'
  > & {
    isActive: boolean
  }
>

export type BillingStockReason =
  | 'received'
  | 'sale'
  | 'return'
  | 'damaged'
  | 'correction'
  | 'transfer'
  | 'restock'
  | 'loss'
  | 'manual'
export type BillingItemStockAdjustmentParams =
  | {
      quantity: number
      delta?: never
      locationId?: string
      reason?: BillingStockReason
      note?: string | null
    }
  | {
      quantity?: never
      delta: number
      locationId?: string
      reason: BillingStockReason
      note?: string | null
    }

export interface BillingItemListParams {
  q?: string
  active?: boolean
  limit?: number
}

export interface BillingItemVariantOption {
  optionId: string
  name: string
  valueId: string
  value: string
  position: number
}

export interface BillingItemVariantMedia {
  fileId: string
  position: number
  altText: string | null
  mediaType: 'image' | 'video' | 'external-video' | 'model-3d'
}

export interface BillingItemVariantParent {
  id: string
  name: string
  unit: string | null
  defaultSellingAmount: string | null
  defaultSellingCurrency: string | null
  defaultCostAmount: string | null
  defaultCostCurrency: string | null
  trackStock: boolean
  lowStockThreshold: number | null
  allowOutOfStock: boolean
}

export interface BillingItemVariant extends BillingSellablePhysicalFields {
  object: 'item_variant'
  id: string
  itemId: string
  name: string
  sku: string | null
  defaultSellingAmount: string | null
  defaultSellingCurrency: string | null
  defaultCostAmount: string | null
  defaultCostCurrency: string | null
  stockQuantity: number | null
  inventoryPolicy: 'deny' | 'continue' | null
  isTaxable: boolean | null
  unitPriceQuantityValue: string | null
  unitPriceQuantityUnit: string | null
  unitPriceReferenceValue: string | null
  unitPriceReferenceUnit: string | null
  barcode: string | null
  isActive: boolean
  options: BillingItemVariantOption[]
  media: BillingItemVariantMedia[]
  item?: BillingItemVariantParent
  createdAt: number
  updatedAt: number
}

export interface BillingItemVariantListParams {
  q?: string
  active?: boolean
  limit?: number
}

export interface BillingItemVariantGenerateParams {
  options: BillingItemVariantOptionInput[]
  variantDetails?: BillingItemVariantDetails[]
  /** Required to redistribute all current parent stock when converting a tracked Item. */
  stockAllocations?: BillingItemVariantStockAllocation[]
}

export interface BillingItemVariantUpdateParams extends BillingSellablePhysicalParams {
  name?: string
  sku?: string | null
  defaultSellingAmount?: number | string | null
  defaultSellingCurrency?: string | null
  defaultCostAmount?: number | string | null
  defaultCostCurrency?: string | null
  inventoryPolicy?: 'deny' | 'continue' | null
  isTaxable?: boolean | null
  unitPriceQuantityValue?: string | null
  unitPriceQuantityUnit?: string | null
  unitPriceReferenceValue?: string | null
  unitPriceReferenceUnit?: string | null
  isActive?: boolean
}

export interface BillingItemPreferences {
  object: 'item_preferences'
  productVariants: boolean
}

export interface BillingItemPreferencesUpdateParams {
  productVariants: boolean
}

export interface BillingItemMedia {
  object: 'item_media'
  id: string
  fileId: string
  position: number
  altText: string | null
  mediaType: 'image' | 'video' | 'external-video' | 'model-3d'
  createdAt: number
  updatedAt: number
}

export interface BillingItemMediaAttachParams {
  fileId: string
  position?: number
  altText?: string | null
  mediaType?: 'image' | 'video' | 'external-video' | 'model-3d'
}

export interface BillingItemMediaReorderParams {
  fileIds: string[]
}

export interface DeletedBillingItem {
  object: 'item'
  id: string
  deleted: true
}

export interface DeletedBillingItemMedia {
  object: 'item_media'
  id: string
  deleted: true
}

export type BillingItemList = List<BillingItem>
export type BillingItemVariantList = List<BillingItemVariant>
export type BillingItemMediaList = List<BillingItemMedia>

export type BillingItemIdentifierType =
  'barcode' | 'gtin' | 'upc' | 'ean' | 'isbn' | 'mpn'
export interface BillingItemIdentifier {
  object: 'item-identifier'
  id: string
  itemId: string
  variantId: string | null
  type: BillingItemIdentifierType
  value: string
  createdAt: number
}
export interface BillingItemIdentifierParams {
  type: BillingItemIdentifierType
  value: string
}
export interface DeletedBillingItemIdentifier {
  object: 'item-identifier'
  id: string
  deleted: true
}
export type BillingItemIdentifierList = List<BillingItemIdentifier>

export interface BillingStockLocation {
  object: 'stock-location'
  id: string
  name: string
  code: string | null
  isDefault: boolean
  isActive: boolean
  createdAt: number
  updatedAt: number
}
export interface BillingStockLocationCreateParams {
  name: string
  code?: string | null
  isActive?: boolean
}
export interface BillingStockLocationUpdateParams extends Partial<BillingStockLocationCreateParams> {
  isDefault?: true
}
export type BillingStockLocationList = List<BillingStockLocation>

export interface BillingStockLevel {
  object: 'stock-level'
  id: string
  locationId: string
  itemId: string
  variantId: string | null
  onHand: number
  committed: number
  reserved: number
  unavailable: number
  incoming: number
  available: number
  version: number
}
export type BillingStockLevelList = List<BillingStockLevel>

export type BillingStockState = 'on-hand' | 'unavailable'
export interface BillingStockLevelSetParams {
  quantity: number
  expectedVersion: number
  state?: BillingStockState
  reason?: string
  note?: string | null
}
export type BillingStockLevelAdjustParams =
  | {
      quantity: number
      delta?: never
      locationId?: string
      expectedVersion?: number
      state?: BillingStockState
      reason?: string
      note?: string | null
    }
  | {
      quantity?: never
      delta: number
      locationId?: string
      expectedVersion?: number
      state?: BillingStockState
      reason: BillingStockReason
      note?: string | null
    }

export interface BillingStockReservation {
  object: 'stock-reservation'
  id: string
  locationId: string
  itemId: string
  variantId: string | null
  quantity: number
  status: string
  expiresAt: number
  referenceType: string
  referenceId: string
  idempotencyKey: string
  createdAt: number
  updatedAt: number
}
export interface BillingStockReservationCreateParams {
  locationId: string
  itemId: string
  variantId?: string | null
  quantity: number
  expiresAt: number
  referenceType: string
  referenceId: string
  idempotencyKey: string
}

export interface BillingItemStockMovement {
  object: 'item-stock-movement'
  id: string
  itemId: string
  variantId: string | null
  locationId: string | null
  reason: string | null
  type: string
  quantityDelta: number
  quantityBefore: number
  quantityAfter: number
  note: string | null
  createdAt: number
}
export type BillingItemStockMovementList = List<BillingItemStockMovement>
