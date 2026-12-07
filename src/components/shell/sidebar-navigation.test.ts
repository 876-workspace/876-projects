import { PROJECTS_NAVIGATION } from '@876/projects/product'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { describe, expect, it } from 'vitest'

import { arrangeSidebarNavigation } from './sidebar-navigation.js'

describe('arrangeSidebarNavigation', () => {
  it('regroups PROJECTS_NAVIGATION into desktop groups, drops hidden hrefs, and omits empty groups', () => {
    const before = structuredClone(PROJECTS_NAVIGATION)
    const arranged = arrangeSidebarNavigation(PROJECTS_NAVIGATION)

    expect(arranged.map((group) => group.key)).toEqual([
      'primary',
      'workspace',
      'track',
      'settings',
    ])
    expect(arranged.map((group) => group.label)).toEqual([
      undefined,
      'Workspace',
      'Track',
      undefined,
    ])

    const keysOf = (groupKey: string) =>
      arranged
        .find((group) => group.key === groupKey)!
        .entries.map((entry) => entry.key)

    expect(keysOf('primary')).toEqual(['dashboard', 'inbox', 'my-work', 'review'])
    expect(keysOf('workspace')).toEqual([
      'projects',
      'initiatives',
      'goals',
      'docs',
      'customers',
      'dashboards',
      'reports',
    ])
    expect(keysOf('track')).toEqual([
      'issues',
      'cycles',
      'calendar',
      'delivery',
      'agents',
      'fleet',
    ])
    expect(keysOf('settings')).toEqual(['settings'])

    const allHrefs = arranged.flatMap((group) =>
      group.entries.map((entry) => entry.href)
    )
    expect(allHrefs).not.toContain('/time')
    expect(allHrefs).not.toContain('/x/time-tracking')
    expect(allHrefs).not.toContain('/x/delivery-library')
    expect(allHrefs).not.toContain('/board')
    expect(allHrefs).not.toContain('/labels')
    expect(allHrefs).not.toContain('/settings/users')

    expect(PROJECTS_NAVIGATION).toEqual(before)
  })

  it('preserves incoming entry fields, never adds missing entries, and omits empty groups', () => {
    const customProjects = {
      key: 'projects',
      title: 'Client Projects',
      href: '/custom-projects',
      icon: 'goals',
      requires: { module: 'projects', permission: 'projects.view' },
    }
    const input: NavGroupDefinition[] = [
      {
        key: 'plan',
        entries: [customProjects],
      },
      {
        key: 'configuration',
        entries: [
          {
            key: 'labels',
            title: 'Labels',
            href: '/labels',
            icon: 'labels',
          },
          {
            key: 'members',
            title: 'Members',
            href: '/settings/users',
            icon: 'members',
          },
        ],
      },
    ]

    const arranged = arrangeSidebarNavigation(input)

    expect(arranged).toEqual([
      {
        key: 'workspace',
        label: 'Workspace',
        entries: [customProjects],
      },
    ])
  })

  it('moves non-hidden hosted work entries to the end of workspace and drops /x/time-tracking', () => {
    const hostedBilling = {
      key: 'cloud-billing',
      title: 'Billing',
      href: '/x/billing',
      icon: 'reports',
      requires: { module: 'project-finance', permission: 'projects.view' },
    }
    const input: NavGroupDefinition[] = [
      ...PROJECTS_NAVIGATION,
      {
        key: 'work',
        entries: [
          {
            key: 'cloud-time-tracking',
            title: 'Time Tracking',
            href: '/x/time-tracking',
            icon: 'time',
          },
          hostedBilling,
        ],
      },
    ]

    const arranged = arrangeSidebarNavigation(input)
    const workspace = arranged.find((group) => group.key === 'workspace')!

    expect(workspace.entries.at(-1)).toEqual(hostedBilling)
    expect(
      arranged.flatMap((group) => group.entries.map((entry) => entry.href))
    ).not.toContain('/x/time-tracking')
  })

  it('keeps unknown hosted groups as is and always puts settings last', () => {
    const hostedGroup: NavGroupDefinition = {
      key: 'cloud-extras',
      label: 'Cloud Extras',
      entries: [
        {
          key: 'extra',
          title: 'Extra',
          href: '/x/extra',
          icon: 'members',
        },
      ],
    }
    const hiddenOnlyGroup: NavGroupDefinition = {
      key: 'hidden-only',
      label: 'Hidden',
      entries: [
        {
          key: 'hosted-library',
          title: 'Delivery Library',
          href: '/x/delivery-library',
          icon: 'delivery',
        },
      ],
    }

    const arranged = arrangeSidebarNavigation([
      ...PROJECTS_NAVIGATION,
      hostedGroup,
      hiddenOnlyGroup,
    ])

    expect(arranged.map((group) => group.key)).toEqual([
      'primary',
      'workspace',
      'track',
      'cloud-extras',
      'settings',
    ])
    expect(arranged.find((group) => group.key === 'cloud-extras')).toEqual(
      hostedGroup
    )
    expect(arranged.at(-1)?.key).toBe('settings')
  })
})
