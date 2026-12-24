import { describe, expect, it } from 'vitest'
import {
  billingPermissionCatalog,
  invoicePermissionCatalog,
} from './catalogs.js'

/**
 * Billing and Invoice permission keys are durable identifiers: they are stored
 * on `app_roles.permissions` and on every `app_assignments` grant/deny array.
 * These snapshots exist so a key can only change through a deliberate edit that
 * also updates the migration, never as a side effect of reordering a catalog.
 */
const BILLING_KEYS = [
  'banking.create',
  'banking.delete',
  'banking.edit',
  'banking.view',
  'catalog.create',
  'catalog.delete',
  'catalog.edit',
  'catalog.view',
  'currencies.create',
  'currencies.delete',
  'currencies.edit',
  'currencies.view',
  'customers.create',
  'customers.delete',
  'customers.edit',
  'customers.view',
  'dashboard.view',
  'payment-methods.create',
  'payment-methods.delete',
  'payment-methods.edit',
  'payment-methods.view',
  'payments.create',
  'payments.delete',
  'payments.edit',
  'payments.view',
  'purchases.create',
  'purchases.delete',
  'purchases.edit',
  'purchases.view',
  'reports.view',
  'requests.create',
  'requests.edit',
  'requests.view',
  'sales-orders.edit',
  'sales-orders.view',
  'sales.create',
  'sales.delete',
  'sales.edit',
  'sales.view',
  'settings.edit',
  'settings.view',
  'subscriptions.create',
  'subscriptions.delete',
  'subscriptions.edit',
  'subscriptions.view',
  'taxes.create',
  'taxes.delete',
  'taxes.edit',
  'taxes.view',
  'vendors.create',
  'vendors.delete',
  'vendors.edit',
  'vendors.view',
]

const INVOICE_KEYS = [
  'calendars.create',
  'calendars.delete',
  'calendars.edit',
  'calendars.view',
  'customers.create',
  'customers.delete',
  'customers.edit',
  'customers.view',
  'dashboard.view',
  'events.create',
  'events.delete',
  'events.edit',
  'events.invite',
  'events.respond',
  'events.view',
  'invoices.create',
  'invoices.delete',
  'invoices.edit',
  'invoices.export',
  'invoices.view',
  'items.create',
  'items.delete',
  'items.edit',
  'items.view',
  'my-work.view',
  'payments.create',
  'payments.delete',
  'payments.edit',
  'payments.view',
  'quotes.create',
  'quotes.delete',
  'quotes.edit',
  'quotes.export',
  'quotes.view',
  'reminders.create',
  'reminders.delete',
  'reminders.edit',
  'reminders.view',
  'reports.view',
  'requests.create',
  'requests.edit',
  'requests.view',
  'settings.edit',
  'settings.view',
  'tasks.assign',
  'tasks.create',
  'tasks.delete',
  'tasks.edit',
  'tasks.respond',
  'tasks.view',
]

function sortedKeys(catalog: typeof billingPermissionCatalog): string[] {
  return catalog.permissions.map((permission) => permission.key).sort()
}

describe('billingPermissionCatalog', () => {
  it('pins the full sorted permission-key snapshot', () => {
    expect(sortedKeys(billingPermissionCatalog)).toEqual(BILLING_KEYS)
  })

  it('marks exactly the delete actions dangerous', () => {
    const dangerous = billingPermissionCatalog.permissions
      .filter((permission) => permission.isDangerous)
      .map((permission) => permission.action)
    expect(new Set(dangerous)).toEqual(new Set(['delete']))
  })
})

describe('invoicePermissionCatalog', () => {
  it('pins the full sorted permission-key snapshot', () => {
    expect(sortedKeys(invoicePermissionCatalog)).toEqual(INVOICE_KEYS)
  })

  it('does not expose the Billing-only Sales Orders module', () => {
    expect(
      invoicePermissionCatalog.modules.some(
        (module) => module.key === 'sales-orders'
      )
    ).toBe(false)
  })
})
