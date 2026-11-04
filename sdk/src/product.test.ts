import { describe, expect, it } from 'vitest'

import {
  PROJECTS_MODULES,
  PROJECTS_NAVIGATION,
  PROJECTS_PERMISSION_CATALOG,
  PROJECTS_PRODUCT_MANIFEST,
} from './product.js'
import { PROJECTS_MODULE_REGISTRY } from './shared/core/modules.js'
import { projectsPermissionCatalog } from './shared/core/access/catalogs.js'
import type { NavEntry } from './shared/core/access/navigation.js'

describe('Projects product manifest', () => {
  it('serializes as product data without hosted identity or commercial configuration', () => {
    expect(Object.keys(PROJECTS_PRODUCT_MANIFEST)).toEqual([
      'key',
      'name',
      'modules',
      'permissions',
      'permissionGroups',
      'navigation',
      'settings',
    ])
    expect(structuredClone(PROJECTS_PRODUCT_MANIFEST)).toEqual(
      PROJECTS_PRODUCT_MANIFEST
    )
    expect(JSON.stringify(PROJECTS_PRODUCT_MANIFEST)).not.toMatch(
      /876|efesto|priceId|planId|subscriptionId|schemaVersion/i
    )
  })

  it('projects canonical vocabulary into the existing hosted catalog without changing keys', () => {
    expect(PROJECTS_MODULE_REGISTRY.modules).toEqual(
      Object.values(PROJECTS_MODULES)
    )
    const { app, ...permissions } = projectsPermissionCatalog
    expect(app).toBe('876-projects')
    expect(permissions).toEqual(PROJECTS_PERMISSION_CATALOG)
    expect(permissions.permissions).toBe(PROJECTS_PRODUCT_MANIFEST.permissions)
  })

  it('keeps modules, settings and permission groups unique and complete', () => {
    const manifest = PROJECTS_PRODUCT_MANIFEST
    const keys = manifest.modules.map((module) => module.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(manifest.settings.map((module) => module.key)).toEqual(keys)
    expect(
      new Set(manifest.permissions.map((permission) => permission.key)).size
    ).toBe(manifest.permissions.length)
    expect(
      manifest.permissionGroups
        .flatMap((group) => group.permissions)
        .toSorted((a, b) => a.key.localeCompare(b.key))
    ).toEqual(manifest.permissions)
  })

  it('declares only real module and permission requirements in navigation', () => {
    const modules = new Set<string>(
      PROJECTS_PRODUCT_MANIFEST.modules.map((module) => module.key)
    )
    const permissions = new Set(
      PROJECTS_PRODUCT_MANIFEST.permissions.map((permission) => permission.key)
    )
    const keys = new Set<string>()
    function check(entry: NavEntry) {
      expect(keys.has(entry.key), entry.key).toBe(false)
      keys.add(entry.key)
      if (entry.requires?.module)
        expect(modules.has(entry.requires.module), entry.key).toBe(true)
      for (const key of [
        entry.requires?.permission,
        ...(entry.requires?.anyPermission ?? []),
      ])
        if (key) expect(permissions.has(key), `${entry.key}: ${key}`).toBe(true)
      for (const child of entry.children ?? []) check(child)
    }
    for (const group of PROJECTS_NAVIGATION)
      for (const entry of group.entries) check(entry)
    expect(keys.size).toBeGreaterThan(10)
  })
})
