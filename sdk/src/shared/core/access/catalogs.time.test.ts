import { describe, expect, it } from 'vitest'
import { appPermissionCatalogs, timePermissionCatalog } from './catalogs.js'

describe('timePermissionCatalog', () => {
  it('declares the complete Time permission vocabulary', () => {
    expect(
      timePermissionCatalog.permissions.map((permission) => permission.key)
    ).toEqual([
      'time.approve',
      'time.log',
      'time.manage',
      'time.view',
      'time.view-team',
    ])
  })

  it('registers Time under its owning app slug', () => {
    expect(appPermissionCatalogs['876-time']).toBe(timePermissionCatalog)
  })
})
