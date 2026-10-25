import { describe, expect, it } from 'vitest'

import { COMMERCE_MODULE_REGISTRY } from '../modules.js'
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
  it('uses the 876-commerce app slug and exactly the Shop permission groups', () => {
    expect(commercePermissionCatalog.app).toBe('876-commerce')
    expect(
      commercePermissionCatalog.modules.map((module) => module.key)
    ).toEqual(expectedActions.map(([key]) => key))
    expect(
      commercePermissionCatalog.modules
        .slice(1, -1)
        .map((module) => module.label)
    ).toEqual(COMMERCE_MODULE_REGISTRY.modules.map((module) => module.label))
  })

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
