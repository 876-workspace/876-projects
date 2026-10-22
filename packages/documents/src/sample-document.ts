import type { DocumentTemplateType } from '@876/core/document-templates'
import { DOCUMENT_TITLES } from '@876/core/document-templates'

import type { TemplatedDocumentData } from './types'

const SELLER: TemplatedDocumentData['seller'] = {
  name: 'Island Fresh Foods Ltd.',
  logoUrl: null,
  email: 'billing@islandfresh.test',
  phone: '+1 876-555-0100',
  website: 'islandfresh.test',
  taxId: 'TRN 123-456-789',
  address: {
    line1: '14 Harbour Street',
    line2: null,
    city: 'Kingston',
    state: null,
    postalCode: 'JMKN01',
    country: 'Jamaica',
  },
}

const RECIPIENT: TemplatedDocumentData['recipient'] = {
  name: 'Seaside Hotel & Spa',
  email: 'accounts@seasidehotel.test',
  phone: '+1 876-555-0142',
  billingAddress: {
    line1: '1 Ocean Boulevard',
    line2: null,
    city: 'Montego Bay',
    state: 'St. James',
    postalCode: null,
    country: 'Jamaica',
  },
  shippingAddress: {
    line1: '1 Ocean Boulevard',
    line2: 'Receiving Dock',
    city: 'Montego Bay',
    state: 'St. James',
    postalCode: null,
    country: 'Jamaica',
  },
}

/**
 * Realistic Jamaican sample data for editor previews and gallery thumbnails.
 * Money is display strings only, never numbers.
 */
export function sampleDocumentFor(
  documentType: DocumentTemplateType,
  seller?: TemplatedDocumentData['seller']
): TemplatedDocumentData {
  const title = DOCUMENT_TITLES[documentType]
  const prefix =
    documentType === 'customer-statement'
      ? 'ST'
      : documentType === 'invoice'
        ? 'INV'
        : documentType === 'quote'
          ? 'QT'
          : documentType === 'sales-receipt'
            ? 'SR'
            : documentType === 'credit-note'
              ? 'CN'
              : 'PR'
  const document: TemplatedDocumentData = {
    seller: seller ?? SELLER,
    recipient: RECIPIENT,
    details: {
      number: `${prefix}-2026-001`,
      date: 'Sep 15, 2026',
      'due-date': 'Oct 15, 2026',
      'expiry-date': 'Oct 15, 2026',
      terms: 'Net 30',
      reference: 'PO-7841',
      salesperson: 'Marcus Garvey',
      subject: `Weekly produce supply — ${title}`,
      'payment-mode': 'Bank transfer',
    },
    lines: [
      {
        id: 'line_1',
        name: 'Ackee (canned, case of 24)',
        description: 'Grade A, 540g tins',
        sku: 'ACKEE-24',
        quantity: '10',
        unit: 'case',
        rate: 'JMD 8,500.00',
        discount: 'JMD 2,500.00',
        tax: 'JMD 12,000.00',
        taxRate: '15%',
        amount: 'JMD 94,500.00',
      },
      {
        id: 'line_2',
        name: 'Blue Mountain coffee beans',
        description: 'Roasted, 1kg bags',
        sku: 'BMC-1KG',
        quantity: '25',
        unit: 'bag',
        rate: 'JMD 6,200.00',
        discount: null,
        tax: 'JMD 23,250.00',
        taxRate: '15%',
        amount: 'JMD 178,250.00',
      },
    ],
    totals: {
      subtotal: 'JMD 240,000.00',
      discount: 'JMD 2,500.00',
      shipping: 'JMD 5,000.00',
      adjustment: null,
      tax: 'JMD 35,250.00',
      total: 'JMD 277,750.00',
      amountPaid: 'JMD 100,000.00',
      amountCredited: null,
      balanceDue: 'JMD 177,750.00',
      amountInWords:
        'Two hundred and seventy-seven thousand seven hundred and fifty dollars',
    },
    taxSummary: [{ label: 'GCT 15%', rate: '15%', amount: 'JMD 35,250.00' }],
    notes: 'Deliveries every Tuesday before 9 a.m.',
    terms:
      'Payment due within 30 days. Overdue balances attract 2% monthly interest.',
    paymentOptions: ['Bank transfer', 'Cheque', 'Cash on delivery'],
    bankDetails: [
      { label: 'Bank', value: 'National Commercial Bank' },
      { label: 'Account', value: '123-456-789' },
    ],
    qrCodeUrl: null,
  }
  if (documentType === 'customer-statement') {
    document.details = {
      'statement-period': 'Sep 1 – Sep 30, 2026',
      'as-of-date': 'Sep 30, 2026',
    }
    document.lines = []
    document.totals = {}
    document.statement = {
      period: 'Sep 1 – Sep 30, 2026',
      openingBalance: 'JMD 75,000.00',
      entries: [
        {
          date: 'Sep 15, 2026',
          type: 'Invoice',
          number: 'INV-2026-001',
          details: 'Weekly produce supply',
          amount: 'JMD 277,750.00',
          payment: '',
          balance: 'JMD 352,750.00',
        },
        {
          date: 'Sep 22, 2026',
          type: 'Payment',
          number: 'PAY-2026-010',
          details: 'Bank transfer',
          amount: '',
          payment: 'JMD 100,000.00',
          balance: 'JMD 252,750.00',
        },
      ],
      closingBalance: 'JMD 252,750.00',
    }
  }
  return document
}

