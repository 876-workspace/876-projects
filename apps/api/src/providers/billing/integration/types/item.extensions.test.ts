import { describe, expect, it } from 'vitest'

import {
  BillingItemIdentifierSchema,
  BillingStockLevelListSchema,
  BillingStockLocationSchema,
} from './item.schema.js'

describe('Billing sellable extension schemas', () => {
  it('parses a variant identifier and rejects invalid identifier types', () => {
    const row = {
      object: 'item-identifier',
      id: 'iid_1',
      itemId: 'item_1',
      variantId: 'ivar_1',
      type: 'gtin',
      value: '1234',
      createdAt: 1,
    }
    expect(BillingItemIdentifierSchema.parse(row)).toEqual(row)
    expect(
      BillingItemIdentifierSchema.safeParse({ ...row, type: 'other' }).success
    ).toBe(false)
  })

  it('parses a location and a level with derived available stock', () => {
    expect(
      BillingStockLocationSchema.parse({
        object: 'stock-location',
        id: 'sloc_1',
        name: 'Default location',
        code: null,
        isDefault: true,
        isActive: true,
        createdAt: 1,
        updatedAt: 1,
      }).isDefault
    ).toBe(true)
    expect(
      BillingStockLevelListSchema.parse({
        object: 'list',
        data: [
          {
            object: 'stock-level',
            id: 'slev_1',
            locationId: 'sloc_1',
            itemId: 'item_1',
            variantId: null,
            onHand: 7,
            committed: 2,
            reserved: 1,
            unavailable: 0,
            incoming: 0,
            available: 4,
            version: 1,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/items/item_1/stock-levels',
      }).data[0]?.available
    ).toBe(4)
  })
})
