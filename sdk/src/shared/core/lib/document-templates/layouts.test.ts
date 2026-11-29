import { describe, expect, it } from 'vitest'

import {
  DEFAULT_DOCUMENT_TEMPLATE_LAYOUT,
  DOCUMENT_TEMPLATE_LAYOUTS,
  findDocumentTemplateLayout,
  layoutDefaults,
  layoutStructure,
  layoutSupportsDocumentType,
} from './layouts.js'
import {
  DOCUMENT_TEMPLATE_LAYOUT_KEYS,
  DOCUMENT_TEMPLATE_TYPES,
} from './schema.js'

const INVOICE_DETAIL_FIELD_KEYS = [
  'number',
  'date',
  'terms',
  'due-date',
  'reference',
  'salesperson',
  'subject',
  'project',
]

describe('layout gallery', () => {
  it('declares exactly the layout keys the schema allows', () => {
    expect(DOCUMENT_TEMPLATE_LAYOUTS.map((layout) => layout.key)).toEqual([
      ...DOCUMENT_TEMPLATE_LAYOUT_KEYS,
    ])
  })

  it('declares each layout key at most once', () => {
    const keys = DOCUMENT_TEMPLATE_LAYOUTS.map((layout) => layout.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it.each(DOCUMENT_TEMPLATE_LAYOUTS)(
    'the $key layout supports at least one document type',
    (layout) => {
      expect(layout.documentTypes.length).toBeGreaterThan(0)
    }
  )

  it.each([...DOCUMENT_TEMPLATE_TYPES])(
    'the %s document type is supported by at least one layout',
    (documentType) => {
      expect(
        DOCUMENT_TEMPLATE_LAYOUTS.some((layout) =>
          layoutSupportsDocumentType(layout.key, documentType)
        )
      ).toBe(true)
    }
  )

  it.each([...DOCUMENT_TEMPLATE_TYPES])(
    'the %s document type is supported by the default layout',
    (documentType) => {
      expect(
        layoutSupportsDocumentType(
          DEFAULT_DOCUMENT_TEMPLATE_LAYOUT,
          documentType
        )
      ).toBe(true)
    }
  )
})

describe('findDocumentTemplateLayout', () => {
  it('returns undefined for a key that is not in the gallery', () => {
    expect(findDocumentTemplateLayout('nope')).toBeUndefined()
  })

  it('returns the retail entry in full', () => {
    expect(findDocumentTemplateLayout('retail')).toEqual({
      key: 'retail',
      label: 'Receipt',
      family: 'receipt',
      documentTypes: ['sales-receipt', 'payment-receipt'],
      structure: layoutStructure('retail'),
    })
  })
})

describe('layout relabels and families', () => {
  it.each([
    ['standard', 'Classic', 'essentials'],
    ['european', 'Continental', 'essentials'],
    ['mirrored', 'Counter', 'essentials'],
    ['total-first', 'Headline', 'essentials'],
    ['spreadsheet', 'Ledger', 'ledger'],
    ['ledger-plus', 'Ledger Plus', 'ledger'],
    ['ledger-lite', 'Ledger Lite', 'ledger'],
    ['ledger-compact', 'Ledger Compact', 'ledger'],
    ['strip', 'Strip', 'modern'],
    ['panel', 'Panel', 'modern'],
    ['dense', 'Dense', 'modern'],
    ['showcase', 'Showcase', 'modern'],
    ['elegant', 'Editorial', 'signature'],
    ['band', 'Band', 'signature'],
    ['sidebar', 'Margin', 'signature'],
    ['retail', 'Receipt', 'receipt'],
  ] as const)('labels %s as %s in %s', (key, label, family) => {
    expect(findDocumentTemplateLayout(key)).toMatchObject({ label, family })
  })
})

describe('layoutSupportsDocumentType', () => {
  it('reports retail as not supporting invoices', () => {
    expect(layoutSupportsDocumentType('retail', 'invoice')).toBe(false)
  })

  it('reports retail as supporting sales receipts', () => {
    expect(layoutSupportsDocumentType('retail', 'sales-receipt')).toBe(true)
  })
})

describe('layoutDefaults document titles and labels', () => {
  it('titles an invoice template INVOICE', () => {
    expect(layoutDefaults('standard', 'invoice').documentDetails.title).toBe(
      'INVOICE'
    )
  })

  it('titles a quote template QUOTE', () => {
    expect(layoutDefaults('standard', 'quote').documentDetails.title).toBe(
      'QUOTE'
    )
  })

  it('labels the payment receipt party Received From', () => {
    expect(
      layoutDefaults('standard', 'payment-receipt').customer.billToLabel
    ).toBe('Received From')
  })
})

describe('layoutDefaults detail fields', () => {
  it('lists the invoice detail fields in order', () => {
    expect(
      layoutDefaults('standard', 'invoice').documentDetails.fields.map(
        (field) => field.key
      )
    ).toEqual(INVOICE_DETAIL_FIELD_KEYS)
  })
})

describe('retail layout defaults', () => {
  it('uses the 80mm receipt paper size', () => {
    expect(layoutDefaults('retail', 'sales-receipt').general.paperSize).toBe(
      'receipt-80mm'
    )
  })

  it('shows exactly the item, quantity and amount columns', () => {
    const visible = layoutDefaults('retail', 'sales-receipt')
      .table.columns.filter((column) => column.show)
      .map((column) => column.key)
    expect(visible).toEqual(['item', 'quantity', 'amount'])
  })
})

describe('layoutDefaults immutability', () => {
  it('returns a deep-equal but distinct object graph on every call', () => {
    const first = layoutDefaults('standard', 'invoice')
    const second = layoutDefaults('standard', 'invoice')
    expect(first).toEqual(second)
    expect(first).not.toBe(second)
    expect(first.general).not.toBe(second.general)
    expect(first.general.margins).not.toBe(second.general.margins)
    expect(first.table.columns[0]).not.toBe(second.table.columns[0])
  })

  it('does not leak a caller mutation into the next call', () => {
    const first = layoutDefaults('standard', 'invoice')
    first.general.margins.top = 1.9
    const second = layoutDefaults('standard', 'invoice')
    expect(second.general.margins.top).toBe(0.7)
  })
})

describe('layoutStructure', () => {
  it('describes the standard arrangement', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('standard')).toEqual({
      header: 'org-left',
      details: 'beside-title',
      table: 'standard',
      totals: 'right',
      density: 'normal',
      titleStyle: 'plain',
      approvalBoxes: false,
      accentHeadings: false,
      footerContact: false,
      receipt: false,
      typography: 'sans',
    })
  })

  it('places the european title on the left', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('european')).toEqual({
      ...layoutStructure('standard'),
      header: 'title-left',
    })
  })

  it('describes the spreadsheet grid and ledger table', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('spreadsheet')).toEqual({
      ...layoutStructure('standard'),
      details: 'grid',
      table: 'ledger',
      density: 'compact',
    })
  })

  it('describes the elegant band header and serif type', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('elegant')).toEqual({
      ...layoutStructure('standard'),
      header: 'band',
      typography: 'serif',
    })
  })

  it('describes the retail centered thermal receipt', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('retail')).toEqual({
      ...layoutStructure('standard'),
      header: 'centered',
      density: 'compact',
      receipt: true,
    })
  })

  it('falls back to standard for an unknown key', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('nope')).toEqual(layoutStructure('standard'))
  })
})

