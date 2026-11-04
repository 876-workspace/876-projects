import { describe, expect, it } from 'vitest'

import {
  BillingStockLevelListSchema,
  BillingStockLevelSchema,
  BillingStockReservationSchema,
} from './item.schema.js'

const level = {
  object: 'stock-level',
  id: 'slev_1',
  locationId: 'sloc_1',
  itemId: 'item_1',
  variantId: null,
  onHand: 10,
  committed: 1,
  reserved: 2,
  unavailable: 3,
  incoming: 4,
  available: 4,
  version: 4,
}

const reservation = {
  object: 'stock-reservation',
  id: 'res_1',
  locationId: 'sloc_1',
  itemId: 'item_1',
  variantId: null,
  quantity: 2,
  status: 'active',
  expiresAt: 2000000000,
  referenceType: 'order',
  referenceId: 'ord_1',
  idempotencyKey: 'idem_1',
  createdAt: 100,
  updatedAt: 100,
}

describe('Billing inventory integration schemas', () => {
  it('parses a versioned stock level, including negative available stock', () => {
    expect(BillingStockLevelSchema.parse(level)).toEqual(level)
    expect(
      BillingStockLevelSchema.parse({
        ...level,
        onHand: 1,
        reserved: 2,
        available: -5,
      }).available
    ).toBe(-5)
    expect(
      BillingStockLevelListSchema.parse({
        object: 'list',
        data: [level],
        has_more: false,
        total_count: 1,
        url: '/items/item_1/stock-levels',
      }).data[0]?.version
    ).toBe(4)
  })

  it('parses a stock reservation resource', () => {
    expect(BillingStockReservationSchema.parse(reservation)).toEqual(
      reservation
    )
  })

  it('rejects a reservation with a non-positive quantity', () => {
    expect(
      BillingStockReservationSchema.safeParse({ ...reservation, quantity: 0 })
        .success
    ).toBe(false)
    expect(
      BillingStockReservationSchema.safeParse({
        ...reservation,
        status: undefined,
      }).success
    ).toBe(false)
  })
})
