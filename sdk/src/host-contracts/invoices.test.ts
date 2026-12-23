import { describe, expect, it } from 'vitest'

import { invoicesRetrieveDataSchema } from './invoices.js'

const invoice = {
  object: 'invoice',
  id: 'inv_1',
  source: null,
  customerId: 'cus_1',
  quoteId: null,
  subscriptionId: null,
  number: 'INV-001',
  status: 'PENDING_APPROVAL',
  billingReason: 'MANUAL',
  currency: 'USD',
  orderNumber: null,
  referenceNumber: null,
  subject: null,
  taxBehavior: 'EXCLUSIVE',
  issueAt: null,
  dueAt: null,
  sentAt: null,
  paidAt: null,
  voidedAt: null,
  subtotalAmount: '1000',
  taxAmount: '0',
  discountAmount: '0',
  shippingAmount: '0',
  adjustmentAmount: '0',
  totalAmount: '1000',
  amountDue: '1000',
  amountPaid: '0',
  amountCredited: '0',
  amountWrittenOff: '0',
  notes: null,
  terms: null,
  metadata: null,
  createdAt: 1,
  updatedAt: 1,
}

const line = {
  object: 'invoice_line',
  id: 'il_1',
  itemId: null,
  priceId: null,
  description: 'Design',
  unit: null,
  position: 0,
  quantity: '2.5',
  unitAmount: '400',
  taxAmount: '0',
  discountAmount: '0',
  totalAmount: '1000',
  createdAt: 1,
  updatedAt: 1,
}

describe('invoice host contract', () => {
  it('reads an invoice waiting for approval', () => {
    const parsed = invoicesRetrieveDataSchema.parse(invoice)

    expect(parsed.status).toBe('PENDING_APPROVAL')
  })

  it('keeps the optional fields Billing returns', () => {
    const fields = {
      billingProjectId: 'bprj_1',
      opportunityId: 'opp_1',
      locationId: null,
      exchangeRate: '156.25',
      baseCurrency: 'JMD',
      baseCurrencyTotal: '156250',
      discounts: [
        {
          object: 'document_discount',
          id: 'ddsc_1',
          lineId: 'il_1',
          promotionId: 'prmn_1',
          couponId: 'cpn_1',
          name: '10% off',
          code: null,
          amount: '100',
        },
      ],
      lines: [line],
    }

    const parsed = invoicesRetrieveDataSchema.parse({ ...invoice, ...fields })

    expect(parsed).toMatchObject(fields)
  })

  it('refuses an unknown status', () => {
    const parsed = invoicesRetrieveDataSchema.safeParse({
      ...invoice,
      status: 'ON_HOLD',
    })

    expect(parsed.success).toBe(false)
  })

  it('refuses a numeric line quantity', () => {
    const parsed = invoicesRetrieveDataSchema.safeParse({
      ...invoice,
      lines: [{ ...line, quantity: 2 }],
    })

    expect(parsed.success).toBe(false)
  })
})