describe('new layout structures', () => {
  it('counters bill-to left with a centred title and approval boxes', () => {
    expect(layoutStructure('mirrored')).toEqual({
      ...layoutStructure('standard'),
      header: 'counter',
      details: 'below-bill-to',
      approvalBoxes: true,
    })
  })

  it('sets headline totals full-width under stacked details', () => {
    expect(layoutStructure('total-first')).toEqual({
      ...layoutStructure('standard'),
      details: 'below-bill-to',
      totals: 'full',
    })
  })

  it('gives ledger plus full-width totals for its breakdown panels', () => {
    expect(layoutStructure('ledger-plus')).toEqual({
      ...layoutStructure('standard'),
      details: 'grid',
      table: 'ledger',
      totals: 'full',
    })
  })

  it('renders ledger lite as a grid with a rules-free table', () => {
    expect(layoutStructure('ledger-lite')).toEqual({
      ...layoutStructure('standard'),
      details: 'grid',
    })
  })

  it('packs ledger compact to minimum spacing', () => {
    expect(layoutStructure('ledger-compact')).toEqual({
      ...layoutStructure('standard'),
      details: 'grid',
      table: 'ledger',
      density: 'tight',
    })
  })

  it('strips detail fields into a horizontal band', () => {
    expect(layoutStructure('strip')).toEqual({
      ...layoutStructure('standard'),
      header: 'split',
      details: 'strip',
    })
  })

  it('panels detail fields beside bill-to', () => {
    expect(layoutStructure('panel')).toEqual({
      ...layoutStructure('standard'),
      header: 'split',
      details: 'panel',
    })
  })

  it('separates item and description columns when dense', () => {
    expect(layoutStructure('dense')).toEqual({
      ...layoutStructure('standard'),
      header: 'title-left',
      table: 'dense',
      density: 'compact',
    })
  })

  it('watermarks the showcase title with accent headings and a contact footer', () => {
    expect(layoutStructure('showcase')).toEqual({
      ...layoutStructure('standard'),
      header: 'centered',
      details: 'strip',
      titleStyle: 'watermark',
      accentHeadings: true,
      footerContact: true,
    })
  })

  it('bands the signature header without serif type', () => {
    expect(layoutStructure('band')).toEqual({
      ...layoutStructure('standard'),
      header: 'band',
    })
  })

  it('margins org and contact into a left accent column', () => {
    expect(layoutStructure('sidebar')).toEqual({
      ...layoutStructure('standard'),
      header: 'margin',
    })
  })
})

