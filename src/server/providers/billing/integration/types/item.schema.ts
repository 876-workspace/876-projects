import { z } from 'zod'

import type {
  BillingItem,
  BillingItemList,
  BillingItemMedia,
  BillingItemMediaList,
  BillingItemPreferences,
  BillingItemVariant,
  BillingItemVariantList,
  DeletedBillingItem,
  DeletedBillingItemMedia,
  BillingItemIdentifier,
  BillingItemIdentifierList,
  DeletedBillingItemIdentifier,
  BillingStockLocation,
  BillingStockLocationList,
  BillingStockLevel,
  BillingStockLevelList,
  BillingStockReservation,
  BillingItemStockMovementList,
} from './item.js'

const physicalFields = {
  compareAtAmount: z
    .string()
    .regex(/^(0|[1-9]\d*)$/)
    .nullable(),
  requiresShipping: z.boolean().nullable(),
  weightValue: z
    .string()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/)
    .nullable(),
  weightUnit: z.enum(['g', 'kg', 'lb', 'oz']).nullable(),
  hsCode: z.string().nullable(),
  countryOfOrigin: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
}

/**
 * `z.object` intentionally strips additive Billing fields so integration clients
 * remain forward-compatible with new backend columns.
 */
export const BillingItemSchema = z.object({
  object: z.literal('item'),
  id: z.string().min(1),
  sourceAppId: z.string().nullable(),
  sourceExternalReference: z.string().nullable(),
  type: z.enum(['GOOD', 'SERVICE']),
  variantMode: z.enum(['single', 'variant']),
  name: z.string(),
  sku: z.string().nullable(),
  unit: z.string().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  defaultSellingAmount: z.string().nullable(),
  defaultSellingCurrency: z.string().nullable(),
  defaultCostAmount: z.string().nullable(),
  defaultCostCurrency: z.string().nullable(),
  ...physicalFields,
  requiresShipping: z.boolean(),
  isTaxable: z.boolean(),
  taxCode: z.string().nullable(),
  trackStock: z.boolean(),
  stockQuantity: z.number().int().nullable(),
  lowStockThreshold: z.number().int().min(0).nullable(),
  allowOutOfStock: z.boolean(),
  isActive: z.boolean(),
  metadata: z.unknown().nullable(),
  minPriceAmount: z.string().nullable().optional(),
  maxPriceAmount: z.string().nullable().optional(),
  variantCount: z.number().int().optional(),
  activeVariantCount: z.number().int().optional(),
  totalAvailable: z.number().int().optional(),
  inStockVariantCount: z.number().int().optional(),
  stockNeedsDistribution: z.boolean().optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingItem>

export const BillingItemListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(BillingItemSchema),
  has_more: z.boolean(),
  total_count: z.number().int().nullable(),
  url: z.string(),
}) satisfies z.ZodType<BillingItemList>

export const BillingItemVariantOptionSchema = z.strictObject({
  optionId: z.string().min(1),
  name: z.string().min(1),
  valueId: z.string().min(1),
  value: z.string().min(1),
  position: z.number().int().min(0),
})

export const BillingItemVariantMediaSchema = z.strictObject({
  fileId: z.string().min(1),
  position: z.number().int().min(0),
  altText: z.string().nullable(),
  mediaType: z.enum(['image', 'video', 'external-video', 'model-3d']),
})

export const BillingItemVariantParentSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  unit: z.string().nullable(),
  defaultSellingAmount: z.string().nullable(),
  defaultSellingCurrency: z.string().nullable(),
  defaultCostAmount: z.string().nullable(),
  defaultCostCurrency: z.string().nullable(),
  trackStock: z.boolean(),
  lowStockThreshold: z.number().int().min(0).nullable(),
  allowOutOfStock: z.boolean(),
})

export const BillingItemVariantSchema = z.strictObject({
  object: z.literal('item_variant'),
  id: z.string().min(1),
  itemId: z.string().min(1),
  name: z.string().min(1),
  sku: z.string().nullable(),
  defaultSellingAmount: z.string().nullable(),
  defaultSellingCurrency: z.string().nullable(),
  defaultCostAmount: z.string().nullable(),
  defaultCostCurrency: z.string().nullable(),
  ...physicalFields,
  inventoryPolicy: z.enum(['deny', 'continue']).nullable(),
  isTaxable: z.boolean().nullable(),
  unitPriceQuantityValue: z.string().nullable(),
  unitPriceQuantityUnit: z.string().nullable(),
  unitPriceReferenceValue: z.string().nullable(),
  unitPriceReferenceUnit: z.string().nullable(),
  barcode: z.string().nullable(),
  stockQuantity: z.number().int().nullable(),
  isActive: z.boolean(),
  options: z.array(BillingItemVariantOptionSchema),
  media: z.array(BillingItemVariantMediaSchema),
  item: BillingItemVariantParentSchema.optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingItemVariant>

export const BillingItemVariantListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(BillingItemVariantSchema),
  has_more: z.boolean(),
  total_count: z.number().int().nullable(),
  url: z.string(),
}) satisfies z.ZodType<BillingItemVariantList>

