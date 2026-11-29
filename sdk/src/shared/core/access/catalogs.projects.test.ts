import { describe, expect, it } from 'vitest'

import { PROJECTS_MODULES } from '../../../product/modules.js'
import { appPermissionCatalogs, projectsPermissionCatalog } from './catalogs.js'

describe('projectsPermissionCatalog', () => {
  it('declares the app slug as exactly 876-projects', () => {
    expect(projectsPermissionCatalog.app).toBe('876-projects')
  })

  it('declares permission groups in stable order', () => {
    expect(
      projectsPermissionCatalog.modules.map((module) => module.key)
    ).toEqual([
      'dashboard',
      'projects',
      'issues',
      'delivery',
      'releases',
      'deployments',
      'comments',
      'labels',
      'members',
      'teams',
      'reports',
      'docs',
      'settings',
    ])
  })

  it('reuses the canonical delivery module label', () => {
    const modules = new Map(
      projectsPermissionCatalog.modules.map((module) => [module.key, module])
    )

    expect(modules.get('delivery')?.label).toBe(PROJECTS_MODULES.delivery.label)
  })

  it('grants delivery execution to admin roles while members keep view', () => {
    const keys = new Set(
      projectsPermissionCatalog.permissions.map((permission) => permission.key)
    )

    expect(keys.has('delivery.view')).toBe(true)
    expect(keys.has('delivery.transcripts')).toBe(true)
    expect(keys.has('delivery.download-archives')).toBe(true)
    expect(keys.has('delivery.manage')).toBe(true)
    expect(keys.has('delivery.execute')).toBe(true)
    expect(keys.has('delivery.verify')).toBe(true)
  })

  it('reuses canonical module labels where permission and module semantics match', () => {
    const modules = new Map(
      projectsPermissionCatalog.modules.map((module) => [module.key, module])
    )

    expect(modules.get('projects')?.label).toBe(PROJECTS_MODULES.projects.label)
    expect(modules.get('issues')?.label).toBe(PROJECTS_MODULES.issues.label)
    expect(modules.get('reports')?.label).toBe(PROJECTS_MODULES.reports.label)
  })

  it('ensures every permission key matches the kebab-module.kebab-action contract', () => {
    const keys = projectsPermissionCatalog.permissions.map((p) => p.key)
    const contract = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.every((key) => contract.test(key))).toBe(true)
  })

  it('declares unique permission keys across the whole catalog', () => {
    const keys = projectsPermissionCatalog.permissions.map((p) => p.key)
    expect(keys).toHaveLength(41)
    expect(new Set(keys).size).toBe(41)
  })

  it('keeps publishing and promoting separate from managing releases', () => {
    const keys = new Set(
      projectsPermissionCatalog.permissions.map((permission) => permission.key)
    )
    for (const key of [
      'releases.manage',
      'releases.publish',
      'deployments.record',
      'deployments.promote',
    ])
      expect(keys.has(key)).toBe(true)
  })

  it('gates Docs maintenance behind docs.maintain, separate from reading', () => {
    const keys = new Set(
      projectsPermissionCatalog.permissions.map((permission) => permission.key)
    )

    expect(keys.has('docs.maintain')).toBe(true)
    expect(keys.has('docs.view')).toBe(false)
  })

  it('grants hierarchy changes a dedicated organization-level permission', () => {
    const keys = new Set(
      projectsPermissionCatalog.permissions.map((permission) => permission.key)
    )
    expect(keys.has('teams.manage-hierarchy')).toBe(true)
  })

  it('flags destructive delete permissions as isDangerous', () => {
    const dangerousKeys = [
      'projects.delete',
      'issues.delete',
      'comments.delete',
      'labels.delete',
      'members.delete',
      'teams.claim-ownership',
    ]

    for (const key of dangerousKeys) {
      const permission = projectsPermissionCatalog.permissions.find(
        (p) => p.key === key
      )
      expect(permission?.isDangerous).toBe(true)
    }

    const actualDangerousKeys = projectsPermissionCatalog.permissions
      .filter((p) => p.isDangerous)
      .map((p) => p.key)
      .sort()

    expect(actualDangerousKeys).toEqual([...dangerousKeys].sort())
  })

  it('verifies projects.archive exists and is not flagged dangerous', () => {
    const archivePermission = projectsPermissionCatalog.permissions.find(
      (p) => p.key === 'projects.archive'
    )
    expect(archivePermission?.key).toBe('projects.archive')
    expect(archivePermission?.action).toBe('archive')
    expect(archivePermission?.isDangerous).toBe(false)
  })

  it('assigns module position values strictly increasing from 0 in declaration order', () => {
    const positions = projectsPermissionCatalog.modules.map(
      (module) => module.position
    )
    expect(positions).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('registers projectsPermissionCatalog in appPermissionCatalogs under 876-projects', () => {
    expect(appPermissionCatalogs['876-projects']).toBe(
      projectsPermissionCatalog
    )
  })
})
