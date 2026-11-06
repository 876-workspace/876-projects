import { describe, expect, it } from 'vitest'

import { FINANCE_REPORT_CATEGORIES } from './categories.js'
import { financeReportRegistry } from './registry.js'

describe('finance report categories', () => {
  it('orders the center sections sales, receivables, payments, expenses', () => {
    expect(FINANCE_REPORT_CATEGORIES.map((category) => category.key)).toEqual([
      'sales',
      'receivables',
      'payments',
      'expenses',
    ])
  })

  it('labels every category for the center heading', () => {
    for (const category of FINANCE_REPORT_CATEGORIES)
      expect(category.label.trim().length).toBeGreaterThan(0)
  })

  it('covers every category the finance definitions declare', () => {
    const labeled = new Set(
      FINANCE_REPORT_CATEGORIES.map((category) => category.key)
    )
    for (const entry of financeReportRegistry.list())
      expect(labeled.has(entry.category)).toBe(true)
  })
})
