import { describe, expect, it } from 'vitest'
import { createReportRegistry } from '@876/projects/shared/reports/registry'

import { financeReportRegistry } from './registry.js'

function requiresOf(key: string): unknown {
  const definition = financeReportRegistry.get(key)
  if (!definition || !('requires' in definition)) return undefined
  return definition.requires
}

const EXPECTED_ORDER = [
  'sales-by-customer',
  'sales-by-item',
  'sales-by-salesperson',
  'ar-aging-summary',
  'ar-aging-details',
  'customer-balance-summary',
  'invoice-details',
  'quote-details',
  'payments-received',
  'refund-history',
  'credit-note-details',
  'time-to-get-paid',
  'expense-details',
  'expenses-by-category',
]

describe('financeReportRegistry', () => {
  it('registers every finance definition in catalog order', () => {
    expect(financeReportRegistry.list().map((report) => report.key)).toEqual(
      EXPECTED_ORDER
    )
  })

  it('holds no duplicate keys', () => {
    const keys = financeReportRegistry.list().map((report) => report.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('rejects a duplicate definition key', () => {
    const [first] = financeReportRegistry.list()
    expect(() =>
      createReportRegistry('billing', [first, first])
    ).toThrow()
  })

  it('declares grouped currency on every definition', () => {
    for (const report of financeReportRegistry.list()) {
      expect(report.currencyMode).toBe('grouped')
    }
  })

  it('keeps the Sales inclusion semantics', () => {
    for (const key of [
      'sales-by-customer',
      'sales-by-item',
      'sales-by-salesperson',
    ]) {
      expect(financeReportRegistry.get(key)?.inclusion).toBe(
        'Includes finalized invoices and paid sales receipts; issued credit notes reduce sales. Drafts, voids, and opening-balance invoices are excluded.'
      )
    }
  })

  it('does not declare module requirements for salesperson availability', () => {
    expect(
      'requires' in financeReportRegistry.get('sales-by-salesperson')!
    ).toBe(false)
  })

  it('gates quote, credit-note, and expense reports on their modules', () => {
    expect(requiresOf('quote-details')).toEqual({ modules: ['quotes'] })
    expect(requiresOf('credit-note-details')).toEqual({
      modules: ['credit-notes'],
    })
    expect(requiresOf('expense-details')).toEqual({ modules: ['expenses'] })
    expect(requiresOf('expenses-by-category')).toEqual({
      modules: ['expenses'],
    })
  })

  it('requires no module for always-available receivables and payments reports', () => {
    for (const key of [
      'ar-aging-summary',
      'ar-aging-details',
      'customer-balance-summary',
      'invoice-details',
      'payments-received',
      'refund-history',
      'time-to-get-paid',
    ]) {
      expect(requiresOf(key)).toBeUndefined()
    }
  })

  it('uses as-of periods for aging and balance reports', () => {
    for (const key of [
      'ar-aging-summary',
      'ar-aging-details',
      'customer-balance-summary',
    ]) {
      expect(financeReportRegistry.get(key)?.period.kind).toBe('as-of')
    }
  })

  it('uses range periods for document and payment detail reports', () => {
    for (const key of [
      'invoice-details',
      'quote-details',
      'payments-received',
      'refund-history',
      'credit-note-details',
      'time-to-get-paid',
      'expense-details',
      'expenses-by-category',
    ]) {
      expect(financeReportRegistry.get(key)?.period.kind).toBe('range')
    }
  })
})
