import { describe, expect, it } from 'vitest'
import {
  documentTemplateSettingsSchema,
  documentTemplateOverridesSchema,
  paperSizeAllowedForDocumentType,
} from './schema.js'
import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'

describe('customer statement templates', () => {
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
})
