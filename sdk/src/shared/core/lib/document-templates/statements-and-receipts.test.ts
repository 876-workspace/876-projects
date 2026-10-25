import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_TEMPLATE_TYPES,
  documentTemplateSettingsSchema,
  documentTemplateOverridesSchema,
  paperSizeAllowedForDocumentType,
} from './schema.js'
import {
  DOCUMENT_TEMPLATE_LAYOUTS,
  layoutDefaults,
  layoutSupportsDocumentType,
} from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'

describe('customer statement templates', () => {
  it('is a first-class document type', () => {
    expect(DOCUMENT_TEMPLATE_TYPES).toContain('customer-statement')
  })
  it('is available in Classic, Continental, Ledger, Editorial and fitting new layouts', () => {
    expect(
      DOCUMENT_TEMPLATE_LAYOUTS.filter((layout) =>
        layoutSupportsDocumentType(layout.key, 'customer-statement')
      ).map((layout) => layout.key)
    ).toEqual([
      'standard',
      'european',
      'spreadsheet',
      'ledger-plus',
      'ledger-lite',
      'ledger-compact',
      'strip',
      'panel',
      'elegant',
    ])
  })
  it('uses the requested title', () => {
    expect(
      layoutDefaults('standard', 'customer-statement').documentDetails.title
    ).toBe('STATEMENT OF ACCOUNTS')
  })
  it('shows statement period and as-of date instead of invoice dates', () => {
    expect(
      layoutDefaults(
        'standard',
        'customer-statement'
      ).documentDetails.fields.map((field) => field.key)
    ).toEqual(['statement-period', 'as-of-date'])
  })
  it('has seven statement columns independent of invoice line columns', () => {
    const table = layoutDefaults('standard', 'customer-statement').table
    expect(table.statementColumns.map((column) => column.key)).toEqual([
      'date',
      'type',
      'number',
      'details',
      'amount',
      'payment',
      'balance',
    ])
    expect(table.columns[0]?.key).toBe('line-number')
  })
  it('keeps a statement column label override without changing line columns', () => {
    const resolved = resolveDocumentTemplate('standard', 'customer-statement', {
      table: {
        statementColumns: [
          { key: 'balance', show: true, label: 'Remaining', widthPercent: 20 },
        ],
      },
    })
    expect(resolved.table.statementColumns.at(-1)?.label).toBe('Remaining')
    expect(resolved.table.columns.at(-1)?.label).toBe('Amount')
  })
  it('rejects an unknown statement column key', () => {
    expect(
      documentTemplateOverridesSchema.safeParse({
        table: {
          statementColumns: [
            { key: 'tax', show: true, label: 'Tax', widthPercent: null },
          ],
        },
      }).success
    ).toBe(false)
  })
})

describe('receipt paper policy', () => {
  it('allows 58mm for sales receipts', () => {
    expect(
      paperSizeAllowedForDocumentType('receipt-58mm', 'sales-receipt')
    ).toBe(true)
  })
  it('allows 80mm for payment receipts', () => {
    expect(
      paperSizeAllowedForDocumentType('receipt-80mm', 'payment-receipt')
    ).toBe(true)
  })
  it('allows 104mm for both receipt types', () => {
    expect(
      ['sales-receipt', 'payment-receipt'].every((type) =>
        paperSizeAllowedForDocumentType(
          'receipt-104mm',
          type as 'sales-receipt' | 'payment-receipt'
        )
      )
    ).toBe(true)
  })
  it('rejects receipt sizes for an invoice', () => {
    expect(paperSizeAllowedForDocumentType('receipt-58mm', 'invoice')).toBe(
      false
    )
  })
  it('rejects receipt sizes for a statement', () => {
    expect(
      paperSizeAllowedForDocumentType('receipt-104mm', 'customer-statement')
    ).toBe(false)
  })
  it('falls back to A4 when an old invalid invoice override has thermal paper', () => {
    expect(
      resolveDocumentTemplate('standard', 'invoice', {
        general: { paperSize: 'receipt-80mm' },
      }).general.paperSize
    ).toBe('a4')
  })
})

describe('asset and locale settings', () => {
  it('defaults locale to Jamaican English', () => {
    expect(layoutDefaults('standard', 'invoice').general.locale).toBe('en-JM')
  })
  it('accepts a valid BCP-47 locale', () => {
    const settings = layoutDefaults('standard', 'invoice')
    settings.general.locale = 'fr-CA'
    expect(documentTemplateSettingsSchema.parse(settings).general.locale).toBe(
      'fr-CA'
    )
  })
  it('rejects a malformed locale', () => {
    const settings = layoutDefaults('standard', 'invoice')
    settings.general.locale = 'not_a_locale'
    expect(documentTemplateSettingsSchema.safeParse(settings).success).toBe(
      false
    )
  })
  it('retains ordered annexures in an override', () => {
    const ids = ['file_A1', 'file_B2']
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      otherDetails: {
        annexures: ids.map((fileId) => ({ fileId, title: fileId })),
      },
    })
    expect(resolved.otherDetails.annexures.map((item) => item.fileId)).toEqual(
      ids
    )
  })
  it('rejects a fourth annexure', () => {
    const settings = layoutDefaults('standard', 'invoice')
    settings.otherDetails.annexures = [1, 2, 3, 4].map((number) => ({
      fileId: `file_A${number}`,
      title: 'Terms',
    }))
    expect(documentTemplateSettingsSchema.safeParse(settings).success).toBe(
      false
    )
  })
  it('keeps default labels outside sparse overrides', () => {
    expect(
      documentTemplateOverridesSchema.parse({
        general: { paperSize: 'letter' },
      })
    ).toEqual({ general: { paperSize: 'letter' } })
  })
  it('provides editable labels for the remittance stub', () => {
    expect(layoutDefaults('standard', 'invoice').labels).toMatchObject({
      paymentStubDueDate: 'Due date',
      paymentStubAmountEnclosed: 'Amount enclosed',
    })
  })
})
