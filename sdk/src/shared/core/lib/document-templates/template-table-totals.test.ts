import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'
import {
  TABLE_COLUMN_KEYS,
  documentTemplateOverridesSchema,
  documentTemplateSettingsSchema,
  totalsCurrencyPosition,
} from './schema.js'

describe('table column defaults', () => {
  it('registers the tax-percent key after tax', () => {
    // ARRANGE — the key order is the contract editors and PDFs share.
    expect(TABLE_COLUMN_KEYS).toContain('tax-percent')
    expect(TABLE_COLUMN_KEYS.indexOf('tax-percent')).toBeGreaterThan(
      TABLE_COLUMN_KEYS.indexOf('tax')
    )
  })

  it('hides the tax-percent column with a Tax % label by default', () => {
    // ARRANGE
    const columns = layoutDefaults('standard', 'invoice').table.columns

    // ASSERT
    expect(columns.find((column) => column.key === 'tax-percent')).toEqual({
      key: 'tax-percent',
      show: false,
      label: 'Tax %',
      widthPercent: null,
    })
  })

  it('keeps the tax column meaning the tax amount', () => {
    // ARRANGE
    const columns = layoutDefaults('standard', 'invoice').table.columns

    // ASSERT
    expect(columns.find((column) => column.key === 'tax')?.label).toBe('Tax')
  })
})

describe('table behaviour defaults', () => {
  it('hides the unit under quantity by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').table.quantityShowsUnit
    ).toBe(false)
  })

  it('shows exclusive line amounts by default', () => {
    expect(
      layoutDefaults('standard', 'invoice').table.amountIncludesTax
    ).toBe(false)
  })

  it('formats the item cell from the item name by default', () => {
    expect(layoutDefaults('standard', 'invoice').table.itemFormat).toBe(
      '%item.name%'
    )
  })

  it('labels time-billing columns Task, Description, Hours and Days', () => {
    expect(layoutDefaults('standard', 'invoice').table.timeLabels).toEqual({
      item: 'Task',
      description: 'Description',
      hours: 'Hours',
      days: 'Days',
    })
  })
})

describe('totals defaults', () => {
  it('hides the taxable amount with its label by default', () => {
    // ARRANGE
    const totals = layoutDefaults('standard', 'invoice').totals

    // ASSERT
    expect(totals.showTaxableAmount).toBe(false)
    expect(totals.taxableAmountLabel).toBe('Taxable amount')
  })

  it('prints the currency symbol before the amount by default', () => {
    // ARRANGE
    const totals = layoutDefaults('standard', 'invoice').totals

    // ASSERT
    expect(totals.currencySymbol).toBe('before')
    expect(totals.showCurrencySymbol).toBe(true)
  })

  it('labels payment rows Refunds, Written off and Retention', () => {
    // ARRANGE
    const totals = layoutDefaults('standard', 'invoice').totals

    // ASSERT
    expect(totals.refundsLabel).toBe('Refunds')
    expect(totals.writeOffLabel).toBe('Written off')
    expect(totals.retentionLabel).toBe('Retention')
  })
})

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
  it('hides the symbol for a legacy hidden flag with the default position', () => {
    expect(
      totalsCurrencyPosition({ showCurrencySymbol: false })
    ).toBe('none')
  })

  it('keeps an explicit none even when the legacy flag is on', () => {
    expect(
      totalsCurrencyPosition({
        showCurrencySymbol: true,
        currencySymbol: 'none',
      })
    ).toBe('none')
  })

  it('keeps after when the symbol is visible', () => {
    expect(
      totalsCurrencyPosition({
        showCurrencySymbol: true,
        currencySymbol: 'after',
      })
    ).toBe('after')
  })
})

describe('template overrides for table and totals', () => {
  it('accepts partial table and totals overrides', () => {
    expect(
      documentTemplateOverridesSchema.parse({
        table: {
          quantityShowsUnit: true,
          amountIncludesTax: true,
          itemFormat: '%item.name% (%item.sku%)',
          timeLabels: { item: 'Job' },
        },
        totals: {
          currencySymbol: 'after',
          showTaxableAmount: true,
          taxableAmountLabel: 'Taxable',
          refundsLabel: 'Refunds issued',
        },
      })
    ).toEqual({
      table: {
        quantityShowsUnit: true,
        amountIncludesTax: true,
        itemFormat: '%item.name% (%item.sku%)',
        timeLabels: {
          item: 'Job',
          description: 'Description',
          hours: 'Hours',
          days: 'Days',
        },
      },
      totals: {
        currencySymbol: 'after',
        showTaxableAmount: true,
        taxableAmountLabel: 'Taxable',
        refundsLabel: 'Refunds issued',
      },
    })
  })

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