describe('new layout document types', () => {
  it('supports invoice, quote and credit-note on every new layout', () => {
    for (const key of [
      'mirrored',
      'total-first',
      'ledger-plus',
      'ledger-lite',
      'ledger-compact',
      'strip',
      'panel',
      'dense',
      'showcase',
      'band',
      'sidebar',
    ] as const) {
      for (const documentType of ['invoice', 'quote', 'credit-note'] as const) {
        expect(layoutSupportsDocumentType(key, documentType)).toBe(true)
      }
    }
  })

  it('keeps sales and payment receipts on receipt only', () => {
    for (const key of [
      'mirrored',
      'total-first',
      'ledger-plus',
      'ledger-lite',
      'ledger-compact',
      'strip',
      'panel',
      'dense',
      'showcase',
      'band',
      'sidebar',
    ] as const) {
      expect(layoutSupportsDocumentType(key, 'sales-receipt')).toBe(false)
      expect(layoutSupportsDocumentType(key, 'payment-receipt')).toBe(false)
    }
    expect(layoutSupportsDocumentType('retail', 'sales-receipt')).toBe(true)
    expect(layoutSupportsDocumentType('retail', 'payment-receipt')).toBe(true)
  })

  it('fits customer statements only on ledger, strip and panel structures', () => {
    for (const key of [
      'ledger-plus',
      'ledger-lite',
      'ledger-compact',
      'strip',
      'panel',
    ] as const) {
      expect(layoutSupportsDocumentType(key, 'customer-statement')).toBe(true)
    }
    for (const key of [
      'mirrored',
      'total-first',
      'dense',
      'showcase',
      'band',
      'sidebar',
    ] as const) {
      expect(layoutSupportsDocumentType(key, 'customer-statement')).toBe(false)
    }
  })
})