export const BillingItemPreferencesSchema = z.strictObject({
  object: z.literal('item_preferences'),
  productVariants: z.boolean(),
}) satisfies z.ZodType<BillingItemPreferences>

export const BillingItemMediaSchema = z.strictObject({
  object: z.literal('item_media'),
  id: z.string().min(1),
  fileId: z.string().min(1),
  position: z.number().int().min(0),
  altText: z.string().nullable(),
  mediaType: z.enum(['image', 'video', 'external-video', 'model-3d']),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingItemMedia>

export const BillingItemMediaListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(BillingItemMediaSchema),
  has_more: z.boolean(),
  total_count: z.number().int().nullable(),
  url: z.string(),
}) satisfies z.ZodType<BillingItemMediaList>

export const DeletedBillingItemSchema = z.strictObject({
  object: z.literal('item'),
  id: z.string().min(1),
  deleted: z.literal(true),
}) satisfies z.ZodType<DeletedBillingItem>

export const DeletedBillingItemMediaSchema = z.strictObject({
  object: z.literal('item_media'),
  id: z.string().min(1),
  deleted: z.literal(true),
}) satisfies z.ZodType<DeletedBillingItemMedia>

export const BillingItemIdentifierSchema = z.strictObject({
  object: z.literal('item-identifier'),
  id: z.string().min(1),
  itemId: z.string().min(1),
  variantId: z.string().nullable(),
  type: z.enum(['barcode', 'gtin', 'upc', 'ean', 'isbn', 'mpn']),
  value: z.string().min(1),
  createdAt: z.number().int(),
}) satisfies z.ZodType<BillingItemIdentifier>

const itemListFields = <T extends z.ZodType>(schema: T) =>
  z.strictObject({
    object: z.literal('list'),
    data: z.array(schema),
    has_more: z.boolean(),
    total_count: z.number().int().nullable(),
    url: z.string(),
  })

export const BillingItemIdentifierListSchema = itemListFields(
  BillingItemIdentifierSchema
) satisfies z.ZodType<BillingItemIdentifierList>
export const DeletedBillingItemIdentifierSchema = z.strictObject({
  object: z.literal('item-identifier'),
  id: z.string(),
  deleted: z.literal(true),
}) satisfies z.ZodType<DeletedBillingItemIdentifier>

export const BillingStockLocationSchema = z.strictObject({
  object: z.literal('stock-location'),
  id: z.string().min(1),
  name: z.string(),
  code: z.string().nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingStockLocation>
export const BillingStockLocationListSchema = itemListFields(
  BillingStockLocationSchema
) satisfies z.ZodType<BillingStockLocationList>

export const BillingStockLevelSchema = z.strictObject({
  object: z.literal('stock-level'),
  id: z.string().min(1),
  locationId: z.string().min(1),
  itemId: z.string().min(1),
  variantId: z.string().min(1).nullable(),
  onHand: z.number().int().min(0),
  committed: z.number().int().min(0),
  reserved: z.number().int().min(0),
  unavailable: z.number().int().min(0),
  incoming: z.number().int().min(0),
  available: z.number().int(),
  version: z.number().int().min(0),
}) satisfies z.ZodType<BillingStockLevel>

export const BillingStockLevelListSchema = itemListFields(
  BillingStockLevelSchema
) satisfies z.ZodType<BillingStockLevelList>

export const BillingStockReservationSchema = z.strictObject({
  object: z.literal('stock-reservation'),
  id: z.string().min(1),
  locationId: z.string().min(1),
  itemId: z.string().min(1),
  variantId: z.string().min(1).nullable(),
  quantity: z.number().int().min(1),
  status: z.string().min(1),
  expiresAt: z.number().int(),
  referenceType: z.string().min(1),
  referenceId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingStockReservation>

export const BillingItemStockMovementListSchema = itemListFields(
  z.strictObject({
    object: z.literal('item-stock-movement'),
    id: z.string().min(1),
    itemId: z.string().min(1),
    variantId: z.string().nullable(),
    locationId: z.string().nullable(),
    reason: z.string().nullable(),
    type: z.string(),
    quantityDelta: z.number().int(),
    quantityBefore: z.number().int(),
    quantityAfter: z.number().int(),
    note: z.string().nullable(),
    createdAt: z.number().int(),
  })
) satisfies z.ZodType<BillingItemStockMovementList>
