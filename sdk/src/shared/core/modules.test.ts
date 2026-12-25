import { describe, expect, it } from 'vitest'

import {
  BILLING_COMMERCIAL_MODULE_KEYS,
  BILLING_MODULE_REGISTRY,
  defineAppModuleRegistry,
  FINANCE_MODULES,
  findAppModule,
  getAppModuleRegistry,
  INVOICE_COMMERCIAL_MODULE_KEYS,
  INVOICE_MODULE_REGISTRY,
  PROJECTS_COMMERCIAL_MODULE_KEYS,
  PROJECTS_MODULE_REGISTRY,
} from './modules.js'

describe('canonical application module registry', () => {
  it('reuses the same shared module definitions in Billing and Invoice', () => {
    const billing = new Map(
      BILLING_MODULE_REGISTRY.modules.map((module) => [module.key, module])
    )

    expect(
      INVOICE_MODULE_REGISTRY.modules.every(
        (module) => billing.get(module.key) === module
      )
    ).toBe(true)
  })

  it('keeps Billing as a strict superset of Invoice', () => {
    const invoiceKeys = INVOICE_MODULE_REGISTRY.modules.map(
      (module) => module.key
    )
    const billingKeys = BILLING_MODULE_REGISTRY.modules.map(
      (module) => module.key
    )

    expect(billingKeys.slice(0, invoiceKeys.length)).toEqual(invoiceKeys)
    expect(billingKeys.length).toBeGreaterThan(invoiceKeys.length)
  })

  it('keeps the standalone CRM product out of finance commercial projections', () => {
    expect({
      invoiceHasCrm: new Set<string>(INVOICE_COMMERCIAL_MODULE_KEYS).has('crm'),
      billingHasCrm: new Set<string>(BILLING_COMMERCIAL_MODULE_KEYS).has('crm'),
    }).toEqual({ invoiceHasCrm: false, billingHasCrm: false })
  })

  it('materializes Requests commercially for both finance apps', () => {
    expect(
      new Set<string>(INVOICE_COMMERCIAL_MODULE_KEYS).has('requests')
    ).toBe(true)
    expect(
      new Set<string>(BILLING_COMMERCIAL_MODULE_KEYS).has('requests')
    ).toBe(true)
  })

  it('commercializes every Projects module with a real runtime gate', () => {
    expect([...PROJECTS_COMMERCIAL_MODULE_KEYS]).toEqual(
      PROJECTS_MODULE_REGISTRY.modules.map((module) => module.key)
    )
  })

  it('returns undefined for unknown apps and module keys', () => {
    expect(getAppModuleRegistry('876-unknown')).toBeUndefined()
    expect(findAppModule('876-invoice', 'unknown')).toBeUndefined()
  })

  it.each(['__proto__', 'constructor', 'toString'])(
    'treats %s as an unknown app',
    (app) => {
      expect(getAppModuleRegistry(app)).toBeUndefined()
      expect(findAppModule(app, 'invoices')).toBeUndefined()
    }
  )

  it('rejects duplicate module keys', () => {
    expect(() =>
      defineAppModuleRegistry({
        app: '876-test',
        modules: [
          FINANCE_MODULES.invoices,
          {
            key: 'invoices',
            label: 'Invoices again',
            description: 'Duplicate identity.',
          },
        ],
      })
    ).toThrow('Duplicate module key: invoices')
  })

  it('rejects invalid module keys', () => {
    expect(() =>
      defineAppModuleRegistry({
        app: '876-test',
        modules: [
          {
            key: 'sales_receipts',
            label: 'Sales receipts',
            description: 'Invalid identifier.',
          },
        ],
      })
    ).toThrow('Invalid module key: sales_receipts')
  })

  it('rejects incomplete module identity metadata', () => {
    expect(() =>
      defineAppModuleRegistry({
        app: '876-test',
        modules: [
          { key: 'valid-key', label: 'Valid label', description: '   ' },
        ],
      })
    ).toThrow('Module valid-key must have a description')
  })
})
