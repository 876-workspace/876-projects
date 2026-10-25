import { describe, expect, it } from 'vitest'
import { appPermissionCatalogs, hrPermissionCatalog } from './catalogs.js'

describe('hrPermissionCatalog', () => {
  it('declares the complete HR permission vocabulary', () => {
    expect(hrPermissionCatalog.permissions.map((permission) => permission.key)).toEqual([
      'employments.manage',
      'employments.view',
      'hr.admin',
      'workers.manage',
      'workers.view',
    ])
  })

  it('registers HR under its owning app slug', () => {
    expect(appPermissionCatalogs['876-hr']).toBe(hrPermissionCatalog)
  })

  it('keeps HR permissions independent of Enterprise org permissions', () => {
    const keys = new Set(hrPermissionCatalog.permissions.map((permission) => permission.key))
    for (const enterpriseKey of ['members:read', 'structure:read', 'members:*', 'structure:*']) {
      expect(keys.has(enterpriseKey)).toBe(false)
    }
    expect(hrPermissionCatalog.app).toBe('876-hr')
  })
})
