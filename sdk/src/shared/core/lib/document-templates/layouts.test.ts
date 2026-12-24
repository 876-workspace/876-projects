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

describe('layout gallery', () => {
  it('declares exactly the layout keys the schema allows', () => {
    expect(DOCUMENT_TEMPLATE_LAYOUTS.map((layout) => layout.key)).toEqual([
      ...DOCUMENT_TEMPLATE_LAYOUT_KEYS,
    ])
  })

  it.each(DOCUMENT_TEMPLATE_LAYOUTS)(
    'the $key layout supports at least one document type',
    (layout) => {
      expect(layout.documentTypes.length).toBeGreaterThan(0)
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
})

describe('layoutSupportsDocumentType', () => {
  it('reports retail as not supporting invoices', () => {
    expect(layoutSupportsDocumentType('retail', 'invoice')).toBe(false)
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
})

describe('layoutStructure', () => {

  it('falls back to standard for an unknown key', () => {
    // ARRANGE + ACT + ASSERT
    expect(layoutStructure('nope')).toEqual(layoutStructure('standard'))
  })
})

describe('new layout document types', () => {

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
