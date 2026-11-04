import { describe, expect, it } from 'vitest'

import {
  APP_MODULE_REGISTRIES,
  BILLING_COMMERCIAL_MODULE_KEYS,
  BILLING_MODULE_REGISTRY,
  COMMERCE_COMMERCIAL_MODULE_KEYS,
  COMMERCE_MODULE_REGISTRY,
  COURIERS_COMMERCIAL_MODULE_KEYS,
  COURIERS_MODULE_REGISTRY,
  COURIERS_MODULES,
  defineAppModuleRegistry,
  FINANCE_MODULES,
  EVENTS_MODULE_REGISTRY,
  EVENTS_COMMERCIAL_MODULE_KEYS,
  findAppModule,
  getAppModuleRegistry,
  INVOICE_COMMERCIAL_MODULE_KEYS,
  INVOICE_MODULE_REGISTRY,
  PROJECTS_COMMERCIAL_MODULE_KEYS,
  PROJECTS_MODULE_REGISTRY,
  SHARED_APP_MODULES,
} from './modules.js'
import { PROJECTS_MODULES } from '../../product/modules.js'

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

describe('canonical application module registry', () => {
  it('exposes the five Events capabilities to plans and generic Console discovery', () => {
    expect(getAppModuleRegistry('876-events')).toBe(EVENTS_MODULE_REGISTRY)
    expect(EVENTS_MODULE_REGISTRY.modules.map((module) => module.key)).toEqual([
      'events',
      'venues',
      'tickets',
      'customers',
      'requests',
    ])
    expect([...EVENTS_COMMERCIAL_MODULE_KEYS]).toEqual(
      EVENTS_MODULE_REGISTRY.modules.map((module) => module.key)
    )
    expect(findAppModule('876-events', 'customers')).toBe(
      FINANCE_MODULES.customers
    )
    expect(findAppModule('876-events', 'requests')).toBe(
      SHARED_APP_MODULES.requests
    )
    expect(findAppModule('876-events', 'settings')).toBeUndefined()
  })
  it('keeps Invoice module identity in the expected declaration order', () => {
    expect(INVOICE_MODULE_REGISTRY.modules.map((module) => module.key)).toEqual(
      [
        'invoices',
        'quotes',
        'payments',
        'expenses',
        'items',
        'sales-receipts',
        'time-tracking',
        'customers',
        'requests',
      ]
    )
  })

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

  it('projects CRM-owned Requests into both finance apps without redefining it', () => {
    expect(findAppModule('876-invoice', 'requests')).toBe(
      SHARED_APP_MODULES.requests
    )
    expect(findAppModule('876-billing', 'requests')).toBe(
      SHARED_APP_MODULES.requests
    )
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

  it('registers Projects around product capabilities rather than every permission domain', () => {
    const keys = PROJECTS_MODULE_REGISTRY.modules.map((module) => module.key)

    expect(keys).toEqual([
      'projects',
      'issues',
      'teams',
      'goals',
      'cycles',
      'calendar',
      'time-tracking',
      'reports',
      'delivery',
      'automation',
      'integrations',
      'documentation',
      'project-finance',
      'client-portal',
      'custom-data',
    ])
    for (const key of [
      'dashboard',
      'comments',
      'labels',
      'members',
      'settings',
    ])
      expect(keys).not.toContain(key)
  })

  it('registers the exact seven Shop modules in declaration order', () => {
    expect(COMMERCE_MODULE_REGISTRY.modules).toEqual([
      {
        key: 'customers',
        label: 'Customers',
        description: 'Manage shop customer profiles and account relationships.',
      },
      {
        key: 'products',
        label: 'Products',
        description: 'Manage products, variants, and collections.',
      },
      {
        key: 'orders',
        label: 'Orders',
        description: 'Manage customer orders and their lifecycle.',
      },
      {
        key: 'discounts',
        label: 'Discounts',
        description: 'Manage discount codes, coupons, and promotions.',
      },
      {
        key: 'analytics',
        label: 'Analytics',
        description: 'Review shop performance, sales metrics, and reports.',
      },
      {
        key: 'online-store',
        label: 'Online store',
        description:
          'Manage the online storefront, themes, content, and domains.',
      },
      {
        key: 'point-of-sale',
        label: 'Point of sale',
        description: 'Manage in-person sales and point-of-sale operations.',
      },
    ])
  })

  it('registers Couriers commercial capabilities in declaration order', () => {
    expect(
      COURIERS_MODULE_REGISTRY.modules.map((module) => module.key)
    ).toEqual([
      'customer-portal',
      'deliveries',
      'pre-alerts',
      'packages',
      'customers',
    ])
    expect([...COURIERS_COMMERCIAL_MODULE_KEYS]).toEqual([
      'customer-portal',
      'deliveries',
      'pre-alerts',
      'packages',
      'customers',
    ])
  })

  it('uses canonical kebab-case keys with unique keys per app', () => {
    const results = Object.values(APP_MODULE_REGISTRIES).map((registry) => {
      const keys = registry.modules.map((module) => module.key)
      return {
        app: registry.app,
        canonical: keys.every((key) => KEY_PATTERN.test(key)),
        unique: new Set(keys).size === keys.length,
      }
    })

    expect(results).toEqual([
      { app: '876-events', canonical: true, unique: true },
      { app: '876-billing', canonical: true, unique: true },
      { app: '876-invoice', canonical: true, unique: true },
      { app: '876-projects', canonical: true, unique: true },
      { app: '876-couriers', canonical: true, unique: true },
      { app: '876-commerce', canonical: true, unique: true },
    ])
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

  it('exposes only Billing keys with existing effective commercial semantics', () => {
    expect([...BILLING_COMMERCIAL_MODULE_KEYS]).toEqual([
      'subscriptions',
      'purchases',
      'banking',
      'payroll',
      'requests',
    ])
  })

  it('commercializes every Projects module with a real runtime gate', () => {
    expect([...PROJECTS_COMMERCIAL_MODULE_KEYS]).toEqual(
      PROJECTS_MODULE_REGISTRY.modules.map((module) => module.key)
    )
  })

  it('makes exactly the seven Shop modules commercially available', () => {
    expect([...COMMERCE_COMMERCIAL_MODULE_KEYS]).toEqual([
      'customers',
      'products',
      'orders',
      'discounts',
      'analytics',
      'online-store',
      'point-of-sale',
    ])
    expect([...COMMERCE_COMMERCIAL_MODULE_KEYS]).toEqual(
      COMMERCE_MODULE_REGISTRY.modules.map((module) => module.key)
    )
  })

  it('resolves registered apps and modules without fallback definitions', () => {
    expect(getAppModuleRegistry('876-invoice')).toBe(INVOICE_MODULE_REGISTRY)
    expect(findAppModule('876-invoice', 'invoices')).toBe(
      FINANCE_MODULES.invoices
    )
  })

  it('resolves Projects, Couriers, and Commerce canonical modules by app and key', () => {
    expect(findAppModule('876-projects', 'issues')).toBe(
      PROJECTS_MODULES.issues
    )
    expect(findAppModule('876-couriers', 'packages')).toBe(
      COURIERS_MODULES.packages
    )
    expect(findAppModule('876-commerce', 'customers')).toBe(
      COMMERCE_MODULE_REGISTRY.modules[0]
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
