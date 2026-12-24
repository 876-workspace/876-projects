import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'
import {
  documentTemplateSettingsSchema,
  totalsCurrencyPosition,
} from './schema.js'

describe('legacy stored templates', () => {
  it('parses a table stored before the new fields existed', () => {
    // ARRANGE
    const defaults = layoutDefaults('standard', 'invoice')
    const legacy = {
      ...defaults,
      table: {
        columns: defaults.table.columns.filter(
          (column) => column.key !== 'tax-percent'
        ),
        showItemDescription: defaults.table.showItemDescription,
        showBorders: defaults.table.showBorders,
        header: defaults.table.header,
        row: defaults.table.row,
        description: defaults.table.description,
      },
      totals: {
        show: defaults.totals.show,
        showPaymentDetails: defaults.totals.showPaymentDetails,
        showAmountInWords: defaults.totals.showAmountInWords,
        showCurrencySymbol: defaults.totals.showCurrencySymbol,
        showQuantityTotal: defaults.totals.showQuantityTotal,
        showTaxSummary: defaults.totals.showTaxSummary,
        subtotalLabel: defaults.totals.subtotalLabel,
        totalLabel: defaults.totals.totalLabel,
        balanceDueLabel: defaults.totals.balanceDueLabel,
        totalStyle: defaults.totals.totalStyle,
        balanceDueStyle: defaults.totals.balanceDueStyle,
      },
    }

    // ASSERT — defaults fill what the stored row never had.
    expect(documentTemplateSettingsSchema.safeParse(legacy).success).toBe(true)
    expect(
      resolveDocumentTemplate('standard', 'invoice', { table: {}, totals: {} })
    ).toEqual(defaults)
  })

  it('resolves a legacy hidden currency symbol to none', () => {
    // ARRANGE + ACT
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      totals: { showCurrencySymbol: false },
    })

    // ASSERT
    expect(resolved.totals.showCurrencySymbol).toBe(false)
    expect(resolved.totals.currencySymbol).toBe('none')
  })

  it('resolves a legacy visible currency symbol to before', () => {
    // ARRANGE + ACT
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      totals: { showCurrencySymbol: true },
    })

    // ASSERT
    expect(resolved.totals.currencySymbol).toBe('before')
  })

  it('keeps an explicit after position the editor stored', () => {
    // ARRANGE + ACT
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      totals: { currencySymbol: 'after', showCurrencySymbol: true },
    })

    // ASSERT
    expect(resolved.totals.currencySymbol).toBe('after')
    expect(resolved.totals.showCurrencySymbol).toBe(true)
  })

  it('derives a visible legacy flag from an after position', () => {
    // ARRANGE + ACT
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      totals: { currencySymbol: 'after' },
    })

    // ASSERT
    expect(resolved.totals.showCurrencySymbol).toBe(true)
  })
})

describe('totalsCurrencyPosition', () => {
  it('keeps an explicit none even when the legacy flag is on', () => {
    expect(
      totalsCurrencyPosition({
        showCurrencySymbol: true,
        currencySymbol: 'none',
      })
    ).toBe('none')
  })
})

describe('template overrides for table and totals', () => {
  it('rejects an unknown currency position', () => {
    // ARRANGE
    const defaults = layoutDefaults('standard', 'invoice')

    // ASSERT
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        totals: { ...defaults.totals, currencySymbol: 'middle' },
      }).success
    ).toBe(false)
  })

  it('rejects an item format longer than 2000 characters', () => {
    // ARRANGE
    const defaults = layoutDefaults('standard', 'invoice')

    // ASSERT
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        table: { ...defaults.table, itemFormat: 'x'.repeat(2001) },
      }).success
    ).toBe(false)
  })

  it('rejects a time label longer than 60 characters', () => {
    // ARRANGE
    const defaults = layoutDefaults('standard', 'invoice')

    // ASSERT
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        table: {
          ...defaults.table,
          timeLabels: { ...defaults.table.timeLabels, hours: 'H'.repeat(61) },
        },
      }).success
    ).toBe(false)
  })

  it('rejects a payment label longer than 60 characters', () => {
    // ARRANGE
    const defaults = layoutDefaults('standard', 'invoice')

    // ASSERT
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        totals: { ...defaults.totals, retentionLabel: 'R'.repeat(61) },
      }).success
    ).toBe(false)
  })
})
