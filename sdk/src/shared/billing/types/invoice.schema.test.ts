import { describe, expect, it } from 'vitest'

import { InvoiceDetailSchema } from './invoice.schema.js'
import { SalesReceiptSchema } from './sales-receipt.schema.js'

function invoice() {
  return {
    object: 'invoice',
    id: 'inv_1',
    customFields: {},
    number: 'INV-001',
    status: 'OPEN',
    customerId: 'cus_1',
    currency: 'JMD',
    billingReason: 'MANUAL',
    subscriptionId: null,
    salesOrderId: null,
    priceListId: null,
    salespersonId: null,
    customerName: null,
    customerEmail: null,
    billingAddressSnapshot: null,
    taxBehavior: 'EXCLUSIVE',
    subject: null,
    orderNumber: null,
    referenceNumber: null,
    paymentTermName: null,
    salespersonName: null,
    notes: null,
    terms: null,
    issueAt: null,
    dueAt: null,
    servicePeriodStart: null,
    servicePeriodEnd: null,
    subtotalAmount: '1000',
    taxAmount: '0',
    discountAmount: '0',
    shippingAmount: '0',
    adjustmentAmount: '0',
    totalAmount: '1000',
    amountDue: '1000',
    amountPaid: '0',
    amountCredited: '0',
    customer: {
      id: 'cus_1',
      name: 'Ada Lovelace',
      organizationName: null,
      email: null,
      phone: null,
      addresses: [],
    },
    lines: [],
    lateFeeAssessment: null,
  }
}

const paymentAllocation = {
  object: 'payment_allocation',
  id: 'palloc_1',
  amount: '1000',
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_001,
  payment: {
    object: 'payment',
    id: 'pay_1',
    number: 'PAY-001',
    paymentDate: 1_700_000_000,
    currency: 'JMD',
    referenceNumber: null,
    status: 'SUCCEEDED',
    paymentMode: { id: 'pmode_1', name: 'Bank transfer' },
  },
}

describe('InvoiceDetailSchema payment history', () => {

  it('rejects a malformed payment allocation', () => {
    const parsed = InvoiceDetailSchema.safeParse({
      ...invoice(),
      paymentAllocations: [{ ...paymentAllocation, amount: 1000 }],
      creditNoteAllocations: [],
    })

    expect(parsed.success).toBe(false)
  })
})

describe('invoices waiting for approval', () => {

  it('refuses an unknown status', () => {
    const parsed = InvoiceDetailSchema.safeParse({
      ...invoice(),
      status: 'ON_HOLD',
    })

    expect(parsed.success).toBe(false)
  })
})

describe('SalesReceiptSchema', () => {
  it('checks the optional fields Billing returns', () => {
    const receipt = {
      object: 'sales_receipt',
      id: 'sr_1',
      customFields: {},
      number: 'SR-001',
      status: 'PAID',
      refundStatus: 'NONE',
      currency: 'USD',
      totalAmount: '1000',
      creditedAmount: '0',
      refundedAmount: '0',
      refundableAmount: '1000',
      receiptAt: 1,
    }

    expect(
      SalesReceiptSchema.parse({
        ...receipt,
        opportunityId: 'opp_1',
        exchangeRate: '156.25',
        baseCurrency: 'JMD',
        baseCurrencyTotal: '156250',
        discounts: [],
      })
    ).toMatchObject({ opportunityId: 'opp_1', baseCurrency: 'JMD' })
    expect(
      SalesReceiptSchema.safeParse({ ...receipt, discounts: 'none' }).success
    ).toBe(false)
  })
})
