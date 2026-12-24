import { describe, expect, it } from 'vitest'
import { appPermissionCatalogs, commercePermissionCatalog } from './catalogs.js'

const expectedActions = [
  ['dashboard', ['view']],
  ['customers', ['view', 'create', 'edit', 'delete']],
  ['products', ['view', 'create', 'edit', 'delete', 'publish']],
  ['orders', ['view', 'create', 'edit', 'cancel', 'fulfill', 'refund']],
  ['discounts', ['view', 'create', 'edit', 'delete']],
  ['analytics', ['view', 'export']],
  ['online-store', ['view', 'edit', 'publish']],
  ['point-of-sale', ['view', 'edit']],
  ['settings', ['view', 'edit']],
] as const

describe('commercePermissionCatalog', () => {

  it('declares exactly the requested actions for each permission group', () => {
    expect(
      commercePermissionCatalog.modules.map((module) => [
        module.key,
        commercePermissionCatalog.permissions
          .filter((permission) => permission.key.startsWith(`${module.key}.`))
          .map((permission) => permission.key.slice(module.key.length + 1))
          .sort(),
      ])
    ).toEqual(
      expectedActions.map(([key, actions]) => [key, [...actions].sort()])
    )
  })

  it('marks CRUD deletes dangerous without marking order workflow actions dangerous', () => {
    const dangerous = commercePermissionCatalog.permissions
      .filter((permission) => permission.isDangerous)
      .map((permission) => permission.key)
    expect(dangerous.sort()).toEqual([
      'customers.delete',
      'discounts.delete',
      'products.delete',
    ])
  })

  it('registers the catalog under 876-commerce', () => {
    expect(appPermissionCatalogs['876-commerce']).toBe(
      commercePermissionCatalog
    )
  })
})
