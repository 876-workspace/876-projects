import { describe, expect, it } from 'vitest'

import type { DocumentLineCreateParams } from './invoice.js'
import type {
  SalesReceiptCreateParams,
  SalesReceiptQuoteConversionParams,
  SalesReceiptRefundParams,
  SalesReceiptUpdateParams,
} from './sales-receipt.js'
import { SalesReceiptSchema } from './sales-receipt.schema.js'

const receipt = {
  customFields: {},
  object: 'sales_receipt',
  id: 'sr_1',
  number: 'SR-000001',
  status: 'PAID',
  refundStatus: 'NONE',
  currency: 'USD',
  totalAmount: '11500',
  creditedAmount: '0',
  refundedAmount: '0',
  refundableAmount: '11500',
  receiptAt: 1_788_825_600,
  exchangeRate: '1',
  baseCurrency: 'USD',
  baseCurrencyTotal: '11500',
}

describe('Sales Receipt shapes', () => {
  it('names the stock location of a returned receipt', () => {
    expect(SalesReceiptSchema.shape).toHaveProperty('locationId')
    for (const locationId of ['sloc_1', null])
      expect(
        SalesReceiptSchema.parse({ ...receipt, locationId }).locationId
      ).toBe(locationId)
    expect(
      SalesReceiptSchema.safeParse({ ...receipt, locationId: 1 }).success
    ).toBe(false)
  })

  // The params have no runtime schema; `tsc` checks these assignments.
  it('types what Billing accepts', () => {
    const line: DocumentLineCreateParams = { quantity: '2.5' }
    const create: SalesReceiptCreateParams = {
      number: 'SR-2026-0001',
      opportunityId: 'opp_1',
      locationId: null,
      promotionCodes: ['TEN'],
      applyPromotions: true,
      depositAccountId: 'ba_1',
      lines: [line],
    }
    const conversion: SalesReceiptQuoteConversionParams = {
      opportunityId: null,
      depositAccountId: 'ba_1',
    }
    const refund: SalesReceiptRefundParams = {
      amount: '2000',
      returnLines: [
        {
          salesReceiptLineId: 'srl_1',
          quantity: '0.5',
          component: { itemId: 'itm_1', variantId: null },
        },
      ],
    }
    const update: SalesReceiptUpdateParams = { opportunityId: null }

    expect([create, conversion, refund, update]).toHaveLength(4)
  })
})