const LONG_LINE_COUNT = 65

const LONG_LINE_CATALOG = [
  {
    name: 'Ackee (canned, case of 24)',
    description: 'Grade A, 540g tins',
    sku: 'ACKEE-24',
  },
  {
    name: 'Blue Mountain coffee beans',
    description: 'Roasted, 1kg bags',
    sku: 'BMC-1KG',
  },
  {
    name: 'Scotch bonnet peppers',
    description: 'Fresh, 5kg crate',
    sku: 'SBP-5KG',
  },
  {
    name: 'Breadfruit (roasting)',
    description: 'Medium, per dozen',
    sku: 'BRF-DZ',
  },
  {
    name: 'Callaloo (bunched)',
    description: 'Fresh-cut, per bundle',
    sku: 'CAL-BN',
  },
  {
    name: 'Coconut water (case of 12)',
    description: '500ml bottles',
    sku: 'COC-12',
  },
  {
    name: 'Rum cake (large)',
    description: 'Port Royal recipe',
    sku: 'RUM-LG',
  },
  {
    name: 'Jerk seasoning (bulk)',
    description: 'Mild, 2kg tub',
    sku: 'JRK-2KG',
  },
  {
    name: 'Plantain chips (case)',
    description: 'Salted, 24 packs',
    sku: 'PLT-24',
  },
  {
    name: 'Mango nectar (case of 12)',
    description: '1L cartons',
    sku: 'MNG-12',
  },
] as const

/**
 * Long invoice-strength sample that spans multiple A4 pages. Built on the
 * short sample so previews share seller, recipient and totals; only the
 * line list grows to force pagination. Money stays display strings.
 */
export function sampleLongDocumentFor(
  documentType: DocumentTemplateType,
  seller?: TemplatedDocumentData['seller']
): TemplatedDocumentData {
  const document = sampleDocumentFor(documentType, seller)
  if (document.statement) {
    const entries = Array.from({ length: LONG_LINE_COUNT }, (_, index) => ({
      date: `Sep ${(index % 28) + 1}, 2026`,
      type: index % 7 === 6 ? 'Payment' : 'Invoice',
      number: `INV-2026-${String(index + 1).padStart(3, '0')}`,
      details: `Weekly produce supply — batch ${index + 1}`,
      amount: index % 7 === 6 ? '' : 'JMD 42,500.00',
      payment: index % 7 === 6 ? 'JMD 20,000.00' : '',
      balance: 'JMD 252,750.00',
    }))
    return {
      ...document,
      statement: { ...document.statement, entries },
    }
  }
  const lines = Array.from({ length: LONG_LINE_COUNT }, (_, index) => {
    const catalog = LONG_LINE_CATALOG[index % LONG_LINE_CATALOG.length]
    const position = index + 1
    return {
      id: `line_${position}`,
      name: `${catalog.name} — batch ${position}`,
      description: catalog.description,
      sku: `${catalog.sku}-${String(position).padStart(3, '0')}`,
      quantity: String((position % 12) + 1),
      unit: position % 2 === 0 ? 'bag' : 'case',
      rate: 'JMD 5,000.00',
      discount: position % 5 === 0 ? 'JMD 500.00' : null,
      tax: 'JMD 750.00',
      taxRate: '15%',
      amount: 'JMD 5,750.00',
    }
  })
  return { ...document, lines }
}
