import { FINANCE_MODULES } from '@876/projects/shared/core/modules'
import { describe, expect, it } from 'vitest'

import {
  BILLING_MODULE_CATALOG,
  INVOICE_MODULE_CATALOG,
} from './settings-catalog.js'

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

const SHARED_KEYS = [
  'invoices',
  'quotes',
  'payments',
  'expenses',
  'items',
  'sales-receipts',
  'credit-notes',
  'time-tracking',
  'customers',
  'general',
  'reports',
  'crm',
] as const

const BILLING_ONLY_KEYS = [
  'sales-orders',
  'subscriptions',
  'banking',
  'purchases',
  'payroll',
  'price-lists',
  'discounts',
] as const

describe('finance module catalogs', () => {
  it('declares the exact shared Invoice module keys', () => {
    expect(INVOICE_MODULE_CATALOG.map((module) => module.key)).toEqual(
      SHARED_KEYS
    )
  })

  it('declares shared modules followed by the exact Billing-only keys', () => {
    expect(BILLING_MODULE_CATALOG.map((module) => module.key)).toEqual([
      ...SHARED_KEYS,
      ...BILLING_ONLY_KEYS,
    ])
  })

  it('uses canonical kebab-case for every Billing module key', () => {
    expect(
      BILLING_MODULE_CATALOG.every((module) => KEY_PATTERN.test(module.key))
    ).toBe(true)
  })

  it('uses canonical kebab-case for every Invoice module key', () => {
    expect(
      INVOICE_MODULE_CATALOG.every((module) => KEY_PATTERN.test(module.key))
    ).toBe(true)
  })

  it('keeps Billing module keys unique', () => {
    const keys = BILLING_MODULE_CATALOG.map((module) => module.key)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('keeps Invoice module keys unique', () => {
    const keys = INVOICE_MODULE_CATALOG.map((module) => module.key)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('keeps shared labels and descriptions identical in both apps', () => {
    const billingByKey = new Map(
      BILLING_MODULE_CATALOG.map((module) => [module.key, module] as const)
    )

    for (const invoiceModule of INVOICE_MODULE_CATALOG) {
      const billingModule = billingByKey.get(invoiceModule.key)

      expect({
        label: billingModule?.label,
        description: billingModule?.description,
      }).toEqual({
        label: invoiceModule.label,
        description: invoiceModule.description,
      })
    }
  })

  it('projects every shared finance identity into Billing settings', () => {
    for (const identity of Object.values(FINANCE_MODULES)) {
      const settings = BILLING_MODULE_CATALOG.find(
        (candidate) => candidate.key === identity.key
      )
      expect({
        label: settings?.label,
        description: settings?.description,
      }).toEqual({
        label: identity.label,
        description: identity.description,
      })
    }
  })

  it('keeps Invoice as a strict subset of Billing', () => {
    const billingKeys = new Set(
      BILLING_MODULE_CATALOG.map((module) => module.key)
    )

    expect(
      INVOICE_MODULE_CATALOG.every((module) => billingKeys.has(module.key))
    ).toBe(true)
    expect(INVOICE_MODULE_CATALOG.length).toBeLessThan(
      BILLING_MODULE_CATALOG.length
    )
  })

  it('keeps every Billing-only module out of Invoice', () => {
    // Typed as strings, not as Invoice's key union: the question this test
    // asks is whether a key outside that union is absent, which `Set<K>.has`
    // will not accept as an argument.
    const invoiceKeys = new Set<string>(
      INVOICE_MODULE_CATALOG.map((module) => module.key)
    )

    expect(BILLING_ONLY_KEYS.every((key) => !invoiceKeys.has(key))).toBe(true)
  })

  it('declares the exact preference keys and defaults for every module', () => {
    const expected: Record<string, Record<string, unknown>> = {
      items: { 'product-variants': false, 'allow-duplicate-names': false },
      quotes: {
        'accepted-quote-conversion': 'manual',
        'allow-editing-accepted': false,
        'hide-zero-value-lines': false,
        'retain-customer-notes-on-conversion': true,
        'retain-terms-on-conversion': true,
      },
      invoices: { 'hide-zero-value-lines': false },
      general: {
        'salesperson-field': true,
        'adjustment-field': true,
        'shipping-charge-field': true,
        'discount-mode': 'line-and-transaction',
      },
      reports: { timezone: 'America/Jamaica', 'fiscal-year-start-month': 1 },
    }
    for (const module of BILLING_MODULE_CATALOG) {
      expect(module.description.length).toBeGreaterThan(0)
      expect(module.optional).toBe(!['reports', 'general'].includes(module.key))
      expect(
        Object.fromEntries(
          module.preferences.map((preference) => [
            preference.key,
            preference.default,
          ])
        )
      ).toEqual(expected[module.key] ?? {})
    }
  })

  // `crm` and `price-lists` are deliberately opt-in; every other finance module
  // is on by default. Pinned explicitly so a new opt-out module cannot slip in
  // unnoticed.
  it('enables every module by default except crm and price lists', () => {
    const optIn = BILLING_MODULE_CATALOG.filter(
      (module) => !module.enabledByDefault
    ).map((module) => module.key)

    expect(optIn).toEqual(['crm', 'price-lists'])
  })
})
