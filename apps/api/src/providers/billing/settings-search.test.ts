import { describe, expect, it } from 'vitest'

import { catalogToSearchEntries } from './settings-search.js'
import { BILLING_MODULE_CATALOG } from './settings-catalog.js'

const ALL_ENABLED = new Set(BILLING_MODULE_CATALOG.map((module) => module.key))

describe('catalogToSearchEntries', () => {
  it('emits one module entry per catalog module', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    const general = entries.find(
      (entry) => entry.href === '/settings/modules/general'
    )

    expect(general).toMatchObject({
      label: 'General settings',
      section: 'Modules',
    })
    expect(general?.keywords).toContain('general')
  })

  it('emits one entry per preference at the module href', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    const salesperson = entries.find(
      (entry) => entry.label === 'Salesperson field'
    )

    expect(salesperson).toMatchObject({
      href: '/settings/modules/general',
      section: 'General',
    })
  })

  it('uses hint words as preference keywords', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    const hideLines = entries.find(
      (entry) => entry.label === 'Hide zero-value lines'
    )

    expect(hideLines?.keywords).toEqual(
      expect.arrayContaining(['hide', 'zero', 'value', 'lines'])
    )
  })

  it('dedupes keywords', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    for (const entry of entries)
      expect(new Set(entry.keywords).size).toBe(entry.keywords.length)
  })

  it('emits only the module entry for modules without preferences', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    const payments = entries.filter(
      (entry) => entry.href === '/settings/modules/payments'
    )

    expect(payments).toHaveLength(1)
    expect(payments[0]?.label).toBe('Payments settings')
  })

  it('keeps preference keywords scoped to their own entry', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, ALL_ENABLED)
    const discountMode = entries.find(
      (entry) => entry.label === 'Discount mode'
    )
    const timezone = entries.find(
      (entry) => entry.label === 'Reporting timezone'
    )

    expect(discountMode?.keywords).toContain('discounts')
    expect(timezone?.keywords).toContain('timezone')
    expect(timezone?.keywords).not.toContain('discounts')
  })

  it('keeps the module entry but drops preferences for a disabled module', () => {
    const entries = catalogToSearchEntries(BILLING_MODULE_CATALOG, new Set())
    const general = entries.filter(
      (entry) => entry.href === '/settings/modules/general'
    )

    expect(general).toEqual([
      expect.objectContaining({
        label: 'General settings',
        section: 'Modules',
      }),
    ])
    expect(entries).toHaveLength(BILLING_MODULE_CATALOG.length)
  })
})
