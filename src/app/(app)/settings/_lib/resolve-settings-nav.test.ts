import type { AccessContext } from '@876/projects/shared/core/access/index'
import { describe, expect, it } from 'vitest'

import { resolveSettingsNav } from './resolve-settings-nav.js'

const ALL_MODULES = [
  'projects',
  'issues',
  'delivery',
  'integrations',
  'goals',
  'automation',
  'custom-data',
]

function context(
  permissions: string[],
  modules: string[] = ALL_MODULES
): AccessContext {
  return {
    subject: { userId: 'user_1' },
    modules,
    permissions,
    features: [],
    experiments: {},
  }
}

function labels(groups: ReturnType<typeof resolveSettingsNav>): string[] {
  return groups.flatMap((group) => group.items.map((item) => item.label))
}

describe('resolveSettingsNav', () => {
  it('keeps every section for a fully permissioned member', () => {
    const groups = resolveSettingsNav(
      context([
        'settings.view',
        'settings.edit',
        'projects.view',
        'projects.edit',
        'delivery.view',
      ])
    )

    expect(labels(groups)).toContain('GitHub issue tracking')
    expect(labels(groups)).toContain('Automation rules')
    expect(labels(groups)).toContain('Delivery')
    expect(labels(groups)).toContain('Health')
    expect(labels(groups)).toContain('Users')
    expect(labels(groups)).toContain('Teams')
  })

  it('drops module-gated sections without the module', () => {
    const groups = resolveSettingsNav(
      context(
        ['settings.view', 'projects.view', 'delivery.view'],
        ['projects', 'issues']
      )
    )

    expect(labels(groups)).not.toContain('Delivery')
    expect(labels(groups)).not.toContain('GitHub issue tracking')
    expect(labels(groups)).toContain('Templates')
  })

  it('drops module-owned settings when the parent module is disabled', () => {
    const groups = resolveSettingsNav(
      context(
        ['settings.view', 'settings.edit', 'projects.view'],
        ['projects', 'issues']
      )
    )

    expect(labels(groups)).not.toContain('Automation rules')
    expect(labels(groups)).not.toContain('Custom modules')
    expect(labels(groups)).not.toContain('Goal fields')
    expect(labels(groups)).toContain('Project fields')
    expect(labels(groups)).toContain('Custom fields')
  })

  it('drops permission-gated sections without the permission', () => {
    const groups = resolveSettingsNav(context(['settings.view']))

    expect(labels(groups)).toContain('Custom modules')
    expect(labels(groups)).toContain('Modules')
    expect(labels(groups)).not.toContain('Automation rules')
    expect(labels(groups)).not.toContain('Dashboard')
  })

  it('keeps planned entries and unguarded destinations regardless of access', () => {
    const groups = resolveSettingsNav(context([]))

    expect(labels(groups)).toContain('Categories')
    expect(labels(groups)).toContain('Users')
  })

  it('drops groups left empty after filtering', () => {
    const groups = resolveSettingsNav(context(['settings.view'], []))

    expect(groups.map((group) => group.label)).not.toContain('Platform')
    expect(groups.every((group) => group.items.length > 0)).toBe(true)
  })
})
